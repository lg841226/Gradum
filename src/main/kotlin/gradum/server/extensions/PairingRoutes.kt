package gradum.server.extensions

import gradum.server.ServerAuth
import gradum.server.ServerCore
import gradum.utils.JsonUtil
import io.ktor.http.*
import io.ktor.server.application.*
import io.ktor.server.request.*
import io.ktor.server.response.*
import io.ktor.server.routing.*
import kotlinx.serialization.Serializable

@Serializable
internal data class PairRequestBody(val code: String = "")

/**
 * Client extension: the pairing-code exchange that unlocks editing from other
 * devices. The guard in App.kt keeps /skills/pair token-exempt by path, which
 * is harmless when this route is absent (the request just 404s).
 */
internal fun Application.registerPairingExtension(core: ServerCore) {
  routing {
    post(ServerAuth.PAIR_PATH) {
      val requestBody: PairRequestBody = call.receive<PairRequestBody>()
      if (!core.pairingState.tryUnlock(requestBody.code)) {
        call.respondText(
          text = JsonUtil.encodeMap(mapOf("error" to "bad pairing code")),
          status = HttpStatusCode.Unauthorized,
          contentType = ContentType.Application.Json,
        )
        return@post
      }
      val authToken: String? = core.serverConfiguration.authToken?.takeIf { it.isNotEmpty() }
      if (authToken != null) {
        call.response.header(
          HttpHeaders.SetCookie,
          ServerAuth.sessionCookieHeader(authToken, core.serverConfiguration.sessionTtlSeconds),
        )
      }
      call.respondText(
        text = JsonUtil.encodeMap(mapOf("ok" to true)),
        contentType = ContentType.Application.Json,
      )
    }
  }
}
