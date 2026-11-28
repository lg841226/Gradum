package gradum.workspace

import gradum.skill.external.DeployResult
import gradum.skill.external.ExternalSkillHost
import java.io.File
import java.nio.file.Files
import java.nio.file.LinkOption
import java.nio.file.Path

const val SKILLS_ROOT: String = "skills"
const val UI_ROOT: String = "ui"

data class WorkspaceRoot(val name: String, val directory: File)

class Workspace(
  roots: List<WorkspaceRoot>,
  virtualFiles: Map<String, String> = emptyMap()
) {
  private val roots: List<WorkspaceRoot> = roots.toList()
  private val rootDirectories: Map<String, File>
  private val virtualFiles: Map<String, String> = virtualFiles.toMap()

  init {
    require(this.roots.map { root -> root.name }.distinct().size == this.roots.size) {
      "Duplicate workspace root names"
    }
    rootDirectories = this.roots.associate { root ->
      require(ROOT_NAME_PATTERN.matches(root.name)) { "Invalid workspace root name: '${root.name}'" }
      root.name to root.directory
    }
  }

  fun registeredRoots(): List<WorkspaceRoot> = roots

  fun tree(): List<Map<String, Any?>> = roots.map { root ->
    val children: List<Map<String, Any?>> = listChildren(root.directory, root.name)
    val onDisk: Set<String> = children.map { node -> node["name"] as String }.toSet()
    val virtual: List<Map<String, Any?>> = virtualFiles.keys
      .asSequence()
      .filter { path -> path.startsWith("${root.name}/") }
      .map { path -> path.removePrefix("${root.name}/") }
      .filter { relative -> !relative.contains('/') && relative !in onDisk }
      .map { relative ->
        mapOf(
          "name" to relative,
          "path" to "${root.name}/$relative",
          "directory" to false,
        )
      }
      .toList()
    mapOf(
      "name" to root.name,
      "path" to root.name,
      "directory" to true,
      "children" to (children + virtual).sortedWith(CHILD_ORDER),
    )
  }

  fun read(path: String): String? {
    val candidate: Path = resolve(path)
    return if (Files.isRegularFile(candidate, LinkOption.NOFOLLOW_LINKS)) {
      Files.readString(candidate, Charsets.UTF_8)
    } else {
      virtualFiles[path]
    }
  }

  fun write(path: String, text: String) {
    val candidate: Path = resolve(path)
    require(!Files.isDirectory(candidate, LinkOption.NOFOLLOW_LINKS)) {
      "Workspace path is a directory: '$path'"
    }

    if (!Files.isRegularFile(candidate, LinkOption.NOFOLLOW_LINKS) && virtualFiles[path] == text) {
      return
    }

    val parent: Path? = candidate.parent
    require(parent != null && Files.isDirectory(parent)) {
      "Parent directory does not exist for '$path'"
    }
    Files.writeString(candidate, text, Charsets.UTF_8)
  }

  fun deploy(path: String, text: String): DeployResult {
    val rootName: String = path.substringBefore('/')
    require(rootName == SKILLS_ROOT) { "Only the skills root supports deploy: '$path'" }
    resolve(path)
    val scanner = ExternalSkillHost.scanner
      ?: throw IllegalStateException("External skills directory is not initialized")
    return scanner.deploy(path.substringAfter('/'), text)
  }

  private fun listChildren(directory: File, pathPrefix: String): List<Map<String, Any?>> {
    val children: Array<File> = directory.listFiles() ?: return emptyList()
    return children.asSequence()
      .filter { child -> !child.name.startsWith(".") }
      .filter { child -> !Files.isSymbolicLink(child.toPath()) }
      .mapNotNull { child ->
        val childPath = "$pathPrefix/${child.name}"
        when {
          Files.isDirectory(child.toPath(), LinkOption.NOFOLLOW_LINKS) -> mapOf(
            "name" to child.name,
            "path" to childPath,
            "directory" to true,
            "children" to listChildren(child, childPath),
          )

          child.isFile -> mapOf(
            "name" to child.name,
            "path" to childPath,
            "directory" to false,
          )

          else -> null
        }
      }
      .sortedWith(CHILD_ORDER)
      .toList()
  }

  private fun resolve(path: String): Path {
    val segments: List<String> = path.split('/')
    require(segments.size >= 2) { "Workspace path must be 'root/relative/path': '$path'" }
    require(
      segments.all { segment ->
        segment.isNotBlank() &&
          segment != "." &&
          segment != ".." &&
          segment.indexOf('\\') < 0 &&
          segment.indexOf('\u0000') < 0
      }
    ) { "Invalid workspace path: '$path'" }

    val rootName: String = segments.first()
    val directory: File = rootDirectories[rootName]
      ?: throw IllegalArgumentException("Unknown workspace root: '$rootName'")
    val rootReal: Path = directory.toPath().toRealPath()
    val candidate: Path = rootReal.resolve(segments.drop(1).joinToString(File.separator)).normalize()
    require(candidate.startsWith(rootReal)) { "Workspace path escapes root: '$path'" }

    var ancestor: Path? = candidate
    while (ancestor != null && !Files.exists(ancestor, LinkOption.NOFOLLOW_LINKS)) {
      ancestor = ancestor.parent
    }
    val realAncestor: Path = ancestor?.toRealPath() ?: rootReal
    require(realAncestor.startsWith(rootReal)) { "Workspace path escapes root through a link: '$path'" }
    return candidate
  }
}

private val ROOT_NAME_PATTERN: Regex = Regex("[A-Za-z0-9_-]+")

private val CHILD_ORDER: Comparator<Map<String, Any?>> =
  compareByDescending<Map<String, Any?>> { node -> node["directory"] == true }
    .thenBy { node -> node["name"] as String }

object WorkspaceHost {
  @Volatile
  var workspace: Workspace? = null
}
