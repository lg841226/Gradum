package gradum.server

import gradum.server.extensions.*
import gradum.skill.PendingQuestions
import io.ktor.server.application.*

internal val clientExtensions: List<Application.(ServerCore) -> Unit> = listOf(
  Application::registerWorkspaceExtension,
  Application::registerSkillBuildExtension,
  Application::registerTaskExtension,
  Application::registerCatalogExtension,
  Application::registerPairingExtension,
)

fun Application.registerAllRoutes(
  pairingState: PairingState = PairingState(),
  serverConfiguration: ServerConfiguration = ServerConfiguration(),
  pendingQuestions: PendingQuestions = PendingQuestions()
) {
  val core = ServerCore(
    serverConfiguration = serverConfiguration,
    pairingState = pairingState,
    pendingQuestions = pendingQuestions,
  )
  registerCoreRoutes(core)
  for (install in clientExtensions) {
    install(core)
  }
}
