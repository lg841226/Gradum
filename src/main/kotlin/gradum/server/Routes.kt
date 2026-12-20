package gradum.server

import gradum.AgentConfiguration
import gradum.ModelIdentity
import gradum.PromptVariant
import gradum.Provider
import gradum.agent.Agent
import gradum.agent.AttachmentPayload
import gradum.agent.GradumEventType
import gradum.client.OllamaModelCatalog
import gradum.client.ThinkingLevel
import gradum.logging.EventStreamDump
import gradum.server.ConfigOverrides.Companion.fromRequestMap
import gradum.server.persistence.*
import gradum.skill.PendingQuestions
import gradum.utils.ContextManager
import gradum.utils.JsonUtil
import gradum.vcs.SessionSnapshotManager
import io.ktor.http.*
import io.ktor.server.application.*
import io.ktor.server.request.*
import io.ktor.server.response.*
import io.ktor.server.routing.*
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.launch
import kotlinx.serialization.Serializable
import kotlinx.serialization.json.Json
import kotlinx.serialization.json.JsonArray
import kotlinx.serialization.json.JsonElement
import kotlinx.serialization.json.JsonObject
import org.slf4j.Logger
import org.slf4j.LoggerFactory
import java.io.File
import java.nio.file.Path
import java.nio.file.Paths
import java.time.LocalDateTime
import java.util.*
import java.util.concurrent.ConcurrentHashMap

private val logger: Logger = LoggerFactory.getLogger("GradumServerRoutes")

private suspend fun resolveLocalContextWindow(provider: Provider, baseUrl: String, modelName: String): Int {
  if (provider != Provider.OLLAMA) return AgentConfiguration.DEFAULT_CONTEXT_WINDOW_SIZE
  val contextLength: Int = OllamaModelCatalog(baseUrl = baseUrl).capabilitiesFor(modelName = modelName).contextLength
  return if (contextLength > 0) contextLength.coerceAtMost(AgentConfiguration.AUTO_CONTEXT_WINDOW_CEILING)
  else AgentConfiguration.DEFAULT_CONTEXT_WINDOW_SIZE
}

@Serializable
data class EventsRequestBody(
  val message: String,
  val model: String? = null,
  val toolMode: String? = null,
  val sessionId: String? = null,
  val messageId: String? = null,
  val loadContext: Boolean = true,
  val promptVariant: String? = null,
  val displayText: String? = null,
  val config: Map<String, String>? = null,
  val thinkingLevel: String? = null,
  val think: Boolean? = null,
  val toolCallXml: String? = null,
  val projectRoot: String? = null,
  val attachments: List<AttachmentDto> = emptyList(),
)

@Serializable
data class AttachmentDto(
  val type: String,
  val mime: String? = null,
  val data: String? = null,
  val filename: String? = null,
  val path: String? = null,
  val endLine: Int? = null,
  val startLine: Int? = null,
  val symbolName: String? = null,
  val attachmentText: String? = null,
  val errorCount: Int? = null
)

@Serializable
data class StopRequestBody(
  val runId: String
)

@Serializable
data class RespondRequestBody(
  val sessionId: String,
  val requestId: String,
  val text: String? = null,
  val choice: String? = null,
  val cancelled: Boolean = false,
)

@Serializable
data class DeleteSessionRequestBody(
  val projectRoot: String,
  val sessionId: String
)

@Serializable
data class RenameSessionRequestBody(
  val projectRoot: String,
  val sessionId: String,
  val title: String
)

@Serializable
data class MergeSessionsRequestBody(
  val projectRoot: String,
  val sessionIds: List<String>,
  val baseTitle: String
)

@Serializable
data class RewindSessionRequestBody(
  val projectRoot: String,
  val sessionId: String,
  val messageId: String
)

@Serializable
data class ConfigOverrides(
  val numCtx: Int? = null,
  val topP: Double? = null,
  val timeout: Int? = null,
  val think: Boolean? = null,
  val apiKey: String? = null,
  val numPredict: Int? = null,
  val baseUrl: String? = null,
  val provider: String? = null,
  val temperature: Double? = null,
  val keepAliveMinutes: Int? = null,
  val chatCompletionsPath: String? = null
) {
  companion object {
    fun fromRequestMap(rawConfig: Map<String, String>?): ConfigOverrides {
      if (rawConfig == null) return ConfigOverrides()
      return ConfigOverrides(
        baseUrl = rawConfig["baseUrl"],
        provider = rawConfig["provider"],
        think = rawConfig["think"]?.toBoolean(),
        topP = rawConfig["topP"]?.toDoubleOrNull(),
        numCtx = rawConfig["numCtx"]?.toIntOrNull(),
        timeout = rawConfig["timeout"]?.toIntOrNull(),
        numPredict = rawConfig["numPredict"]?.toIntOrNull(),
        temperature = rawConfig["temperature"]?.toDoubleOrNull(),
        keepAliveMinutes = rawConfig["keepAliveMinutes"]?.toIntOrNull(),
        apiKey = rawConfig["apiKey"]?.trim()?.takeIf { it.isNotEmpty() },
        chatCompletionsPath = rawConfig["chatCompletionsPath"]?.trim()?.takeIf { it.isNotEmpty() }
      )
    }
  }
}

internal fun inferChatCompletionsPath(baseUrl: String): String {
  val lower: String = baseUrl.lowercase()
  return when {
    "bigmodel.cn" in lower -> "/chat/completions"
    else -> AgentConfiguration.DEFAULT_CHAT_COMPLETIONS_PATH
  }
}

private fun aggregateTokenUsage(messages: List<Map<String, Any?>>): Map<String, Any> {
  var totalSum = 0
  var promptSum = 0
  var completionSum = 0
  var contextTokens = 0

  for (message: Map<String, Any?> in messages) {
    val usage: Map<*, *> = message["tokenUsage"] as? Map<*, *> ?: continue

    promptSum += (usage["promptTokens"] as? Number)?.toInt() ?: 0
    completionSum += (usage["completionTokens"] as? Number)?.toInt() ?: 0
    totalSum += (usage["totalTokens"] as? Number)?.toInt() ?: 0
    contextTokens = ((usage["contextTokens"] as? Number)?.toInt() ?: 0).takeIf { it > 0 } ?: contextTokens
  }
  return mapOf(
    "promptTokens" to promptSum,
    "completionTokens" to completionSum,
    "totalTokens" to totalSum,
    "contextTokens" to contextTokens
  )
}

/**
 * The Agent-core routes: the run event stream, the ask channel, stopping a
 * run, and the session lifecycle. Everything here is what the agent itself
 * needs to run and be driven; client-derived endpoints (workspace, skill
 * building, tasks, catalogs, pairing) live in gradum.server.extensions and
 * can be removed without affecting this file.
 */
internal fun Application.registerCoreRoutes(core: ServerCore) {
  val serverConfiguration: ServerConfiguration = core.serverConfiguration
  val pendingQuestions: PendingQuestions = core.pendingQuestions
  val activeSessions: ConcurrentHashMap<String, SessionEntry> = core.activeSessions
  val activeRuns: ConcurrentHashMap<String, ActiveRun> = core.activeRuns
  val backgroundTaskManager = core.backgroundTaskManager

  val runScope: CoroutineScope = this

  routing {
    post("/events") {
      val reconnectRunId: String? =
        call.request.queryParameters["runId"]?.trim()?.takeIf { it.isNotEmpty() }
      if (reconnectRunId != null) {
        val since: Long = call.request.queryParameters["since"]?.toLongOrNull() ?: 0L
        core.purgeExpiredRuns()
        val reconnectRun: ActiveRun? = activeRuns[reconnectRunId]
        if (reconnectRun == null) {
          call.respondText(
            status = HttpStatusCode.NotFound,
            contentType = ContentType.Application.Json,
            text = JsonUtil.encodeMap(mapOf("status" to "not_found", "runId" to reconnectRunId)),
          )
          return@post
        }
        core.respondAsSubscriber(call = call, run = reconnectRun, since = since)
        return@post
      }

      val requestBody: EventsRequestBody = call.receive<EventsRequestBody>()
      val runId: String = UUID.randomUUID().toString()

      val rawProjectRoot: String? = requestBody.projectRoot
      if (rawProjectRoot.isNullOrBlank()) {
        call.respondText(
          text = JsonUtil.encodeMap(
            mapOf("error" to "projectRoot is required, the IDE must send the open project's absolute path")
          ),
          status = HttpStatusCode.BadRequest,
          contentType = ContentType.Application.Json,
        )
        return@post
      }
      val projectRootPath: Path = Paths.get(rawProjectRoot).toAbsolutePath().normalize()
      val projectRootFile: File = projectRootPath.toFile()
      if (!projectRootFile.exists() || !projectRootFile.isDirectory) {
        call.respondText(
          text = JsonUtil.encodeMap(
            mapOf("error" to "projectRoot is not an existing directory: $projectRootPath")
          ),
          status = HttpStatusCode.BadRequest,
          contentType = ContentType.Application.Json,
        )
        return@post
      }

      val resolvedSessionId: String = requestBody.sessionId?.trim()?.takeIf { it.isNotEmpty() } ?: SessionIds.next()
      val eventSequencer = EventStreamSequencer()
      val run = ActiveRun()
      core.purgeExpiredRuns()
      activeRuns[runId] = run
      val configOverrides: ConfigOverrides = fromRequestMap(requestBody.config)
      val resolvedToolMode: String =
        if (requestBody.toolCallXml != null) "agent"
        else requestBody.toolMode?.takeIf { it.isNotBlank() } ?: "agent"

      val serverDefaultModel: String? =
        serverConfiguration.defaultModelName.trim().takeIf { it.isNotEmpty() }

      val resolvedModelName: String = requestBody.model
        ?: serverDefaultModel
        ?: ModelIdentity.discoverModels().firstOrNull { it.available }?.modelName
        ?: ""

      val resolvedTarget: ModelIdentity.ResolvedModelTarget = ModelIdentity.resolveModelTarget(
        modelName = resolvedModelName,
        overrideApiKey = configOverrides.apiKey,
        overrideBaseUrl = configOverrides.baseUrl,
        overrideProvider = configOverrides.provider,
        fallbackApiKey = serverConfiguration.defaultApiKey,
        fallbackBaseUrl = serverConfiguration.defaultBaseUrl,
        fallbackProvider = Provider.fromStringOrDefault(configOverrides.provider).wireType
      )
      val resolvedProvider: Provider = Provider.fromStringOrDefault(resolvedTarget.providerType)
      val resolvedBaseUrl: String = resolvedTarget.baseUrl
      val thinkingMasterOn: Boolean =
        configOverrides.think ?: requestBody.think ?: serverConfiguration.defaultThinkEnabled

      val agentConfiguration = AgentConfiguration(
        baseUrl = resolvedBaseUrl,
        provider = resolvedProvider,
        toolMode = resolvedToolMode,
        modelName = resolvedModelName,
        apiKey = resolvedTarget.apiKey,
        projectRoot = projectRootPath.toString(),
        chatCompletionsPath =
          configOverrides.chatCompletionsPath ?: inferChatCompletionsPath(resolvedBaseUrl),
        topPValue = configOverrides.topP ?: AgentConfiguration.DEFAULT_TOP_P,
        promptVariant = PromptVariant.fromStringOrDefault(requestBody.promptVariant),
        enableThinking = thinkingMasterOn,
        thinkingLevel =
          if (thinkingMasterOn)
            ThinkingLevel.fromStringOrDefault(requestBody.thinkingLevel, default = ThinkingLevel.MEDIUM)
          else ThinkingLevel.OFF,
        timeoutSeconds = configOverrides.timeout ?: AgentConfiguration.DEFAULT_TIMEOUT_SECONDS,
        temperatureValue = configOverrides.temperature ?: AgentConfiguration.DEFAULT_TEMPERATURE,
        contextWindowSize = configOverrides.numCtx
          ?: resolveLocalContextWindow(
            provider = resolvedProvider,
            baseUrl = resolvedBaseUrl,
            modelName = resolvedModelName
          ),
        keepAliveMinutes = configOverrides.keepAliveMinutes ?: serverConfiguration.defaultKeepAliveMinutes,
        maxTokensToGenerate = configOverrides.numPredict ?: AgentConfiguration.DEFAULT_MAX_TOKENS_TO_GENERATE,
        sessionId = resolvedSessionId,
        serverUrl = "http://${serverConfiguration.hostAddress}:${serverConfiguration.portNumber}",
        serverApiKey = serverConfiguration.authToken
      )

      runScope.launch(Dispatchers.IO) {
        try {
          val registerChildSession: (String, Agent) -> Unit = { childId: String, childAgent: Agent ->
            val childEntry = SessionEntry(
              agent = childAgent,
              sessionId = resolvedSessionId,
              parentRunId = runId
            )
            activeSessions[childId] = childEntry
            activeSessions.computeIfPresent(runId) { _: String, parentEntry: SessionEntry ->
              parentEntry.childRunIds.add(childId)
              parentEntry
            }
            logger.info("Registered sub-agent $childId under run $runId")
          }
          val unregisterChildSession: (String) -> Unit = { childId: String ->
            activeSessions.remove(childId)?.let {
              activeSessions.computeIfPresent(runId) { _: String, parentEntry: SessionEntry ->
                parentEntry.childRunIds.remove(childId)
                parentEntry
              }
              logger.info("Unregistered sub-agent $childId")
            }
          }

          val agentInstance = Agent(
            configuration = agentConfiguration,
            emitEvent = { eventType: String, data: Map<String, Any> ->
              when (eventType) {
                GradumEventType.SUB_AGENT_START.wireName ->
                  activeSessions[runId]?.subAgents?.add(data)

                GradumEventType.SUB_AGENT_SESSION_END.wireName ->
                  activeSessions[runId]?.subAgents?.clear()
              }

              val seq: Long = eventSequencer.claimSequence()
              val eventFrame: Map<String, Any?> = mapOf(
                "data" to data,
                "type" to eventType,
                "runId" to runId,
                "sessionId" to resolvedSessionId,
                "gap" to eventSequencer.pendingGap(),
                "seq" to seq,
                "timestamp" to LocalDateTime.now().toString()
              )
              val ndjsonLine: String = JsonUtil.encodeMap(eventFrame) + "\n"
              EventStreamDump.append(ndjsonLine)
              if (!run.publish(seq, ndjsonLine)) {
                eventSequencer.recordDrop()
                logger.warn(
                  "Events channel full for run $runId — dropping event " +
                    "'$eventType' (client is not draining; a reconnect replays from the buffer)"
                )
              } else {
                eventSequencer.markDelivered()
              }
            },
            askScopeHolder = pendingQuestions,
            plugins = serverConfiguration.plugins,
            registerChildSession = registerChildSession,
            unregisterChildSession = unregisterChildSession,
          )

          activeSessions[runId] = SessionEntry(agent = agentInstance, sessionId = resolvedSessionId)
          agentInstance.executeTask(
            userInput = requestBody.message,
            messageId = requestBody.messageId,
            toolCallXml = requestBody.toolCallXml,
            loadPreviousContext = requestBody.loadContext,
            displayText = requestBody.displayText.orEmpty(),
            attachments = requestBody.attachments.map { attachment ->
              AttachmentPayload(
                type = attachment.type,
                data = attachment.data.orEmpty(),
                mime = attachment.mime,
                filename = attachment.filename,
                path = attachment.path,
                endLine = attachment.endLine,
                startLine = attachment.startLine,
                errorCount = attachment.errorCount,
                symbolName = attachment.symbolName,
                attachmentText = attachment.attachmentText,
              )
            },
          )
        } finally {
          val undeliveredDrops: Int = eventSequencer.pendingGap()
          if (undeliveredDrops > 0) {
            logger.warn(
              "Run $runId ended with $undeliveredDrops dropped event(s) never " +
                "reported to the client"
            )
          }
          activeSessions.remove(runId)
          run.markFinished()
        }
      }

      core.respondAsSubscriber(call = call, run = run, since = 0L)
    }

    post("/events/respond") {
      val requestBody: RespondRequestBody = call.receive<RespondRequestBody>()
      val sessionId: String = requestBody.sessionId.trim()
      val requestId: String = requestBody.requestId.trim()
      if (sessionId.isEmpty() || requestId.isEmpty()) {
        call.respondText(
          text = JsonUtil.encodeMap(mapOf("error" to "sessionId and requestId are required")),
          status = HttpStatusCode.BadRequest,
          contentType = ContentType.Application.Json,
        )
        return@post
      }

      val (action, toResult) =
        when {
          requestBody.cancelled ->
            "cancelled" to pendingQuestions.completeCancelled(sessionId, requestId)

          requestBody.choice != null ->
            "choice" to pendingQuestions.completeChoice(sessionId, requestId, requestBody.choice)

          requestBody.text != null ->
            "text" to pendingQuestions.completeText(sessionId, requestId, requestBody.text)

          else -> "" to null
        }

      if (action.isEmpty()) {
        call.respondText(
          text = JsonUtil.encodeMap(mapOf("error" to "exactly one of choice, text, or cancelled must be provided")),
          status = HttpStatusCode.BadRequest,
          contentType = ContentType.Application.Json,
        )
        return@post
      }

      if (toResult == null) {
        call.respondText(
          text = JsonUtil.encodeMap(mapOf("status" to "not_found", "sessionId" to sessionId, "requestId" to requestId)),
          status = HttpStatusCode.NotFound,
          contentType = ContentType.Application.Json,
        )
        return@post
      }

      call.respondText(
        text = JsonUtil.encodeMap(mapOf("status" to "delivered", "sessionId" to sessionId, "requestId" to requestId)),
        contentType = ContentType.Application.Json,
      )
    }

    post("/stop") {
      val requestBody = call.receive<StopRequestBody>()
      val runId = requestBody.runId
      val targetEntry = activeSessions.remove(runId)

      if (targetEntry != null) {
        activeRuns.remove(runId)
        val agentsToStop: MutableList<Agent> = mutableListOf(targetEntry.agent)
        val childIdsToRemove: MutableList<String> = mutableListOf()

        fun collectDescendants(entry: SessionEntry) {
          for (childId: String in entry.childRunIds.toSet()) {
            val childEntry: SessionEntry? = activeSessions.remove(childId)
            if (childEntry != null) {
              agentsToStop.add(childEntry.agent)
              childIdsToRemove.add(childId)
              collectDescendants(childEntry)
            }
          }
        }
        collectDescendants(targetEntry)

        targetEntry.childRunIds.removeAll(childIdsToRemove.toSet())

        for (agent: Agent in agentsToStop) agent.abort()

        call.respondText(
          text = JsonUtil.encodeMap(
            mapOf(
              "status" to "stopped",
              "runId" to runId,
              "cascaded" to agentsToStop.size - 1
            )
          ),
          contentType = ContentType.Application.Json
        )
      } else {
        call.respondText(
          status = HttpStatusCode.NotFound,
          contentType = ContentType.Application.Json,
          text = JsonUtil.encodeMap(mapOf("status" to "not_found", "runId" to runId))
        )
      }
    }

    post("/session/delete") {
      val authToken: String? = serverConfiguration.authToken?.takeIf { it.isNotEmpty() }
      if (authToken != null &&
        ServerAuth.sessionRemainingSeconds(
          call.request.cookies[ServerAuth.SESSION_COOKIE_NAME],
          authToken,
        ) == null
      ) {
        call.respondText(
          status = HttpStatusCode.Unauthorized,
          contentType = ContentType.Application.Json,
          text = JsonUtil.encodeMap(mapOf("error" to "unauthorized")),
        )
        return@post
      }

      val requestBody = call.receive<DeleteSessionRequestBody>()
      val rawProjectRoot: String = requestBody.projectRoot
      if (rawProjectRoot.isBlank()) {
        call.respondText(
          text = JsonUtil.encodeMap(mapOf("error" to "projectRoot is required")),
          status = HttpStatusCode.BadRequest,
          contentType = ContentType.Application.Json,
        )
        return@post
      }
      val sessionKey: String = requestBody.sessionId.trim()
      if (sessionKey.isEmpty()) {
        call.respondText(
          text = JsonUtil.encodeMap(mapOf("error" to "sessionId is required")),
          status = HttpStatusCode.BadRequest,
          contentType = ContentType.Application.Json,
        )
        return@post
      }

      val projectRootPath: Path = Paths.get(rawProjectRoot).toAbsolutePath().normalize()
      val sessionsRoot: Path = projectRootPath.resolve(".gradum").resolve("sessions").normalize()
      val sessionDir: Path = sessionsRoot.resolve(sessionKey).normalize()

      if (sessionKey == "." || sessionKey == ".." || !sessionDir.startsWith(sessionsRoot) ||
        sessionDir.parent != sessionsRoot
      ) {
        call.respondText(
          text = JsonUtil.encodeMap(mapOf("error" to "invalid sessionId")),
          status = HttpStatusCode.BadRequest,
          contentType = ContentType.Application.Json,
        )
        return@post
      }

      val sessionFile: File = sessionDir.toFile()
      if (!sessionFile.exists()) {
        call.respondText(
          status = HttpStatusCode.NotFound,
          contentType = ContentType.Application.Json,
          text = JsonUtil.encodeMap(mapOf("status" to "not_found", "sessionId" to sessionKey)),
        )
        return@post
      }

      SessionSnapshotManager.discardSnapshot(
        sessionId = sessionKey,
        projectRoot = projectRootPath.toString()
      )

      backgroundTaskManager.cancelSession(sessionKey)

      ChatDb.deleteSession(projectRoot = projectRootPath, sessionId = sessionKey)

      val isDeleted: Boolean = sessionFile.deleteRecursively()
      val resultStatus: String = if (isDeleted) "deleted" else "partial_failure"
      call.respondText(
        contentType = ContentType.Application.Json,
        text = JsonUtil.encodeMap(mapOf("status" to resultStatus, "sessionId" to sessionKey)),
      )
    }

    post("/session/rewind") {
      val requestBody = call.receive<RewindSessionRequestBody>()
      val rawProjectRoot: String = requestBody.projectRoot
      if (rawProjectRoot.isBlank()) {
        call.respondText(
          text = JsonUtil.encodeMap(mapOf("error" to "projectRoot is required")),
          status = HttpStatusCode.BadRequest,
          contentType = ContentType.Application.Json,
        )
        return@post
      }
      val sessionKey: String = requestBody.sessionId.trim()
      if (sessionKey.isEmpty()) {
        call.respondText(
          text = JsonUtil.encodeMap(mapOf("error" to "sessionId is required")),
          status = HttpStatusCode.BadRequest,
          contentType = ContentType.Application.Json,
        )
        return@post
      }
      val messageId: String = requestBody.messageId.trim()
      if (messageId.isEmpty()) {
        call.respondText(
          text = JsonUtil.encodeMap(mapOf("error" to "messageId is required")),
          status = HttpStatusCode.BadRequest,
          contentType = ContentType.Application.Json,
        )
        return@post
      }

      val projectRootPath: Path = Paths.get(rawProjectRoot).toAbsolutePath().normalize()
      val sessionsRoot: Path = projectRootPath.resolve(".gradum").resolve("sessions").normalize()
      val sessionDir: Path = sessionsRoot.resolve(sessionKey).normalize()

      if (sessionKey == "." || sessionKey == ".." || !sessionDir.startsWith(sessionsRoot) ||
        sessionDir.parent != sessionsRoot
      ) {
        call.respondText(
          text = JsonUtil.encodeMap(mapOf("error" to "invalid sessionId")),
          status = HttpStatusCode.BadRequest,
          contentType = ContentType.Application.Json,
        )
        return@post
      }

      if (!sessionDir.toFile().exists()) {
        call.respondText(
          status = HttpStatusCode.NotFound,
          contentType = ContentType.Application.Json,
          text = JsonUtil.encodeMap(mapOf("status" to "not_found", "sessionId" to sessionKey)),
        )
        return@post
      }

      val previousTitle: String = SessionTranscriptWriter
        .readMeta(projectRoot = projectRootPath, sessionId = sessionKey)?.title.orEmpty()

      backgroundTaskManager.cancelSession(sessionKey)

      val rewinded: Boolean = ContextManager(sessionDir).rewindTo(messageId)
      if (rewinded) {
        SessionSnapshotManager.revertTurnSnapshot(
          projectRoot = projectRootPath.toString(),
          sessionId = sessionKey,
          messageId = messageId
        )

        if (previousTitle.isNotBlank()) {
          SessionTranscriptWriter.renameSession(
            projectRoot = projectRootPath,
            sessionId = sessionKey,
            newTitle = previousTitle
          )
        }
      }
      call.respondText(
        status = if (rewinded) HttpStatusCode.OK else HttpStatusCode.NotFound,
        contentType = ContentType.Application.Json,
        text = JsonUtil.encodeMap(
          mapOf(
            "status" to if (rewinded) "rewound" else "message_not_found",
            "sessionId" to sessionKey,
            "messageId" to messageId
          )
        ),
      )
    }

    get("/sessions") {
      val rawProjectRoot: String? = call.request.queryParameters["projectRoot"]
      if (rawProjectRoot.isNullOrBlank()) {
        call.respondText(
          text = JsonUtil.encodeMap(mapOf("error" to "projectRoot is required")),
          status = HttpStatusCode.BadRequest,
          contentType = ContentType.Application.Json,
        )
        return@get
      }
      val projectRootPath: Path = Paths.get(rawProjectRoot).toAbsolutePath().normalize()
      val sessionList: List<Map<String, Any?>> =
        SessionTranscriptWriter.listSessions(projectRoot = projectRootPath).map { meta ->
          mapOf(
            "id" to meta.sessionId,
            "title" to meta.title,
            "model" to meta.modelName,
            "createdAt" to meta.createdAt,
            "updatedAt" to meta.updatedAt
          )
        }
      call.respondText(
        contentType = ContentType.Application.Json,
        text = Json.encodeToString(JsonElement.serializer(), JsonUtil.toJsonElement(sessionList))
      )
    }

    post("/sessions/merge") {
      val requestBody: MergeSessionsRequestBody = call.receive<MergeSessionsRequestBody>()
      val rawProjectRoot: String = requestBody.projectRoot
      if (rawProjectRoot.isBlank()) {
        call.respondText(
          text = JsonUtil.encodeMap(mapOf("error" to "projectRoot is required")),
          status = HttpStatusCode.BadRequest,
          contentType = ContentType.Application.Json,
        )
        return@post
      }
      val sourceIds: List<String> = requestBody.sessionIds.map { it.trim() }.filter { it.isNotEmpty() }
      if (sourceIds.size < 2) {
        call.respondText(
          text = JsonUtil.encodeMap(mapOf("error" to "sessionIds must list at least two sessions")),
          status = HttpStatusCode.BadRequest,
          contentType = ContentType.Application.Json,
        )
        return@post
      }
      if (requestBody.baseTitle.isBlank()) {
        call.respondText(
          text = JsonUtil.encodeMap(mapOf("error" to "baseTitle is required")),
          status = HttpStatusCode.BadRequest,
          contentType = ContentType.Application.Json,
        )
        return@post
      }

      val projectRootPath: Path = Paths.get(rawProjectRoot).toAbsolutePath().normalize()
      val mergeResult: SessionMerger.MergeResult? = SessionMerger.merge(
        projectRoot = projectRootPath,
        sourceIds = sourceIds,
        baseTitle = requestBody.baseTitle
      )
      if (mergeResult == null) {
        call.respondText(
          status = HttpStatusCode.NotFound,
          contentType = ContentType.Application.Json,
          text = JsonUtil.encodeMap(mapOf("status" to "source_not_found")),
        )
        return@post
      }
      call.respondText(
        contentType = ContentType.Application.Json,
        text = JsonUtil.encodeMap(
          mapOf(
            "status" to "merged",
            "sessionId" to mergeResult.sessionId,
            "title" to mergeResult.title
          )
        ),
      )
    }

    get("/session/state") {
      val rawProjectRoot: String? = call.request.queryParameters["projectRoot"]
      val sessionKey: String = call.request.queryParameters["sessionId"]?.trim().orEmpty()
      if (rawProjectRoot.isNullOrBlank() || sessionKey.isEmpty()) {
        call.respondText(
          text = JsonUtil.encodeMap(mapOf("error" to "projectRoot and sessionId are required")),
          status = HttpStatusCode.BadRequest,
          contentType = ContentType.Application.Json,
        )
        return@get
      }
      val projectRootPath: Path = Paths.get(rawProjectRoot).toAbsolutePath().normalize()

      val storedState: JsonObject? = SessionStateStore.read(projectRootPath, sessionKey)
      val transcriptMeta: SessionTranscriptWriter.TranscriptMeta? =
        SessionTranscriptWriter.readMeta(projectRootPath, sessionKey)
      if (storedState == null && transcriptMeta == null) {
        call.respondText(
          status = HttpStatusCode.NotFound,
          contentType = ContentType.Application.Json,
          text = JsonUtil.encodeMap(mapOf("status" to "not_found", "sessionId" to sessionKey)),
        )
        return@get
      }

      val storedMessages: List<Map<String, Any?>> =
        SessionHistoryReader.readStoredMessages(
          (storedState?.get("messages") as? JsonArray)?.toList() ?: emptyList()
        )
      val bubbles: List<Map<String, Any?>> = SessionHistoryReader.toBubbles(storedMessages)
      val sinceIndex: Int = call.request.queryParameters["since"]?.toIntOrNull() ?: -1

      val activeEntry: Map.Entry<String, SessionEntry>? = activeSessions.entries
        .firstOrNull { entry: Map.Entry<String, SessionEntry> -> entry.value.sessionId == sessionKey }
      val activeRunId: String? = activeEntry?.key

      call.respondText(
        contentType = ContentType.Application.Json,
        text = JsonUtil.encodeMap(
          mapOf(
            "runId" to activeRunId,
            "sessionId" to sessionKey,
            "isRunning" to (activeRunId != null),
            "lastMessageIndex" to (bubbles.size - 1),
            "title" to (transcriptMeta?.title ?: ""),
            "messages" to bubbles.drop(sinceIndex + 1),
            "modelName" to (transcriptMeta?.modelName ?: ""),
            "createdAt" to (transcriptMeta?.createdAt ?: 0L),
            "updatedAt" to (transcriptMeta?.updatedAt ?: 0L),
            "tokenUsage" to aggregateTokenUsage(storedMessages),
            "pendingAsks" to pendingQuestions.pending(sessionKey),
            "pendingBackgroundTasks" to backgroundTaskManager.pendingForSession(sessionKey),
            "subAgents" to (activeEntry?.value?.subAgents?.toList() ?: emptyList())
          )
        ),
      )
    }

    post("/session/rename") {
      val requestBody = call.receive<RenameSessionRequestBody>()
      val rawProjectRoot: String = requestBody.projectRoot
      if (rawProjectRoot.isBlank()) {
        call.respondText(
          text = JsonUtil.encodeMap(mapOf("error" to "projectRoot is required")),
          status = HttpStatusCode.BadRequest,
          contentType = ContentType.Application.Json,
        )
        return@post
      }
      val sessionKey: String = requestBody.sessionId.trim()
      if (sessionKey.isEmpty()) {
        call.respondText(
          text = JsonUtil.encodeMap(mapOf("error" to "sessionId is required")),
          status = HttpStatusCode.BadRequest,
          contentType = ContentType.Application.Json,
        )
        return@post
      }
      if (requestBody.title.isBlank()) {
        call.respondText(
          text = JsonUtil.encodeMap(mapOf("error" to "title is required")),
          status = HttpStatusCode.BadRequest,
          contentType = ContentType.Application.Json,
        )
        return@post
      }

      val projectRootPath: Path = Paths.get(rawProjectRoot).toAbsolutePath().normalize()
      val renamed: Boolean = SessionTranscriptWriter.renameSession(
        projectRoot = projectRootPath,
        sessionId = sessionKey,
        newTitle = requestBody.title
      )
      call.respondText(
        status = if (renamed) HttpStatusCode.OK else HttpStatusCode.NotFound,
        contentType = ContentType.Application.Json,
        text = JsonUtil.encodeMap(
          mapOf("status" to if (renamed) "renamed" else "not_found", "sessionId" to sessionKey)
        ),
      )
    }

    // Product-level UI routes (editor pages) are installed by the host
    // application; the engine itself serves only the API.
    serverConfiguration.uiRoutes?.invoke(serverConfiguration, this)
  }
}
