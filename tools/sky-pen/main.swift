// sky-pen — minimal screen annotator for agents.
//
// A click-through, always-on-top overlay driven through a tiny CLI. All
// coordinates are screen POINTS (not retina pixels), origin at the TOP-LEFT
// of the main display, x grows right, y grows down. `sky-pen info` prints
// the canvas size the model should reason about.
//
// Command syntax
//   sky-pen serve                                   run overlay daemon (auto-started by CLI)
//   sky-pen info                                    -> "SCREEN <width> <height>"
//   sky-pen text  <x> <y> "msg" [size] [#RRGGBB]    text pill; (x,y) = top-left
//   sky-pen label <x> <y> "msg" [size] [#RRGGBB]    bare colored text, no pill
//   sky-pen arrow <x1> <y1> <x2> <y2> [#RRGGBB]     stroke with arrow head at end
//   sky-pen line  <x1> <y1> <x2> <y2> [#RRGGBB]     plain stroke
//   sky-pen rect  <x> <y> <w> <h> [#RRGGBB]         rounded outline box
//   sky-pen badge <x> <y> "N" [size] [#RRGGBB]      numbered circle; (x,y) = CENTER
//   sky-pen hl    <x> <y> <w> <h> [#RRGGBB]         translucent highlight block
//   sky-pen clear                                   remove every mark
//   sky-pen hide | show | toggle                    stash/restore the overlay
//   sky-pen quit                                    remove marks and stop daemon
//
// Defaults: size 26, color #E03131. Colors must be 6-digit #RRGGBB.
// Wire protocol: the CLI appends one JSON object per line to /tmp/sky-pen.cmd;
// the daemon reads-and-truncates atomically ~7 times/s. Ops: text, label,
// arrow, line, rect, badge, hl, clear, hide, show, toggle, quit.
// Direct `echo '{"op":"text",...}' >> /tmp/sky-pen.cmd` works too.
//
// Known limits: main display only; other apps' full-screen Spaces cover the
// overlay; no global hotkey (that needs Accessibility permission).
//
// Build: DEVELOPER_DIR=/Applications/Xcode-beta.app/Contents/Developer \
//          swiftc -O main.swift -o sky-pen
// Named main.swift on purpose: top-level statements require that filename.

import Cocoa

let cmdPath = "/tmp/sky-pen.cmd"
let infoPath = "/tmp/sky-pen.info"
let pidPath = "/tmp/sky-pen.pid"
let logPath = "/tmp/sky-pen.log"
let maxItems = 200

func logError(_ message: String) {
  let line = "[\(Date())] \(message)\n"
  if let h = FileHandle(forWritingAtPath: logPath) {
    h.seekToEndOfFile()
    h.write(line.data(using: .utf8)!)
    h.closeFile()
  } else {
    try? line.write(toFile: logPath, atomically: true, encoding: .utf8)
  }
}

func jsonEscape(_ s: String) -> String {
  var out = ""
  for ch in s.unicodeScalars {
    switch ch {
    case "\\": out += "\\\\"
    case "\"": out += "\\\""
    case "\n": out += "\\n"
    case "\r": out += "\\r"
    case "\t": out += "\\t"
    default:
      if ch.value < 0x20 { out += String(format: "\\u%04x", ch.value) }
      else { out.unicodeScalars.append(ch) }
    }
  }
  return out
}

func isNumeric(_ s: String) -> Bool { Double(s) != nil }

func isHexColor(_ s: String) -> Bool {
  guard s.hasPrefix("#"), s.count == 7 else { return false }
  return s.dropFirst().allSatisfy { $0.isHexDigit }
}

func enqueue(_ line: String) {
  if let h = FileHandle(forWritingAtPath: cmdPath) {
    h.seekToEndOfFile()
    h.write(line.data(using: .utf8)!)
    h.closeFile()
  } else {
    try? line.write(toFile: cmdPath, atomically: true, encoding: .utf8)
  }
}

func daemonPid() -> Int32? {
  guard let raw = try? String(contentsOfFile: pidPath, encoding: .utf8) else { return nil }
  return Int32(raw.trimmingCharacters(in: .whitespacesAndNewlines))
}

func daemonAlive() -> Bool {
  guard let pid = daemonPid() else { return false }
  return kill(pid, 0) == 0
}

func fail(_ message: String) -> Never {
  FileHandle.standardError.write("sky-pen: \(message)\n".data(using: .utf8)!)
  exit(1)
}

func usage() -> Never {
  let text = """
  usage:
    sky-pen info
    sky-pen text  <x> <y> "msg" [size] [#RRGGBB]
    sky-pen label <x> <y> "msg" [size] [#RRGGBB]
    sky-pen arrow <x1> <y1> <x2> <y2> [#RRGGBB]
    sky-pen line  <x1> <y1> <x2> <y2> [#RRGGBB]
    sky-pen rect  <x> <y> <w> <h> [#RRGGBB]
    sky-pen badge <x> <y> "N" [size] [#RRGGBB]
    sky-pen hl    <x> <y> <w> <h> [#RRGGBB]
    sky-pen clear | hide | show | toggle | quit | serve

  coordinates: screen points, top-left origin (see: sky-pen info)
  """
  FileHandle.standardError.write((text + "\n").data(using: .utf8)!)
  exit(1)
}

let argv = CommandLine.arguments
guard argv.count >= 2 else { usage() }
let verb = argv[1]

if verb != "serve" {
  if verb == "info" {
    let raw = (try? String(contentsOfFile: infoPath, encoding: .utf8)) ?? "SCREEN unknown 0 0"
    print(raw.trimmingCharacters(in: .whitespacesAndNewlines))
    exit(0)
  }
  if !daemonAlive() {
    let exe = argv[0]
    let sh = Process()
    sh.executableURL = URL(fileURLWithPath: "/bin/sh")
    sh.arguments = ["-c", "nohup '\(exe)' serve >/dev/null 2>&1 &"]
    try? sh.run()
    for _ in 0..<50 where !daemonAlive() { usleep(100_000) }
    if !daemonAlive() { fail("daemon did not start (check \(logPath))") }
  }

  func needNumbers(_ indexes: [Int]) {
    for i in indexes where i < argv.count && !isNumeric(argv[i]) {
      fail("argument \(i) must be a number, got '\(argv[i])'")
    }
  }
  func needColor(_ index: Int) {
    guard argv.count > index else { return }
    guard isHexColor(argv[index]) else { fail("color must be #RRGGBB, got '\(argv[index])'") }
  }

  switch verb {
  case "text", "label":
    guard argv.count >= 5 else { usage() }
    needNumbers([2, 3, 5])
    needColor(6)
    let size = argv.count > 5 ? argv[5] : "26"
    let col = argv.count > 6 ? argv[6] : "#E03131"
    enqueue("{\"op\":\"\(verb)\",\"x\":\(argv[2]),\"y\":\(argv[3]),\"text\":\"\(jsonEscape(argv[4]))\",\"size\":\(size),\"color\":\"\(col)\"}\n")
  case "arrow", "line":
    guard argv.count >= 6 else { usage() }
    needNumbers([2, 3, 4, 5])
    needColor(6)
    let col = argv.count > 6 ? argv[6] : "#E03131"
    enqueue("{\"op\":\"\(verb)\",\"x1\":\(argv[2]),\"y1\":\(argv[3]),\"x2\":\(argv[4]),\"y2\":\(argv[5]),\"color\":\"\(col)\"}\n")
  case "rect", "hl":
    guard argv.count >= 6 else { usage() }
    needNumbers([2, 3, 4, 5])
    needColor(6)
    let col = argv.count > 6 ? argv[6] : "#E03131"
    enqueue("{\"op\":\"\(verb)\",\"x\":\(argv[2]),\"y\":\(argv[3]),\"w\":\(argv[4]),\"h\":\(argv[5]),\"color\":\"\(col)\"}\n")
  case "badge":
    guard argv.count >= 5 else { usage() }
    needNumbers([2, 3, 5])
    needColor(6)
    let size = argv.count > 5 ? argv[5] : "26"
    let col = argv.count > 6 ? argv[6] : "#E03131"
    enqueue("{\"op\":\"badge\",\"x\":\(argv[2]),\"y\":\(argv[3]),\"text\":\"\(jsonEscape(argv[4]))\",\"size\":\(size),\"color\":\"\(col)\"}\n")
  case "clear", "quit", "hide", "show", "toggle":
    enqueue("{\"op\":\"\(verb)\"}\n")
  default:
    usage()
  }
  exit(0)
}

// Refuse to double-spawn: two overlays would render every mark twice.
if let pid = daemonPid(), pid != ProcessInfo.processInfo.processIdentifier, kill(pid, 0) == 0 {
  exit(0)
}

func parseColor(_ hex: String, alpha: CGFloat = 1) -> NSColor {
  var s = hex
  if s.hasPrefix("#") { s.removeFirst() }
  var v: UInt64 = 0
  Scanner(string: s).scanHexInt64(&v)
  let r = CGFloat((v >> 16) & 0xff) / 255
  let g = CGFloat((v >> 8) & 0xff) / 255
  let b = CGFloat(v & 0xff) / 255
  return NSColor(red: r, green: g, blue: b, alpha: alpha)
}

func num(_ j: [String: Any], _ key: String, _ fallback: CGFloat = 0) -> CGFloat {
  if let d = j[key] as? Double { return CGFloat(d) }
  if let i = j[key] as? Int { return CGFloat(i) }
  return fallback
}

final class PenView: NSView {
  private var boxes: [NSView] = []
  private var shapes: [CALayer] = []

  override var isFlipped: Bool { true }  // top-left origin, like screen coords

  private func clampOrigin(_ p: CGPoint, _ size: CGSize) -> CGPoint {
    let x = min(max(4, p.x), max(4, bounds.width - size.width - 4))
    let y = min(max(4, p.y), max(4, bounds.height - size.height - 4))
    return CGPoint(x: x, y: y)
  }

  private func pill(_ text: String, size: CGFloat, color: NSColor, circle: Bool) -> NSView {
    let label = NSTextField(labelWithString: text)
    label.font = .systemFont(ofSize: size, weight: .bold)
    label.textColor = .white
    label.sizeToFit()
    let lw = label.frame.width
    let lh = label.frame.height
    let side = circle ? max(size * 1.7, lh + size * 0.4) : 0
    let padX = circle ? 0 : size * 0.55
    let padY = circle ? 0 : size * 0.28
    let w = circle ? side : lw + padX * 2
    let h = circle ? side : lh + padY * 2
    let box = NSView(frame: NSRect(x: 0, y: 0, width: w, height: h))
    box.wantsLayer = true
    box.layer?.backgroundColor = color.cgColor
    box.layer?.cornerRadius = h / 2
    label.frame = NSRect(x: (w - lw) / 2, y: (h - lh) / 2, width: lw, height: lh)
    box.addSubview(label)
    return box
  }

  private func register(_ box: NSView, at p: CGPoint, center: Bool) {
    var origin = p
    if center {
      origin = CGPoint(x: p.x - box.frame.width / 2, y: p.y - box.frame.height / 2)
    }
    box.setFrameOrigin(clampOrigin(origin, box.frame.size))
    addSubview(box)
    boxes.append(box)
    trim()
  }

  private func trim() {
    while boxes.count > maxItems { boxes.removeFirst().removeFromSuperview() }
    while shapes.count > maxItems * 2 { shapes.removeFirst().removeFromSuperlayer() }
  }

  func addText(_ j: [String: Any], bare: Bool) {
    let size = num(j, "size", 26)
    let col = parseColor((j["color"] as? String) ?? "#E03131")
    let box = pill((j["text"] as? String) ?? "", size: size, color: col, circle: false)
    if bare, let field = box.subviews.first as? NSTextField {
      box.layer?.backgroundColor = NSColor.clear.cgColor
      field.textColor = col
    }
    register(box, at: CGPoint(x: num(j, "x"), y: num(j, "y")), center: false)
  }

  func addBadge(_ j: [String: Any]) {
    let size = num(j, "size", 26)
    let col = parseColor((j["color"] as? String) ?? "#E03131")
    let box = pill((j["text"] as? String) ?? "?", size: size, color: col, circle: true)
    register(box, at: CGPoint(x: num(j, "x"), y: num(j, "y")), center: true)
  }

  private func stroke(_ path: CGPath, _ color: CGColor, width: CGFloat) {
    let line = CAShapeLayer()
    line.path = path
    line.strokeColor = color
    line.fillColor = nil
    line.lineWidth = width
    line.lineCap = .round
    line.lineJoin = .round
    layer?.addSublayer(line)
    shapes.append(line)
  }

  func addLine(_ j: [String: Any], head: Bool) {
    let p1 = CGPoint(x: num(j, "x1"), y: num(j, "y1"))
    let p2 = CGPoint(x: num(j, "x2"), y: num(j, "y2"))
    let col = parseColor((j["color"] as? String) ?? "#E03131").cgColor
    let lp = CGMutablePath()
    lp.move(to: p1)
    lp.addLine(to: p2)
    stroke(lp, col, width: 4)
    if head {
      let angle = atan2(p2.y - p1.y, p2.x - p1.x)
      let headLen: CGFloat = 16
      let hp = CGMutablePath()
      hp.move(to: p2)
      hp.addLine(to: CGPoint(x: p2.x + headLen * cos(angle + .pi * 0.82),
                             y: p2.y + headLen * sin(angle + .pi * 0.82)))
      hp.addLine(to: CGPoint(x: p2.x + headLen * cos(angle - .pi * 0.82),
                             y: p2.y + headLen * sin(angle - .pi * 0.82)))
      hp.closeSubpath()
      let headLayer = CAShapeLayer()
      headLayer.path = hp
      headLayer.fillColor = col
      layer?.addSublayer(headLayer)
      shapes.append(headLayer)
    }
    trim()
  }

  func addRect(_ j: [String: Any], fill: Bool) {
    let r = CGRect(x: num(j, "x"), y: num(j, "y"), width: num(j, "w"), height: num(j, "h"))
    let path = CGPath(roundedRect: r, cornerWidth: 8, cornerHeight: 8, transform: nil)
    if fill {
      let block = CAShapeLayer()
      block.path = path
      let col = parseColor((j["color"] as? String) ?? "#E03131", alpha: 0.35)
      block.fillColor = col.cgColor
      layer?.addSublayer(block)
      shapes.append(block)
    } else {
      stroke(path, parseColor((j["color"] as? String) ?? "#E03131").cgColor, width: 3)
    }
    trim()
  }

  func clearAll() {
    boxes.forEach { $0.removeFromSuperview() }
    shapes.forEach { $0.removeFromSuperlayer() }
    boxes = []
    shapes = []
  }
}

// AppKit delegate: created once and used exclusively on the main thread,
// hence @unchecked Sendable (required to capture it in the Timer closure).
final class AppDelegate: NSObject, NSApplicationDelegate, @unchecked Sendable {
  var window: NSWindow!
  var view: PenView!
  var timer: Timer?

  func applicationDidFinishLaunching(_ note: Notification) {
    guard let screen = NSScreen.main else { exit(1) }
    let frame = screen.frame
    // Order matters: drain stale commands first, publish size, then the pid
    // (pid file is the readiness signal the CLI waits on).
    try? "".write(toFile: cmdPath, atomically: true, encoding: .utf8)
    try? "SCREEN \(Int(frame.width)) \(Int(frame.height))"
      .write(toFile: infoPath, atomically: true, encoding: .utf8)
    try? String(ProcessInfo.processInfo.processIdentifier)
      .write(toFile: pidPath, atomically: true, encoding: .utf8)

    window = NSWindow(contentRect: frame, styleMask: .borderless,
                      backing: .buffered, defer: false)
    window.level = .screenSaver
    window.backgroundColor = .clear
    window.isOpaque = false
    window.ignoresMouseEvents = true
    window.hasShadow = false
    window.collectionBehavior = [.canJoinAllSpaces, .fullScreenAuxiliary, .stationary]
    view = PenView(frame: NSRect(origin: .zero, size: frame.size))
    view.wantsLayer = true
    window.contentView = view
    window.orderFrontRegardless()

    // Timers fire on the main run loop; assumeIsolated keeps strict
    // concurrency (Swift 6 mode in the IDE) satisfied.
    timer = Timer.scheduledTimer(withTimeInterval: 0.15, repeats: true) { [weak self] _ in
      MainActor.assumeIsolated {
        self?.consume()
      }
    }
  }

  @MainActor func consume() {
    // Read and truncate through one handle so commands appended mid-cycle are
    // lost only if they land within microseconds of the truncate.
    guard let h = FileHandle(forUpdatingAtPath: cmdPath) else { return }
    let data = h.readDataToEndOfFile()
    h.truncateFile(atOffset: 0)
    h.closeFile()
    guard !data.isEmpty else { return }
    let text = String(data: data, encoding: .utf8) ?? ""
    for line in text.split(separator: "\n") {
      guard let d = line.data(using: .utf8),
            let j = try? JSONSerialization.jsonObject(with: d) as? [String: Any],
            let op = j["op"] as? String
      else {
        logError("bad line: \(line)")
        continue
      }
      switch op {
      case "text": view.addText(j, bare: false)
      case "label": view.addText(j, bare: true)
      case "arrow": view.addLine(j, head: true)
      case "line": view.addLine(j, head: false)
      case "rect": view.addRect(j, fill: false)
      case "badge": view.addBadge(j)
      case "hl": view.addRect(j, fill: true)
      case "clear": view.clearAll()
      case "hide": window.orderOut(nil)
      case "show": window.orderFrontRegardless()
      case "toggle":
        if window.isVisible {
          window.orderOut(nil)
        } else {
          window.orderFrontRegardless()
        }
      case "quit": NSApp.terminate(nil)
      default: logError("unknown op: \(op)")
      }
    }
  }
}

let app = NSApplication.shared
let delegate = AppDelegate()
app.delegate = delegate
app.setActivationPolicy(.accessory)
app.run()
