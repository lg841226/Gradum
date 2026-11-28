package gradum.server

import gradum.skill.PendingQuestions
import io.ktor.client.request.*
import io.ktor.client.statement.*
import io.ktor.http.*
import io.ktor.serialization.kotlinx.json.*
import io.ktor.server.application.*
import io.ktor.server.plugins.contentnegotiation.*
import io.ktor.server.testing.*
import io.ktor.utils.io.*
import kotlinx.serialization.json.Json
import java.nio.file.Files
import java.nio.file.Path
import kotlin.test.Test
import kotlin.test.assertEquals
import kotlin.test.assertNotNull

class ExtensionRemovalTest {

  private fun TestApplicationBuilder.coreOnly() {
    application {
      install(ContentNegotiation) {
        json(Json {
          prettyPrint = false
          isLenient = true
          ignoreUnknownKeys = true
        })
      }
      registerCoreRoutes(
        ServerCore(
          serverConfiguration = ServerConfiguration(),
          pairingState = PairingState(),
          pendingQuestions = PendingQuestions(),
        )
      )
    }
  }

  @Test
  fun `the core serves a full run with no client extensions installed`(): Unit =
    testApplication {
      coreOnly()
      val project = Files.createTempDirectory("gradum_core_only_")

      val firstFrame: String = client.preparePost("/events") {
        contentType(ContentType.Application.Json)
        setBody(scenarioBody(project))
      }.execute { response ->
        assertEquals(HttpStatusCode.OK, response.status)
        response.bodyAsChannel().readUTF8Line()
          ?: error("the stream produced no frame with extensions removed")
      }

      assertNotNull(
        Regex(""""runId":"([^"]+)"""").find(firstFrame)?.groupValues?.get(1),
        "the first frame should carry a runId: $firstFrame"
      )
    }

  @Test
  fun `client extension endpoints are absent when the extensions are not installed`(): Unit =
    testApplication {
      coreOnly()
      for (path in listOf(
        "/workspace/tree",
        "/workspace/file?path=skills/x.kt",
        "/models",
        "/modes",
        "/health",
        "/tasks?sessionId=whatever",
      )) {
        assertEquals(
          HttpStatusCode.NotFound,
          client.get(path).status,
          "$path should 404 without its extension"
        )
      }

      assertEquals(
        HttpStatusCode.NotFound,
        client.post("/workspace/file") {
          contentType(ContentType.Application.Json)
          setBody("""{"path":"skills/x.kt","content":""}""")
        }.status
      )
      assertEquals(
        HttpStatusCode.NotFound,
        client.post("/skills/build") {
          contentType(ContentType.Application.Json)
          setBody("""{"name":"x","source":""}""")
        }.status
      )
      assertEquals(
        HttpStatusCode.NotFound,
        client.post("/provider/probe") {
          contentType(ContentType.Application.Json)
          setBody("""{"kind":"openai","baseUrl":"http://localhost:1"}""")
        }.status
      )
      assertEquals(
        HttpStatusCode.NotFound,
        client.post("/skills/pair") {
          contentType(ContentType.Application.Json)
          setBody("""{"code":"ABCDE"}""")
        }.status
      )
    }

  private fun scenarioBody(project: Path): String {
    val scenarioXml = """
      <tls nam="core_only_probe">
        <tt>Looking for the file.</tt>
        <t nam="read_file" pth="gradum-does-not-exist.txt" exp="error"/>
      </tls>
    """.trimIndent()
    val escaped: String = scenarioXml
      .replace("\\", "\\\\")
      .replace("\"", "\\\"")
      .replace("\n", "\\n")
    return """{
      "message": "play it back",
      "projectRoot": "${project.toAbsolutePath()}",
      "sessionId": "core-only-session",
      "toolCallXml": "$escaped"
    }"""
  }
}
