package gradum.server.extensions

import gradum.skill.external.DeployResult
import gradum.skill.external.ExternalDiagnosticSeverity
import gradum.utils.JsonUtil
import io.ktor.http.*
import io.ktor.server.application.*
import io.ktor.server.response.*

internal suspend fun ApplicationCall.respondSkillCompileResult(result: DeployResult) {
  respondText(
    text = JsonUtil.encodeMap(
      mapOf(
        "fileName" to result.fileName,
        "compiled" to result.compiled,
        "diagnostics" to result.diagnostics
          .filter { diagnostic -> diagnostic.severity != ExternalDiagnosticSeverity.INFO }
          .map { diagnostic ->
            mapOf(
              "severity" to diagnostic.severity.name.lowercase(),
              "message" to diagnostic.message,
              "line" to diagnostic.line,
              "column" to diagnostic.column,
            )
          },
      )
    ),
    contentType = ContentType.Application.Json,
  )
}
