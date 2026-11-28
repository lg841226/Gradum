package gradum.server

import gradum.agent.Agent
import gradum.skill.PendingQuestions
import gradum.task.BackgroundTaskManager
import io.ktor.http.*
import io.ktor.http.content.*
import io.ktor.server.application.*
import io.ktor.server.response.*
import io.ktor.utils.io.*
import kotlinx.coroutines.channels.Channel
import java.time.LocalDateTime
import java.util.concurrent.ConcurrentHashMap
import java.util.concurrent.CopyOnWriteArrayList
import java.util.concurrent.Executors.newFixedThreadPool

internal const val EVENTS_CHANNEL_CAPACITY: Int = 2048

internal const val FINISHED_RUN_RETENTION_MILLIS: Long = 5 * 60 * 1000L

internal class ActiveRun() {
  private val lock = Any()
  private val frames: MutableList<Pair<Long, String>> = mutableListOf()
  private var subscriber: Channel<String>? = null

  var finished: Boolean = false
    private set

  var finishedAtMillis: Long = 0L
    private set

  fun publish(seq: Long, frame: String): Boolean = synchronized(lock) {
    frames.add(seq to frame)
    subscriber?.trySend(frame)?.isSuccess ?: true
  }

  fun subscribe(since: Long, channel: Channel<String>): List<String> = synchronized(lock) {
    subscriber?.close()
    subscriber = channel
    val replayed: List<String> =
      frames.filter { (seq, _) -> seq > since }.map { (_, frame) -> frame }
    if (finished) {
      subscriber = null
      channel.close()
    }
    replayed
  }

  fun unsubscribe(channel: Channel<String>) {
    synchronized(lock) {
      if (subscriber === channel) {
        subscriber = null
      }
    }
  }

  fun markFinished() {
    synchronized(lock) {
      finished = true
      finishedAtMillis = System.currentTimeMillis()
      subscriber?.close()
      subscriber = null
    }
  }
}

internal data class SessionEntry(
  val agent: Agent,
  val sessionId: String? = null,
  val parentRunId: String? = null,
  val childRunIds: MutableSet<String> = ConcurrentHashMap.newKeySet(),
  val subAgents: MutableList<Map<String, Any>> = CopyOnWriteArrayList()
)

/**
 * The state every Agent-core route needs: live runs and sessions, the ask
 * channel, the background task manager, and the two stream helpers. Built
 * once per application module and handed to the core routes plus each client
 * extension; extensions read this object, they never own core state.
 *
 * The background task manager is a global singleton the agent itself reaches
 * through [BackgroundTaskManager.getInstance], so its initialization lives
 * here rather than in the /tasks extension.
 */
internal class ServerCore(
  val serverConfiguration: ServerConfiguration,
  val pairingState: PairingState,
  val pendingQuestions: PendingQuestions,
  val serverStartTime: LocalDateTime = LocalDateTime.now(),
  val activeSessions: ConcurrentHashMap<String, SessionEntry> = ConcurrentHashMap(),
  val activeRuns: ConcurrentHashMap<String, ActiveRun> = ConcurrentHashMap(),
  val backgroundTaskManager: BackgroundTaskManager = BackgroundTaskManager.initialize(
    workers = newFixedThreadPool(4) { runnable ->
      Thread(runnable, "gradum-bg-task").apply { isDaemon = true }
    },
    outcomes = Channel(capacity = 256),
  ),
) {
  fun purgeExpiredRuns() {
    val now: Long = System.currentTimeMillis()
    activeRuns.entries.removeIf { entry: Map.Entry<String, ActiveRun> ->
      entry.value.finished && now - entry.value.finishedAtMillis > FINISHED_RUN_RETENTION_MILLIS
    }
  }

  suspend fun respondAsSubscriber(call: ApplicationCall, run: ActiveRun, since: Long) {
    val subscriber: Channel<String> = Channel(capacity = EVENTS_CHANNEL_CAPACITY)
    val replayed: List<String> = run.subscribe(since, subscriber)
    call.respond(object : OutgoingContent.WriteChannelContent() {
      override val contentType: ContentType = ContentType.parse("application/x-ndjson")

      override suspend fun writeTo(channel: ByteWriteChannel) {
        try {
          for (frame in replayed) {
            channel.writeStringUtf8(frame)
            channel.flush()
          }
          for (frame in subscriber) {
            channel.writeStringUtf8(frame)
            channel.flush()
          }
        } finally {
          run.unsubscribe(subscriber)
        }
      }
    })
  }
}
