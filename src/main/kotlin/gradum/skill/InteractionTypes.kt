package gradum.skill

enum class Lang(val wire: String) {
  EN("en");

  companion object {
    fun fromWire(value: String?): Lang =
      entries.firstOrNull { it.wire.equals(value, ignoreCase = true) } ?: EN
  }
}

sealed interface L10nText {

  val wireKind: String

  fun toWire(): Map<String, Any>

  data class Key(
    val bundleKey: String,
    val args: List<String> = emptyList()
  ) : L10nText {
    override val wireKind: String get() = "key"
    override fun toWire(): Map<String, Any> = mapOf(
      "args" to args,
      "kind" to wireKind,
      "key" to bundleKey
    )
  }

  data class Raw(
    val text: String,
    val sourceLang: Lang = Lang.EN
  ) : L10nText {
    override val wireKind: String get() = "raw"
    override fun toWire(): Map<String, Any> = mapOf(
      "text" to text,
      "kind" to wireKind,
      "sourceLang" to sourceLang.wire
    )
  }
}

object L10n {
  fun key(bundleKey: String, vararg args: String): L10nText =
    L10nText.Key(bundleKey, args.toList())

  fun raw(text: String, source: Lang = Lang.EN): L10nText =
    L10nText.Raw(text, source)
}

object Choice {

  enum class Meaning(val wire: String) {
    ALLOW_ONCE("allow_once"),
    ALLOW_ALWAYS("allow_always"),
    REJECT("reject");
  }
}

sealed interface AskResult {

  data class Case(
    val id: String,
    val meaning: Choice.Meaning = Choice.Meaning.REJECT
  ) : AskResult

  data class Text(val value: String) : AskResult

  data object Cancelled : AskResult
}
