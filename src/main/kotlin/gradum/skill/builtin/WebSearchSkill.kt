package gradum.skill.builtin

import gradum.ErrorCode
import gradum.SkillResult
import gradum.makeFailure
import gradum.makeSuccess
import gradum.skill.*
import gradum.skill.dsl.*
import io.ktor.client.*
import io.ktor.client.plugins.*
import io.ktor.client.request.*
import io.ktor.client.statement.*
import io.ktor.http.*
import kotlinx.coroutines.runBlocking
import kotlinx.serialization.json.*
import org.slf4j.Logger
import org.slf4j.LoggerFactory

private val logger: Logger = LoggerFactory.getLogger("WebSearchSkill")
private val jsonParser: Json = Json { ignoreUnknownKeys = true }
private const val MAX_RESULTS: Int = 10
private const val DEFAULT_RESULTS: Int = 5
private const val MAX_QUERY_LENGTH: Int = 5000

class WebSearchSkill : Skill() {

  override val skillName: String = "search_web"
  override val alias: String = "Searched"
  override val description: String =
    "Search the web for information. Use this when you need up-to-date information, " +
      "documentation, or answers to questions about current events, libraries, or APIs."

  override val toolDisplay: ToolDisplay =
    ToolDisplay(label = "Fetch", paramKey = "query", kind = ToolDisplayKind.FETCH)


  override val historyKeepCount: Int = 3
  override val historyVolatileKeys: List<String> = listOf("results")

  override val settingsSpec: SettingsSpec = settings {
    settings("tavily") {
      "apiKey" set ""
    }
  }

  private val httpClient: HttpClient = HttpClient {
    install(HttpTimeout) {
      connectTimeoutMillis = 30_000L
      socketTimeoutMillis = 30_000L
      requestTimeoutMillis = 60_000L
    }
  }

  override val simpleDescription: String = "Search the web for information"

  override val schemaProperties: SchemaBuilder.() -> Unit = {
    string(
      name = "query",
      description = "Search query",
      required = true,
    )
    integer(
      name = "max_results",
      description = "Max results (1-10, default 5)",
      constraints = IntConstraints(minimum = 1, maximum = 10),
    )
    string(
      name = "search_depth",
      description = "Search depth: basic (fast) or advanced (thorough). Default basic.",
      enumValues = listOf("basic", "advanced"),
    )
  }

  override fun execute(arguments: Map<String, Any>, context: SkillContext): SkillResult {
    val query = (arguments["query"] as? String)?.trim()
    if (query.isNullOrBlank())
      return makeFailure(
        code = ErrorCode.INVALID_PARAMETER,
        message = buildXmlError(
          code = "INVALID_PARAMETER", message = "Query must not be empty.",
          fixHint = "Provide a search query, e.g. 'Kotlin coroutines best practices'."
        )
      )
    if (query.length > MAX_QUERY_LENGTH)
      return makeFailure(
        code = ErrorCode.INVALID_PARAMETER,
        message = buildXmlError(
          code = "INVALID_PARAMETER", message = "Query too long (max 5000 chars).",
          fixHint = "Shorten the query."
        )
      )

    val maxResults = when (val value = arguments["max_results"]) {
      is Number -> value.toInt().coerceIn(1, MAX_RESULTS)
      is String -> value.toIntOrNull()?.coerceIn(1, MAX_RESULTS) ?: DEFAULT_RESULTS
      else -> DEFAULT_RESULTS
    }

    val searchDepth = (arguments["search_depth"] as? String)?.trim()?.lowercase()
      ?.takeIf { it == "basic" || it == "advanced" } ?: "basic"

    val configuredKey: String = pluginConfig(context).forSpec(settingsSpec).string("tavily", "apiKey")
    val apiKey: String? = configuredKey.takeIf { it.isNotBlank() } ?: System.getenv("TAVILY_API_KEY")
    if (apiKey.isNullOrBlank())
      return makeFailure(
        code = "SEARCH_FAILED",
        message = buildXmlError(
          code = "SEARCH_FAILED",
          message = "Web search API key not configured.",
          fixHint = "Configure the web search API key and try again."
        )
      )

    return try {
      val requestBody = buildJsonObject {
        put("query", query)
        put("max_results", maxResults)
        put("search_depth", searchDepth)
        put("include_answer", false)
        put("include_raw_content", false)
        put("include_favicon", true)
      }

      logger.info("Searching: query='{}' depth={} max={}", query, searchDepth, maxResults)

      val response = runBlocking {
        httpClient.post("https://api.tavily.com/search") {
          contentType(ContentType.Application.Json)
          setBody(requestBody.toString())
          header("Authorization", "Bearer $apiKey")
        }
      }

      if (!response.status.isSuccess()) {
        val errorBody: String = runBlocking { response.bodyAsText() }.take(300)
        val statusValue: Int = response.status.value
        val (reason, fixHint) = when {
          statusValue == 401 || statusValue == 403 ->
            "Tavily rejected the API key (HTTP $statusValue): $errorBody" to
              "The web search API key is missing, invalid, or out of quota. Ask the user to update plugins.tavily.apiKey in settings.json."

          statusValue == 429 ->
            "Tavily rate limit exceeded (HTTP 429)." to "Wait a moment and try again."

          statusValue >= 500 ->
            "Tavily server error (HTTP $statusValue)." to "The service is temporarily down. Try again later, or answer from your own knowledge and note it may be outdated."

          else ->
            "Tavily request failed (HTTP $statusValue): $errorBody" to "Check the query and try again."
        }
        logger.error("Web search failed: status={} body={}", statusValue, errorBody)
        return makeFailure(
          code = "SEARCH_FAILED",
          message = buildXmlError(
            code = "SEARCH_FAILED",
            message = reason,
            fixHint = fixHint
          )
        )
      }

      val bodyText = runBlocking { response.bodyAsText() }
      logger.debug("Tavily response status={} bodyLength={}", response.status, bodyText.length)

      val responseJson = try {
        jsonParser.parseToJsonElement(string = bodyText).jsonObject
      } catch (parseException: Exception) {
        logger.error("Failed to parse Tavily response: {}", parseException.message)
        return makeFailure(
          code = "SEARCH_FAILED",
          message = buildXmlError(
            code = "SEARCH_FAILED", message = "Invalid response from Tavily API.",
            fixHint = "The API returned unexpected data. Try again."
          )
        )
      }

      val results = responseJson["results"]?.jsonArray?.take(n = maxResults)?.mapNotNull { element ->
        val jsonObject = element.jsonObject
        val webUrl = jsonObject["url"]?.jsonPrimitive?.contentOrNull.orEmpty()
        val faviconUrl: String = jsonObject["favicon"]?.jsonPrimitive?.contentOrNull.orEmpty()
        val webTitle = jsonObject["title"]?.jsonPrimitive?.contentOrNull?.takeIf { it.isNotBlank() } ?: return@mapNotNull null
        val content = jsonObject["content"]?.jsonPrimitive?.contentOrNull?.takeIf { it.isNotBlank() } ?: return@mapNotNull null
        linkedMapOf(
          "url" to webUrl,
          "title" to webTitle,
          "snippet" to content,
          "faviconUrl" to faviconUrl
        )
      } ?: emptyList()

      logger.info("Got {} results for query='{}'", results.size, query)

      makeSuccess {
        string("query", query)
        integer("max_results", maxResults)
        string("search_depth", searchDepth)
        objectList("results", results)
      }
    } catch (networkException: Exception) {
      logger.error("Web search failed for query='{}': {}", query, networkException.message)
      makeFailure(
        code = "SEARCH_FAILED",
        message = buildXmlError(
          code = "SEARCH_FAILED",
          message = "Web search failed: ${networkException.message}",
          fixHint = "Check your API key and network connection."
        )
      )
    }
  }
}
