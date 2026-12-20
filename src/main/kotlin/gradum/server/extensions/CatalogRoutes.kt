package gradum.server.extensions

import gradum.*
import gradum.client.LmStudioModelCapabilities
import gradum.client.LmStudioModelCatalog
import gradum.client.OllamaModelCapabilities
import gradum.client.OllamaModelCatalog
import gradum.mode.AgentMode
import gradum.mode.ModeRegistry
import gradum.server.HealthMonitor
import gradum.server.ServerCore
import gradum.utils.JsonUtil
import io.ktor.http.*
import io.ktor.server.application.*
import io.ktor.server.request.*
import io.ktor.server.response.*
import io.ktor.server.routing.*
import kotlinx.coroutines.async
import kotlinx.coroutines.awaitAll
import kotlinx.coroutines.coroutineScope
import kotlinx.serialization.Serializable
import java.time.Duration
import java.time.LocalDateTime

@Serializable
data class ProviderProbeRequest(
  val kind: String,
  val baseUrl: String,
  val apiKey: String? = null,
)

internal fun Application.registerCatalogExtension(core: ServerCore) {
  routing {
    get("/health") {
      val uptimeSeconds: Long = Duration.between(core.serverStartTime, LocalDateTime.now()).seconds
      val aggregate: Map<String, Any?> = HealthMonitor.snapshot()

      val presence: HealthMonitor.Presence =
        HealthMonitor.recordPresence(call.request.local.remoteHost)
      call.respondText(
        text = JsonUtil.encodeMap(
          mapOf(
            "status" to aggregate["status"],
            "uptimeSeconds" to uptimeSeconds,
            "version" to Version.GRADUM_VERSION,
            "timestamp" to LocalDateTime.now().toString(),
            "onlineDevices" to presence.total,
            "onlineExternal" to presence.external,
            "system" to aggregate["system"],
            "components" to aggregate["components"]
          )
        ),
        contentType = ContentType.Application.Json
      )
    }

    get("/models") {
      val discoveredModels: List<ModelEntry> = ModelIdentity.discoverModels()

      val ollamaCatalogs: Map<String, OllamaModelCatalog> = discoveredModels
        .filter { it.providerType == Provider.OLLAMA.wireType }
        .map { it.serverUrl }
        .distinct()
        .associateWith { serverUrl -> OllamaModelCatalog(baseUrl = serverUrl) }
      val lmStudioCatalogs: Map<String, LmStudioModelCatalog> = discoveredModels
        .filter { it.providerType == Provider.LMSTUDIO.wireType }
        .map { it.serverUrl }
        .distinct()
        .associateWith { serverUrl -> LmStudioModelCatalog(baseUrl = serverUrl) }
      val enrichedModels: List<ModelEntry> =
        if (ollamaCatalogs.isNotEmpty() || lmStudioCatalogs.isNotEmpty()) {
          coroutineScope {
            discoveredModels.map { entry ->
              async {
                val ollamaCatalog: OllamaModelCatalog? = ollamaCatalogs[entry.serverUrl]
                val lmStudioCatalog: LmStudioModelCatalog? = lmStudioCatalogs[entry.serverUrl]
                when {
                  ollamaCatalog != null -> {
                    val caps: OllamaModelCapabilities = ollamaCatalog.capabilitiesFor(modelName = entry.modelName)
                    entry.copy(
                      reasoning = caps.supportsThinking,
                      reasoningLevels = caps.supportsThinkingLevels,
                      toolCall = caps.supportsTools,
                      attachment = caps.supportsVision,
                      contextLimit = caps.contextLength,
                      parameterSizeB = caps.parameterSizeB ?: entry.parameterSizeB
                    )
                  }

                  lmStudioCatalog != null -> {
                    val caps: LmStudioModelCapabilities = lmStudioCatalog.capabilitiesFor(modelName = entry.modelName)
                    entry.copy(
                      reasoning = caps.reasoningOptions.isNotEmpty(),
                      reasoningLevels = caps.reasoningOptions.isNotEmpty(),
                      toolCall = caps.supportsTools,
                      attachment = caps.supportsVision || entry.attachment
                    )
                  }

                  else -> entry
                }
              }
            }.awaitAll()
          }
        } else {
          discoveredModels
        }
      val modelToJson: (ModelEntry) -> Map<String, Any?> = { entry: ModelEntry ->
        mapOf(
          "name" to entry.modelName,
          "server" to entry.serverUrl,
          "toolCall" to entry.toolCall,
          "reasoning" to entry.reasoning,
          "reasoningLevels" to entry.reasoningLevels,
          "available" to entry.available,
          "provider" to entry.providerType,
          "attachment" to entry.attachment,
          "serverName" to entry.serverName,
          "openWeights" to entry.openWeights,
          "remoteHost" to entry.remoteHost,
          "parameterSizeB" to entry.parameterSizeB,
          "contextLimit" to entry.contextLimit,
          "contextWindow" to if (entry.providerType == Provider.OLLAMA.wireType) {
            if (entry.contextLimit > 0) entry.contextLimit.coerceAtMost(AgentConfiguration.AUTO_CONTEXT_WINDOW_CEILING)
            else AgentConfiguration.DEFAULT_CONTEXT_WINDOW_SIZE
          } else {
            0
          },
          "unavailableReason" to entry.unavailableReason?.name
        )
      }
      call.respondText(
        text = JsonUtil.encodeMap(
          mapOf("models" to enrichedModels.map(modelToJson))
        ),
        contentType = ContentType.Application.Json
      )
    }

    get("/modes") {
      val modesToJson: List<Map<String, Any?>> = ModeRegistry.list().map { mode: AgentMode ->
        mapOf(
          "id" to mode.id,
          "label" to mode.label,
          "description" to mode.description,
          "aliases" to mode.aliases,
        )
      }
      call.respondText(
        text = JsonUtil.encodeMap(mapOf("modes" to modesToJson)),
        contentType = ContentType.Application.Json
      )
    }

    post("/provider/probe") {
      val requestBody: ProviderProbeRequest = call.receive<ProviderProbeRequest>()
      val result: ModelIdentity.ProviderProbeResult =
        ModelIdentity.probeProvider(requestBody.kind, requestBody.baseUrl, requestBody.apiKey)
      call.respondText(
        text = JsonUtil.encodeMap(
          mapOf(
            "status" to result.status,
            "latencyMs" to result.latencyMs,
            "error" to result.error,
          )
        ),
        contentType = ContentType.Application.Json
      )
    }
  }
}
