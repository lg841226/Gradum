package gradum.idea.chat.model

import kotlinx.serialization.Serializable

@Serializable
data class ModelInfo(
  val name: String,
  val serverName: String = "",
  val provider: String = "",
  val server: String = "",
  val contextLimit: Int = 0,
  val contextWindow: Int = 0,
  val reasoning: Boolean = false,
  /**
   * True when the model accepts a graded thinking depth. Only meaningful
   * while [reasoning] is true: a thinking model with this `false` thinks on
   * a binary switch, so the Low/Medium/High selector is shown but grayed.
   */
  val reasoningLevels: Boolean = false,
  val toolCall: Boolean = false,
  val openWeights: Boolean = false,
  val attachment: Boolean = false,
  /**
   * Upstream host reported by the server from Ollama `/api/tags`
   * (`remote_host`); non-null means the model runs in Ollama Cloud.
   */
  val remoteHost: String? = null,
  /** Official parameter count from the server (`details.parameter_size`), e.g. 8.0 for `8.0B`. */
  val parameterSizeB: Double? = null,
  /**
   * `true` while the model is reachable. The server's `ModelDiscovery`
   * flips it to `false` on a failed health check; the plugin filters out
   * `available = false` entries in `GradumChatSession.applyModelList`.
   *
   * Defaults to `true` so a `ModelInfo` built from a partial/older payload
   * behaves as usable until the next `/models` poll proves otherwise.
   */
  val available: Boolean = true
) {
  companion object {
    /** Fallback window size for models that do not report a context limit. */
    const val DEFAULT_CONTEXT_LIMIT: Int = 200_000
  }

  /**
   * True when this entry identifies the same model as [other]: same
   * display name on the same server. Used everywhere the code needs a
   * stable key (pinning, selection preservation, toggle-off) without
   * repeating the dual-field comparison.
   */
  fun sameAs(other: ModelInfo): Boolean =
    name == other.name && serverName == other.serverName
}
