---
name: sky-pen
description: Draw on the user's screen with a click-through always-on-top overlay, labels, lines, arrows, diagrams, 
  physics/math figures. Use when asked to annotate, illustrate, sketch or visualize something directly on screen. Coordinates must be computed with Python, never eyeballed.
---

# sky-pen : screen annotation for agents

A click-through, always-on-top overlay you can draw on with a tiny CLI. Use it
to put diagrams, labels and arrows directly on the user's screen. The overlay
ignores all mouse events and floats above every window, so anything you draw
is immediately visible without stealing focus.

## Setup

```sh
cd tools/sky-pen
DEVELOPER_DIR=/Applications/Xcode-beta.app/Contents/Developer \
  swiftc -O main.swift -o sky-pen
./sky-pen info        # starts the daemon on first call; prints "SCREEN <w> <h>"
```

The daemon auto-starts on the first drawing command and persists until
`quit`. Every command is fire-and-forget: it appends one JSON line to
`/tmp/sky-pen.cmd`, which the daemon drains every 150 ms.

## Coordinates

- **Screen points, top-left origin**: `(0,0)` is the top-left of the main
  display, x grows right, y grows down. This is NOT AppKit's bottom-left
  Cocoa space : do not convert.
- Always run `./sky-pen info` first and lay out inside that W×H. Leave ~40 px
  margins; marks near the edges get clamped inward.
- Only the main screen is covered.

## Commands

```
sky-pen label <x> <y> "text" [size] [#RRGGBB]
sky-pen line  <x1> <y1> <x2> <y2> [width] [#RRGGBB] [dash]
sky-pen arrow <x1> <y1> <x2> <y2> [width] [#RRGGBB] [dash]
sky-pen clear | hide | show | toggle | quit | info
```

Defaults: label size `26`, line width `4`, color `#E03131` (red).
Limits: size 8–64, text ≤200 chars, width 1–12, 200 elements total (oldest
evicted first). `label` places the text box's top-left at `(x,y)`.

`arrow` draws an open arrowhead: two barbs swept ~149° back from the shaft at
the tip, length `max(10, width*3.5)`. `dash` renders `[7,6]` pattern : use it
for hidden edges in 3D drawings.

There is no circle/rect primitive. Compose them from lines and labels : see
recipes below.

## How to place things: compute, don't eyeball

**Never guess coordinates in your head.** Hand-picked numbers produce tilted
"right angles", off-by-30° arrows and drifting text. Instead, write a short
Python script that computes every point from the geometry, then emits the
commands. This is the single most important rule of this skill: the drawing
is only as correct as its arithmetic, and arithmetic is what Python is for.

Template:

```python
import math, subprocess

PEN = "./sky-pen"   # or absolute path

def run(*args):
    subprocess.run([PEN, *map(str, args)], check=True)

def label(x, y, text, size=26, color="#E03131"):
    run("label", round(x), round(y), text, size, color)

def line(x1, y1, x2, y2, width=4, color="#E03131", dash=None):
    run("line", round(x1), round(y1), round(x2), round(y2), width, color,
        *(["dash"] if dash else []))

def arrow(x1, y1, x2, y2, width=4, color="#E03131"):
    run("arrow", round(x1), round(y1), round(x2), round(y2), width, color)
```

Start the script from `sky-pen info` output: parse `SCREEN W H` and derive
every anchor (centers, radii, baselines) from W and H. Run `sky-pen clear`
before re-drawing.

## Verified recipes

**Circle** (48-segment parametric; y grows down so plain cos/sin is fine):

```python
def circle(cx, cy, r, n=48, width=3, color="#1971C2", dash=None):
    pts = [(cx + r*math.cos(2*math.pi*i/n),
            cy + r*math.sin(2*math.pi*i/n)) for i in range(n+1)]
    for (x1, y1), (x2, y2) in zip(pts, pts[1:]):
        line(x1, y1, x2, y2, width, color, dash)
```

**Tangent velocity on a clockwise orbit** (top-left origin): point at angle t
has velocity direction `(sin t, -cos t)`. Verify handedness with the physics
before drawing : e.g. a positive charge in a field pointing INTO the screen
circles clockwise.

**Perpendicular offset for a label beside a line**: direction `(dx,dy)` ->
normal `(-dy,dx)`, normalized and scaled. Never nudge labels by eye.

**Symbols as labels**: `●` `+` `−` `×` `√` `θ` render as text, so dots,
charges, axis ticks and cross marks are just `label(x, y, "●", 20)`. Center
them by subtracting roughly half the glyph size from both x and y.

**Monospace alignment**: the bundled font (LXGW WenKai Mono) is monospace :
poems, tables and code blocks line up if every row shares one x and rows are
spaced `size * 1.4` apart.

**3D box**: project corners with a fixed offset, e.g. depth vector `(40,-24)`;
draw hidden edges with `dash`.

## Workflow

1. `sky-pen info` -> get W, H.
2. Sketch the geometry in Python: anchors, then derived points from formulas.
3. `sky-pen clear`, run the script, screenshot or ask the user to confirm.
4. Iterate on the script (never on-screen by hand), rerun.

## Limitations

- Main display only; covers fullscreen apps of other Spaces only via
  `canJoinAllSpaces` (fullscreen Spaces may still hide it).
- No hotkeys, no undo : `clear` is the only erase.
- Text auto-shrinks once if a label is wider than the screen.
- Font ships in `fonts/` next to the binary (gitignored); if missing, labels
  fall back to the system bold font.
