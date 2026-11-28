package gradum.server.extensions

import gradum.server.ServerCore
import gradum.utils.JsonUtil
import io.ktor.http.*
import io.ktor.server.application.*
import io.ktor.server.request.*
import io.ktor.server.response.*
import io.ktor.server.routing.*
import kotlinx.serialization.Serializable
import kotlinx.serialization.json.Json
import kotlinx.serialization.json.JsonElement

@Serializable
internal data class TaskSubmitRequest(
  val command: String,
  val sessionId: String,
  val projectRoot: String,
  val timeoutSeconds: Long? = null
)

/**
 * Client extension: the background-task panel API over the core-owned
 * BackgroundTaskManager (the manager itself is initialized in ServerCore
 * because the agent reaches it through its singleton). Deleting this file
 * only removes the client view of tasks, not task execution.
 */
internal fun Application.registerTaskExtension(core: ServerCore) {
  val backgroundTaskManager = core.backgroundTaskManager

  routing {
    post("/tasks") {
      val requestBody = call.receive<TaskSubmitRequest>()
      val sessionId: String = requestBody.sessionId.trim()
      if (sessionId.isEmpty()) {
        call.respondText(
          text = JsonUtil.encodeMap(mapOf("error" to "sessionId is required")),
          status = HttpStatusCode.BadRequest,
          contentType = ContentType.Application.Json,
        )
        return@post
      }
      val command: String = requestBody.command.trim()
      if (command.isEmpty()) {
        call.respondText(
          text = JsonUtil.encodeMap(mapOf("error" to "command is required")),
          status = HttpStatusCode.BadRequest,
          contentType = ContentType.Application.Json,
        )
        return@post
      }

      val projectRoot: String = requestBody.projectRoot.trim()
      if (projectRoot.isEmpty()) {
        call.respondText(
          text = JsonUtil.encodeMap(mapOf("error" to "projectRoot is required")),
          status = HttpStatusCode.BadRequest,
          contentType = ContentType.Application.Json,
        )
        return@post
      }

      val timeoutSeconds: Long = requestBody.timeoutSeconds ?: 600L
      val backgroundJob = backgroundTaskManager.submit(
        sessionId = sessionId,
        command = command,
        projectRoot = projectRoot,
        timeoutSeconds = timeoutSeconds,
      )

      call.respondText(
        status = HttpStatusCode.Accepted,
        text = JsonUtil.encodeMap(
          mapOf(
            "taskId" to backgroundJob.taskId,
            "status" to backgroundJob.status.name.lowercase(),
            "startedAt" to backgroundJob.startedAt,
          )
        ),
        contentType = ContentType.Application.Json,
      )
    }

    get("/tasks") {
      val sessionId: String = call.request.queryParameters["sessionId"]?.trim().orEmpty()
      if (sessionId.isEmpty()) {
        call.respondText(
          text = JsonUtil.encodeMap(mapOf("error" to "sessionId query parameter is required")),
          status = HttpStatusCode.BadRequest,
          contentType = ContentType.Application.Json,
        )
        return@get
      }

      val jobs = backgroundTaskManager.listForSession(sessionId)
      call.respondText(
        text = Json.encodeToString(
          JsonElement.serializer(),
          JsonUtil.toJsonElement(jobs.map { job ->
            mapOf(
              "taskId" to job.taskId,
              "status" to job.status.name.lowercase(),
              "command" to job.command,
              "startedAt" to job.startedAt,
            )
          })
        ),
        contentType = ContentType.Application.Json,
      )
    }

    get("/tasks/{taskId}") {
      val taskId: String = call.parameters["taskId"]?.trim().orEmpty()
      if (taskId.isEmpty()) {
        call.respondText(
          text = JsonUtil.encodeMap(mapOf("error" to "taskId path parameter is required")),
          status = HttpStatusCode.BadRequest,
          contentType = ContentType.Application.Json,
        )
        return@get
      }

      val outcome = backgroundTaskManager.getOutcome(taskId)
      if (outcome == null) {
        val jobSnapshot = backgroundTaskManager.get(taskId)
        if (jobSnapshot == null) {
          call.respondText(
            status = HttpStatusCode.NotFound,
            text = JsonUtil.encodeMap(mapOf("status" to "not_found", "taskId" to taskId)),
            contentType = ContentType.Application.Json,
          )
          return@get
        }
        call.respondText(
          text = JsonUtil.encodeMap(
            mapOf(
              "output" to null,
              "exitCode" to null,
              "durationMs" to null,
              "taskId" to jobSnapshot.taskId,
              "command" to jobSnapshot.command,
              "startedAt" to jobSnapshot.startedAt,
              "status" to jobSnapshot.status.name.lowercase()
            )
          ),
          contentType = ContentType.Application.Json,
        )
        return@get
      }

      call.respondText(
        text = JsonUtil.encodeMap(
          mapOf(
            "taskId" to outcome.job.taskId,
            "status" to outcome.job.status.name.lowercase(),
            "command" to outcome.job.command,
            "startedAt" to outcome.job.startedAt,
            "exitCode" to outcome.exitCode,
            "durationMs" to outcome.durationMs,
            "output" to outcome.output,
          )
        ),
        contentType = ContentType.Application.Json,
      )
    }

    delete("/tasks/{taskId}") {
      val taskId: String = call.parameters["taskId"]?.trim().orEmpty()
      if (taskId.isEmpty()) {
        call.respondText(
          text = JsonUtil.encodeMap(mapOf("error" to "taskId path parameter is required")),
          status = HttpStatusCode.BadRequest,
          contentType = ContentType.Application.Json,
        )
        return@delete
      }

      val cancelled: Boolean = backgroundTaskManager.cancel(taskId)
      if (!cancelled) {
        val jobSnapshot = backgroundTaskManager.get(taskId)
        if (jobSnapshot == null) {
          call.respondText(
            status = HttpStatusCode.NotFound,
            text = JsonUtil.encodeMap(mapOf("status" to "not_found", "taskId" to taskId)),
            contentType = ContentType.Application.Json,
          )
          return@delete
        }
      }

      call.respondText(
        text = JsonUtil.encodeMap(mapOf("status" to "cancelled", "taskId" to taskId)),
        contentType = ContentType.Application.Json,
      )
    }
  }
}
