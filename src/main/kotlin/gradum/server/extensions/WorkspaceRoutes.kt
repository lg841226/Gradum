package gradum.server.extensions

import gradum.server.ServerCore
import gradum.skill.external.DeployResult
import gradum.skill.resolveProjectPath
import gradum.utils.JsonUtil
import gradum.workspace.WorkspaceHost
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
import java.io.File
import java.nio.file.Files
import java.nio.file.Path
import java.nio.file.Paths

private val logger: Logger = LoggerFactory.getLogger("GradumWorkspaceRoutes")

@Serializable
internal data class WorkspaceFileRequest(val path: String, val content: String)

internal fun Application.registerWorkspaceExtension(core: ServerCore) {
  routing {
    get("/workspace/tree") {
      val projectRoot: String? = call.request.queryParameters["root"]
      if (!projectRoot.isNullOrBlank()) {
        respondProjectDirectory(call = call, projectRoot = projectRoot)
        return@get
      }
      val workspace = WorkspaceHost.workspace
      if (workspace == null) {
        call.respondText(
          text = JsonUtil.encodeMap(mapOf("error" to "Workspace is not initialized")),
          status = HttpStatusCode.ServiceUnavailable,
          contentType = ContentType.Application.Json,
        )
        return@get
      }
      call.respondText(
        text = JsonUtil.encodeMap(mapOf("roots" to workspace.tree())),
        contentType = ContentType.Application.Json,
      )
    }

    get("/workspace/file") {
      val workspace = WorkspaceHost.workspace
      if (workspace == null) {
        call.respondText(
          text = JsonUtil.encodeMap(mapOf("error" to "Workspace is not initialized")),
          status = HttpStatusCode.ServiceUnavailable,
          contentType = ContentType.Application.Json,
        )
        return@get
      }
      val requestedPath: String? = call.request.queryParameters["path"]
      if (requestedPath.isNullOrBlank()) {
        call.respondText(
          text = JsonUtil.encodeMap(mapOf("error" to "The path query parameter is required")),
          status = HttpStatusCode.BadRequest,
          contentType = ContentType.Application.Json,
        )
        return@get
      }
      val content: String? = try {
        workspace.read(requestedPath)
      } catch (invalidPath: IllegalArgumentException) {
        call.respondText(
          text = JsonUtil.encodeMap(mapOf("error" to (invalidPath.message ?: "Invalid workspace path"))),
          status = HttpStatusCode.BadRequest,
          contentType = ContentType.Application.Json,
        )
        return@get
      } catch (readFailure: Exception) {
        logger.error("Workspace read failed for {}", requestedPath, readFailure)
        call.respondText(
          text = JsonUtil.encodeMap(mapOf("error" to "Read failed: ${readFailure.message}")),
          status = HttpStatusCode.InternalServerError,
          contentType = ContentType.Application.Json,
        )
        return@get
      }
      if (content == null) {
        call.respondText(
          text = JsonUtil.encodeMap(mapOf("error" to "Unknown workspace file: $requestedPath")),
          status = HttpStatusCode.NotFound,
          contentType = ContentType.Application.Json,
        )
        return@get
      }
      call.respondText(
        text = JsonUtil.encodeMap(mapOf("path" to requestedPath, "content" to content)),
        contentType = ContentType.Application.Json,
      )
    }

    post("/workspace/file") {
      val workspace = WorkspaceHost.workspace
      if (workspace == null) {
        call.respondText(
          text = JsonUtil.encodeMap(mapOf("error" to "Workspace is not initialized")),
          status = HttpStatusCode.ServiceUnavailable,
          contentType = ContentType.Application.Json,
        )
        return@post
      }
      val request: WorkspaceFileRequest = try {
        call.receive<WorkspaceFileRequest>()
      } catch (malformedBody: Exception) {
        if (malformedBody is CancellationException) {
          currentCoroutineContext().ensureActive()
        }
        call.respondText(
          text = JsonUtil.encodeMap(mapOf("error" to "Invalid file request body: ${malformedBody.message}")),
          status = HttpStatusCode.BadRequest,
          contentType = ContentType.Application.Json,
        )
        return@post
      }
      try {
        workspace.write(request.path, request.content)
      } catch (invalidPath: IllegalArgumentException) {
        call.respondText(
          text = JsonUtil.encodeMap(mapOf("error" to (invalidPath.message ?: "Invalid workspace path"))),
          status = HttpStatusCode.BadRequest,
          contentType = ContentType.Application.Json,
        )
        return@post
      } catch (writeFailure: Exception) {
        logger.error("Workspace write failed for {}", request.path, writeFailure)
        call.respondText(
          text = JsonUtil.encodeMap(mapOf("error" to "Write failed: ${writeFailure.message}")),
          status = HttpStatusCode.InternalServerError,
          contentType = ContentType.Application.Json,
        )
        return@post
      }
      call.respondText(
        text = JsonUtil.encodeMap(mapOf("path" to request.path, "written" to true)),
        contentType = ContentType.Application.Json,
      )
    }

    post("/workspace/deploy") {
      val workspace = WorkspaceHost.workspace
      if (workspace == null) {
        call.respondText(
          text = JsonUtil.encodeMap(mapOf("error" to "Workspace is not initialized")),
          status = HttpStatusCode.ServiceUnavailable,
          contentType = ContentType.Application.Json,
        )
        return@post
      }
      val request: WorkspaceFileRequest =
        try {
          call.receive<WorkspaceFileRequest>()
        } catch (malformedBody: Exception) {
          if (malformedBody is CancellationException) {
            currentCoroutineContext().ensureActive()
          }
          call.respondText(
            text = JsonUtil.encodeMap(mapOf("error" to "Invalid deploy request body: ${malformedBody.message}")),
            status = HttpStatusCode.BadRequest,
            contentType = ContentType.Application.Json,
          )
          return@post
        }
      val deployResult: DeployResult = try {
        workspace.deploy(request.path, request.content)
      } catch (invalidPath: IllegalArgumentException) {
        call.respondText(
          text = JsonUtil.encodeMap(mapOf("error" to (invalidPath.message ?: "Invalid workspace path"))),
          status = HttpStatusCode.BadRequest,
          contentType = ContentType.Application.Json,
        )
        return@post
      } catch (unavailable: IllegalStateException) {
        call.respondText(
          text = JsonUtil.encodeMap(mapOf("error" to (unavailable.message ?: "Skills are not initialized"))),
          status = HttpStatusCode.ServiceUnavailable,
          contentType = ContentType.Application.Json,
        )
        return@post
      } catch (deployFailure: Exception) {
        logger.error("Workspace deploy failed for {}", request.path, deployFailure)
        call.respondText(
          text = JsonUtil.encodeMap(mapOf("error" to "Deploy failed: ${deployFailure.message}")),
          status = HttpStatusCode.InternalServerError,
          contentType = ContentType.Application.Json,
        )
        return@post
      }
      call.respondSkillCompileResult(deployResult)
    }
  }
}

private suspend fun respondProjectDirectory(call: ApplicationCall, projectRoot: String) {
  val rootPath: Path = try {
    Paths.get(projectRoot).toAbsolutePath().normalize()
  } catch (invalidRoot: Exception) {
    call.respondText(
      text = JsonUtil.encodeMap(mapOf("error" to "Invalid project root: ${invalidRoot.message}")),
      status = HttpStatusCode.BadRequest,
      contentType = ContentType.Application.Json,
    )
    return
  }
  if (!rootPath.toFile().isDirectory) {
    call.respondText(
      text = JsonUtil.encodeMap(mapOf("error" to "Project root is not a directory: $rootPath")),
      status = HttpStatusCode.BadRequest,
      contentType = ContentType.Application.Json,
    )
    return
  }

  val requestedPath: String = call.request.queryParameters["path"]?.takeIf { it.isNotBlank() } ?: "."
  val resolvedPath = resolveProjectPath(requestedPath, rootPath.toString())
  val rejectionReason: String? = resolvedPath.rejectionReason
  if (rejectionReason != null) {
    call.respondText(
      text = JsonUtil.encodeMap(
        mapOf(
          "error" to "Path is outside the project root: $rejectionReason",
          "code" to "PERMISSION_DENIED",
        )
      ),
      status = HttpStatusCode.Forbidden,
      contentType = ContentType.Application.Json,
    )
    return
  }

  val directory: File = resolvedPath.resolved.toFile()
  if (!directory.isDirectory) {
    call.respondText(
      text = JsonUtil.encodeMap(mapOf("error" to "Not a directory: $requestedPath")),
      status = HttpStatusCode.BadRequest,
      contentType = ContentType.Application.Json,
    )
    return
  }

  call.respondText(
    text = JsonUtil.encodeMap(
      mapOf("entries" to projectDirectoryEntries(root = rootPath, directory = directory.toPath()))
    ),
    contentType = ContentType.Application.Json,
  )
}

private fun projectDirectoryEntries(root: Path, directory: Path): List<Map<String, Any?>> {
  val children: Array<File> = directory.toFile().listFiles() ?: return emptyList()
  val withinRoot: Boolean = directory.startsWith(root)
  return children.asSequence()
    .filter { child -> !child.name.startsWith(".") }
    .filter { child -> !Files.isSymbolicLink(child.toPath()) }
    .sortedWith(compareBy({ child -> !child.isDirectory }, { child -> child.name.lowercase() }))
    .mapNotNull { child ->
      val path: String = if (withinRoot) {
        root.relativize(child.toPath()).toString().replace(File.separatorChar, '/')
      } else {
        child.absolutePath.replace(File.separatorChar, '/')
      }
      when {
        child.isDirectory -> mapOf("name" to child.name, "path" to path, "directory" to true)
        child.isFile -> mapOf("name" to child.name, "path" to path, "directory" to false)
        else -> null
      }
    }
    .toList()
}
