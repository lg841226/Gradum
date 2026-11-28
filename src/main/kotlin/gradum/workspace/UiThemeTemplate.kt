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
   *
   * Editor color scheme: the --editor-* tokens paint only the code surface
   * (background, text, selection, caret, gutter, indent guides, matches) and
   * the --syn-* tokens its highlighting. They derive from the interface
   * tokens by default, so the editor follows the main theme until you change
   * one here — edit the editor block to restyle the code alone.
   *
   * Whole schemes: Settings ships built-in light, dark, GitHub and Linear.
   * Add a block like
   *   .canvas[data-editor-theme="custom"] { --editor-bg: #2e3440; ... }
   * and "custom" appears in Settings under Editor color scheme. Writing a block
   * with a built-in name overrides that scheme, since this file loads last.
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

  /* Editor surface: derived defaults — the code area follows the interface
     palette until a value below is replaced with a literal. */
  .canvas {
    --editor-bg: var(--bg-island);
    --editor-text: var(--code-text);
    --editor-selection: var(--accent-selection);
    --editor-active-line: color-mix(in srgb, var(--bg-raised) 35%, transparent);
    --editor-caret: var(--text);
    --editor-caret-shadow: var(--accent);
    --editor-gutter: var(--text-mute);
    --editor-gutter-active: var(--text-dim);
    --editor-indent-guide: var(--indent-guide);
    --editor-match-bg: var(--match-bg);
    --editor-match-border: var(--match-border);
    --editor-glyph-box: var(--glyph-box);
    --editor-error: var(--error);
    --editor-warning: var(--warning);
  }

  /* Built-in editor schemes: picked by Settings, painted no matter what the
     interface theme is. */
  .canvas[data-editor-theme="dark"] {
    --editor-bg: #212327;
    --editor-text: #c0c4cb;
    --editor-selection: color-mix(in srgb, var(--accent) 22%, #212327);
    --editor-active-line: color-mix(in srgb, #393b40 35%, transparent);
    --editor-caret: #dfe1e5;
    --editor-caret-shadow: #3574f0;
    --editor-gutter: #6f737a;
    --editor-gutter-active: #a9b0b8;
    --editor-indent-guide: color-mix(in srgb, #dfe1e5 16%, transparent);
    --editor-match-bg: color-mix(in srgb, #3574f0 30%, transparent);
    --editor-match-border: color-mix(in srgb, #3574f0 65%, transparent);
    --editor-glyph-box: #e7bc4b;
    --editor-error: #db5c5c;
    --editor-warning: #e7bc4b;

    --syn-keyword: #cf8e6d;
    --syn-string: #6aab73;
    --syn-number: #2aacb8;
    --syn-function: #56a8f5;
    --syn-type: #b3ae60;
    --syn-comment: #7a7e85;
  }

  .canvas[data-editor-theme="light"] {
    --editor-bg: #ffffff;
    --editor-text: #1f2329;
    --editor-selection: color-mix(in srgb, var(--accent) 16%, white);
    --editor-active-line: color-mix(in srgb, #e4e6ea 55%, transparent);
    --editor-caret: #1f2329;
    --editor-caret-shadow: #3574f0;
    --editor-gutter: #8a919b;
    --editor-gutter-active: #545b64;
    --editor-indent-guide: color-mix(in srgb, #1f2329 18%, transparent);
    --editor-match-bg: color-mix(in srgb, #3574f0 30%, transparent);
    --editor-match-border: color-mix(in srgb, #3574f0 65%, transparent);
    --editor-glyph-box: #b07d0a;
    --editor-error: #c0392b;
    --editor-warning: #b07d0a;

    --syn-keyword: #0033b3;
    --syn-string: #067d17;
    --syn-number: #1750eb;
    --syn-function: #00627a;
    --syn-type: #808000;
    --syn-comment: #8c8c8c;
  }
""".trimIndent() + "\n"
