package gradum.workspace

import java.nio.file.Files
import kotlin.test.*

class WorkspaceVirtualFilesTest {

  private val template: String = "/* starter */"

  private fun workspace(uiDir: java.io.File): Workspace = Workspace(
    roots = listOf(WorkspaceRoot(UI_ROOT, uiDir)),
    virtualFiles = mapOf("$UI_ROOT/theme.css" to template),
  )

  private fun childNames(tree: List<Map<String, Any?>>, rootName: String): List<String> {
    val root: Map<String, Any?> = tree.first { node -> node["name"] == rootName }
    @Suppress("UNCHECKED_CAST")
    return (root["children"] as List<Map<String, Any?>>).map { node -> node["name"] as String }
  }

  @Test
  fun `virtual file appears in the tree and reads back its template`() {
    val uiDir: java.io.File = Files.createTempDirectory("gradum_ui_virtual_").toFile()
    val ws: Workspace = workspace(uiDir)

    assertEquals(listOf("theme.css"), childNames(ws.tree(), UI_ROOT))
    assertEquals(template, ws.read("ui/theme.css"))
  }

  @Test
  fun `a saved file shadows the virtual entry without duplicating it`() {
    val uiDir: java.io.File = Files.createTempDirectory("gradum_ui_shadow_").toFile()
    val ws: Workspace = workspace(uiDir)

    ws.write("ui/theme.css", ".canvas { --accent: #f00; }")

    assertEquals(".canvas { --accent: #f00; }", ws.read("ui/theme.css"))
    assertEquals(listOf("theme.css"), childNames(ws.tree(), UI_ROOT))
  }

  @Test
  fun `deleting the saved file brings the virtual starter back`() {
    val uiDir: java.io.File = Files.createTempDirectory("gradum_ui_delete_").toFile()
    val ws: Workspace = workspace(uiDir)

    ws.write("ui/theme.css", "custom")
    Files.delete(uiDir.toPath().resolve("theme.css"))

    assertEquals(template, ws.read("ui/theme.css"))
    assertEquals(listOf("theme.css"), childNames(ws.tree(), UI_ROOT))
  }

  @Test
  fun `saving the untouched template does not materialize it`() {
    val uiDir: java.io.File = Files.createTempDirectory("gradum_ui_noop_").toFile()
    val ws: Workspace = workspace(uiDir)

    ws.write("ui/theme.css", template)
    assertFalse(Files.exists(uiDir.toPath().resolve("theme.css")))

    ws.write("ui/theme.css", "$template\n")
    assertTrue(Files.exists(uiDir.toPath().resolve("theme.css")))
  }

  @Test
  fun `unknown paths still read as missing`() {
    val uiDir: java.io.File = Files.createTempDirectory("gradum_ui_missing_").toFile()
    val ws: Workspace = workspace(uiDir)

    assertNull(ws.read("ui/nope.css"))
    assertNull(ws.read("ui/sub/theme.css"))
  }
}
