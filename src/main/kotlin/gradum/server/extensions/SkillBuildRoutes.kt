package gradum.server.extensions

import gradum.server.ServerCore
import gradum.skill.external.ExternalSkillHost
import gradum.utils.JsonUtil
import io.ktor.http.*
import io.ktor.server.application.*
import io.ktor.server.request.*
import io.ktor.server.response.*
import io.ktor.server.routing.*
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.currentCoroutineContext
import kotlinx.coroutines.ensureActive
import kotlinx.serialization.Serializable
import org.slf4j.Logger
import org.slf4j.LoggerFactory

private val logger: Logger = LoggerFactory.getLogger("GradumSkillBuildRoutes")

@Serializable
internal data class SkillDeployRequest(val name: String, val source: String)

internal fun Application.registerSkillBuildExtension(core: ServerCore) {
  routing {
    post("/skills/build") {
      val scanner = ExternalSkillHost.scanner
      if (scanner == null) {
        call.respondText(
          text = JsonUtil.encodeMap(mapOf("error" to "External skills directory is not initialized")),
          status = HttpStatusCode.ServiceUnavailable,
          contentType = ContentType.Application.Json,
        )
        return@post
      }
      val request: SkillDeployRequest =
        try {
          call.receive<SkillDeployRequest>()
        } catch (malformedBody: Exception) {
          if (malformedBody is CancellationException) {
            currentCoroutineContext().ensureActive()
          }
          call.respondText(
            text = JsonUtil.encodeMap(mapOf("error" to "Invalid build request body: ${malformedBody.message}")),
            status = HttpStatusCode.BadRequest,
            contentType = ContentType.Application.Json,
          )
          return@post
        }
      val buildResult =
        try {
          scanner.compileOnly(request.name, request.source)
        } catch (invalidName: IllegalArgumentException) {
          call.respondText(
            text = JsonUtil.encodeMap(mapOf("error" to (invalidName.message ?: "Invalid skill name"))),
            status = HttpStatusCode.BadRequest,
            contentType = ContentType.Application.Json,
          )
          return@post
        } catch (buildFailure: Exception) {
          logger.error("Skill build failed for {}", request.name, buildFailure)
          call.respondText(
            text = JsonUtil.encodeMap(
              mapOf("error" to "Build failed: ${buildFailure.message ?: buildFailure.toString()}")
            ),
            status = HttpStatusCode.InternalServerError,
            contentType = ContentType.Application.Json,
          )
          return@post
        }
      call.respondSkillCompileResult(buildResult)
    }
  }
}
