package gradum.workspace

val UI_THEME_TEMPLATE: String = """
  /* Gradum theme
   * Change any value and save: the workspace restyles live, no reload.
   * These are the built-in defaults, so the file looks like the stock theme
   * until you edit a line. Delete the file to return to built-in values.
   *
   * What each token paints:
   *   --accent              buttons, links, selection, search matches, glow
   *   --bg-canvas/popup/raised   surfaces, darkest to raised
   *   --text/-dim/-mute     text, full to muted
   *   --border/-strong      lines between panels
   *   --glow                the background glow behind the panels
   *   --ok / --error / --warning   semantic status colors
   *   --syn-*               syntax highlighting in the editor
   *
   * The dark block is also the fallback when no theme attribute is set. The
   * light block repeats the same tokens with light-mode values; syntax
   * colors are shared, so they appear only in the dark block.
   */
  .canvas {
    --accent: #3574f0;

    --bg-canvas: #212327;
    --bg-raised: #393b40;
    --bg-popup: #2b2d31;

    --text: #dfe1e5;
    --text-dim: #a9b0b8;
    --text-mute: #6f737a;

    --border: #393b40;
    --border-strong: #4e5157;
    --glow: color-mix(in srgb, var(--accent) 34%, transparent);

    --ok: #62b543;
    --error: #db5c5c;
    --warning: #e7bc4b;

    --syn-keyword: #cf8e6d;
    --syn-string: #6aab73;
    --syn-number: #2aacb8;
    --syn-function: #56a8f5;
    --syn-type: #b3ae60;
    --syn-comment: #7a7e85;
  }

  .canvas[data-theme="light"] {
    --accent: #3574f0;
    --bg-canvas: #f2f3f5;
    --bg-raised: #e4e6ea;
    --bg-popup: #ffffff;

    --text: #1f2329;
    --text-dim: #545b64;
    --text-mute: #8a919b;

    --border: #e0e2e6;
    --border-strong: #c6c9ce;
    --glow: color-mix(in srgb, var(--accent) 18%, transparent);

    --ok: #2e7d32;
    --error: #c0392b;
    --warning: #b07d0a;
  }
""".trimIndent() + "\n"
