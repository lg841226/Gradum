// sky-pen — minimal screen annotator for agents: a click-through, always-on-top
// overlay driven by a tiny CLI. Coordinates are screen POINTS, top-left origin.
//
// Full reference for humans and models: SKILL.md (next to this file).
// Wire protocol: one JSON object per line appended to /tmp/sky-pen.cmd.
//
// Build: DEVELOPER_DIR=/Applications/Xcode-beta.app/Contents/Developer \
//          swiftc -O main.swift -o sky-pen
// Named main.swift on purpose: top-level statements require that filename.

import Cocoa

let commandFilePath = "/tmp/sky-pen.cmd"
let screenInfoFilePath = "/tmp/sky-pen.info"
let processIdFilePath = "/tmp/sky-pen.pid"
let logFilePath = "/tmp/sky-pen.log"
let maximumItemCount = 200

func recordError(_ message: String) {
  let line = "[\(Date())] \(message)\n"
  if let handle = FileHandle(forWritingAtPath: logFilePath) {
    handle.seekToEndOfFile()
    handle.write(line.data(using: .utf8)!)
    handle.closeFile()
  } else {
    try? line.write(toFile: logFilePath, atomically: true, encoding: .utf8)
  }
}

func escapeJsonString(_ string: String) -> String {
  var output = ""
  for scalar in string.unicodeScalars {
    switch scalar {
    case "\\": output += "\\\\"
    case "\"": output += "\\\""
    case "\n": output += "\\n"
    case "\r": output += "\\r"
    case "\t": output += "\\t"
    default:
      if scalar.value < 0x20 { output += String(format: "\\u%04x", scalar.value) }
      else { output.unicodeScalars.append(scalar) }
    }
  }
  return output
}

func isNumericString(_ string: String) -> Bool { Double(string) != nil }

func isHexadecimalColor(_ string: String) -> Bool {
  guard string.hasPrefix("#"), string.count == 7 else { return false }
  return string.dropFirst().allSatisfy { $0.isHexDigit }
}

func appendCommand(_ line: String) {
  if let handle = FileHandle(forWritingAtPath: commandFilePath) {
    handle.seekToEndOfFile()
    handle.write(line.data(using: .utf8)!)
    handle.closeFile()
  } else {
    try? line.write(toFile: commandFilePath, atomically: true, encoding: .utf8)
  }
}

func readDaemonProcessId() -> Int32? {
  guard let raw = try? String(contentsOfFile: processIdFilePath, encoding: .utf8) else { return nil }
  return Int32(raw.trimmingCharacters(in: .whitespacesAndNewlines))
}

func isDaemonRunning() -> Bool {
  guard let processId = readDaemonProcessId() else { return false }
  return kill(processId, 0) == 0
}

func abortWithError(_ message: String) -> Never {
  FileHandle.standardError.write("sky-pen: \(message)\n".data(using: .utf8)!)
  exit(1)
}

// Bundled annotation font (LXGW WenKai Mono, OFL 1.1) lives next to the
// binary in fonts/. Registered per-process at daemon start; nothing is
// installed system-wide.
func registerBundledFonts() {
  let executable = Bundle.main.executablePath ?? CommandLine.arguments[0]
  let fontsDirectory = (executable as NSString).deletingLastPathComponent + "/fonts"
  guard let files = try? FileManager.default.contentsOfDirectory(atPath: fontsDirectory) else { return }
  for file in files where file.hasSuffix(".ttf") || file.hasSuffix(".otf") {
    let url = URL(fileURLWithPath: fontsDirectory + "/" + file)
    if !CTFontManagerRegisterFontsForURL(url as CFURL, .process, nil) {
      recordError("font register failed: \(file)")
    }
  }
}

func loadWenKaiMonoFont(size: CGFloat) -> NSFont? {
  for name in ["LXGW WenKai Mono", "LXGWWenKaiMono-Regular"] {
    if let font = NSFont(name: name, size: size) { return font }
  }
  return nil
}

func printUsage() -> Never {
  let text = """
  usage:
    sky-pen info
    sky-pen label <x> <y> "msg" [size] [#RRGGBB]
    sky-pen line  <x1> <y1> <x2> <y2> [width] [#RRGGBB] [dash]
    sky-pen arrow <x1> <y1> <x2> <y2> [width] [#RRGGBB] [dash]
    sky-pen clear | hide | show | toggle | quit | serve

  coordinates: screen points, top-left origin (see: sky-pen info)
  """
  FileHandle.standardError.write((text + "\n").data(using: .utf8)!)
  exit(1)
}

let arguments = CommandLine.arguments
guard arguments.count >= 2 else { printUsage() }
let commandVerb = arguments[1]

if commandVerb != "serve" {
  if commandVerb == "info" {
    let raw = (try? String(contentsOfFile: screenInfoFilePath, encoding: .utf8)) ?? "SCREEN unknown 0 0"
    print(raw.trimmingCharacters(in: .whitespacesAndNewlines))
    exit(0)
  }
  if !isDaemonRunning() {
    let executable = arguments[0]
    let shellProcess = Process()
    shellProcess.executableURL = URL(fileURLWithPath: "/bin/sh")
    shellProcess.arguments = ["-c", "nohup '\(executable)' serve >/dev/null 2>&1 &"]
    try? shellProcess.run()
    for _ in 0..<50 where !isDaemonRunning() { usleep(100_000) }
    if !isDaemonRunning() { abortWithError("daemon did not start (check \(logFilePath))") }
  }

  func requireNumericArguments(_ indexes: [Int]) {
    for i in indexes where i < arguments.count && !isNumericString(arguments[i]) {
      abortWithError("argument \(i) must be a number, got '\(arguments[i])'")
    }
  }
  func requireColorArgument(_ index: Int) {
    guard arguments.count > index else { return }
    guard isHexadecimalColor(arguments[index]) else { abortWithError("color must be #RRGGBB, got '\(arguments[index])'") }
  }

  switch commandVerb {
  case "label":
    guard arguments.count >= 5 else { printUsage() }
    requireNumericArguments([2, 3, 5])
    requireColorArgument(6)
    guard arguments[4].count <= 200 else { abortWithError("text too long (max 200 chars)") }
    if arguments.count > 5 {
      guard let fontSize = Double(arguments[5]), (8...64).contains(fontSize) else { 
          abortWithError("size must be 8...64")
      }
    }
    let fontSize = arguments.count > 5 ? arguments[5] : "26"
    let colorHex = arguments.count > 6 ? arguments[6] : "#E03131"
    appendCommand("{\"op\":\"label\",\"x\":\(arguments[2]),\"y\":\(arguments[3]),\"text\":\"\(escapeJsonString(arguments[4]))\",\"size\":\(fontSize),\"color\":\"\(colorHex)\"}\n")
  case "line", "arrow":
    guard arguments.count >= 6 else { printUsage() }
    requireNumericArguments([2, 3, 4, 5, 6])
    requireColorArgument(7)
    if arguments.count > 6 {
      guard let strokeWidth = Double(arguments[6]), (1...12).contains(strokeWidth) else { 
          abortWithError("width must be 1...12") 
      }
    }
    let strokeWidth = arguments.count > 6 ? arguments[6] : "4"
    let colorHex = arguments.count > 7 ? arguments[7] : "#E03131"
    var dashSuffix = ""
    if arguments.count > 8 {
      guard arguments[8] == "dash" else { abortWithError("last argument must be 'dash'") }
      dashSuffix = ",\"dash\":true"
    }
    appendCommand("{\"op\":\"\(commandVerb)\",\"x1\":\(arguments[2]),\"y1\":\(arguments[3]),\"x2\":\(arguments[4]),\"y2\":\(arguments[5]),\"width\":\(strokeWidth),\"color\":\"\(colorHex)\"\(dashSuffix)}\n")
  case "clear", "quit", "hide", "show", "toggle":
    appendCommand("{\"op\":\"\(commandVerb)\"}\n")
  default:
    printUsage()
  }
  exit(0)
}

// Refuse to double-spawn: two overlays would render every mark twice.
if let processId = readDaemonProcessId(), processId != ProcessInfo.processInfo.processIdentifier, kill(processId, 0) == 0 {
  exit(0)
}

registerBundledFonts()

func parseColor(_ hex: String, alpha: CGFloat = 1) -> NSColor {
  var hexString = hex
  if hexString.hasPrefix("#") { hexString.removeFirst() }
  var value: UInt64 = 0
  Scanner(string: hexString).scanHexInt64(&value)
  let redComponent = CGFloat((value >> 16) & 0xff) / 255
  let greenComponent = CGFloat((value >> 8) & 0xff) / 255
  let blueComponent = CGFloat(value & 0xff) / 255
  return NSColor(red: redComponent, green: greenComponent, blue: blueComponent, alpha: alpha)
}

func numericValue(_ dictionary: [String: Any], _ key: String, _ fallback: CGFloat = 0) -> CGFloat {
  if let doubleValue = dictionary[key] as? Double { return CGFloat(doubleValue) }
  if let intValue = dictionary[key] as? Int { return CGFloat(intValue) }
  return fallback
}

final class PenView: NSView {
  private var textBoxes: [NSView] = []
  private var shapeLayers: [CALayer] = []

  override var isFlipped: Bool { true }  // top-left origin, like screen coords

  private func clampedOrigin(_ point: CGPoint, _ size: CGSize) -> CGPoint {
    let x = min(max(4, point.x), max(4, bounds.width - size.width - 4))
    let y = min(max(4, point.y), max(4, bounds.height - size.height - 4))
    return CGPoint(x: x, y: y)
  }

  private func labelFont(forSize size: CGFloat) -> NSFont {
    loadWenKaiMonoFont(size: size) ?? .systemFont(ofSize: size, weight: .bold)
  }

  private func makeTextField(_ text: String, size: CGFloat, color: NSColor) -> NSTextField {
    let label = NSTextField(labelWithString: text)
    label.font = labelFont(forSize: size)
    label.textColor = color
    label.sizeToFit()

    let maxWidth = bounds.width - 16
    if label.frame.width > maxWidth, label.frame.width > 0 {
      label.font = labelFont(forSize: max(8, floor(size * maxWidth / label.frame.width)))
      label.sizeToFit()
    }

    label.wantsLayer = true
    label.layer?.shadowColor = NSColor.black.cgColor
    label.layer?.shadowOpacity = 0.35
    label.layer?.shadowRadius = 3
    label.layer?.shadowOffset = CGSize(width: 0, height: -1)
    return label
  }

  private func addBox(_ box: NSView, at point: CGPoint, centered: Bool) {
    var origin = point
    if centered {
      origin = CGPoint(x: point.x - box.frame.width / 2, y: point.y - box.frame.height / 2)
    }
    box.setFrameOrigin(clampedOrigin(origin, box.frame.size))
    addSubview(box)
    textBoxes.append(box)
    trimOverflow()
  }

  private func trimOverflow() {
    while textBoxes.count > maximumItemCount { textBoxes.removeFirst().removeFromSuperview() }
    while shapeLayers.count > maximumItemCount * 2 { shapeLayers.removeFirst().removeFromSuperlayer() }
  }

  func addLine(_ dictionary: [String: Any], hasArrowHead: Bool) {
    let lineWidth = min(max(numericValue(dictionary, "width", 4), 1), 12)
    let startPoint = CGPoint(x: numericValue(dictionary, "x1"), y: numericValue(dictionary, "y1"))
    let endPoint = CGPoint(x: numericValue(dictionary, "x2"), y: numericValue(dictionary, "y2"))
    let path = CGMutablePath()
    path.move(to: startPoint)
    path.addLine(to: endPoint)
    if hasArrowHead {
      // Barbs: from the tip, swept 2.6 rad (~149°) off the shaft direction
      // on both sides — the classic open arrow head.
      let angle = atan2(endPoint.y - startPoint.y, endPoint.x - startPoint.x)
      let barbLength = max(10, lineWidth * 3.5)
      for angleDelta in [2.6, -2.6] {
        path.move(to: endPoint)
        path.addLine(to: CGPoint(x: endPoint.x + barbLength * cos(angle + angleDelta),
                                 y: endPoint.y + barbLength * sin(angle + angleDelta)))
      }
    }
    let shapeLayer = CAShapeLayer()
    shapeLayer.path = path
    shapeLayer.strokeColor = parseColor((dictionary["color"] as? String) ?? "#E03131").cgColor
    shapeLayer.lineWidth = lineWidth
    shapeLayer.lineCap = .round
    shapeLayer.lineJoin = .round
    if (dictionary["dash"] as? Bool) == true {
      shapeLayer.lineDashPattern = [7, 6]
    }
    layer?.addSublayer(shapeLayer)
    shapeLayers.append(shapeLayer)
    trimOverflow()
  }

  func addText(_ dictionary: [String: Any]) {
    let fontSize = min(max(numericValue(dictionary, "size", 26), 8), 64)
    let text = String(((dictionary["text"] as? String) ?? "").prefix(200))
    let label = makeTextField(text, size: fontSize,
                              color: parseColor((dictionary["color"] as? String) ?? "#E03131"))
    addBox(label, at: CGPoint(x: numericValue(dictionary, "x"), y: numericValue(dictionary, "y")), centered: false)
  }

  func removeAllItems() {
    textBoxes.forEach { $0.removeFromSuperview() }
    shapeLayers.forEach { $0.removeFromSuperlayer() }
    textBoxes = []
    shapeLayers = []
  }
}

final class AppDelegate: NSObject, NSApplicationDelegate, @unchecked Sendable {
  var overlayWindow: NSWindow!
  var penView: PenView!
  var commandTimer: Timer?

  func applicationDidFinishLaunching(_ notification: Notification) {
    guard let mainScreen = NSScreen.main else { exit(1) }
    let screenFrame = mainScreen.frame
    try? "".write(toFile: commandFilePath, atomically: true, encoding: .utf8)
    try? "SCREEN \(Int(screenFrame.width)) \(Int(screenFrame.height))"
      .write(toFile: screenInfoFilePath, atomically: true, encoding: .utf8)
    try? String(ProcessInfo.processInfo.processIdentifier)
      .write(toFile: processIdFilePath, atomically: true, encoding: .utf8)

    overlayWindow = NSWindow(contentRect: screenFrame, styleMask: .borderless,
                             backing: .buffered, defer: false)
    overlayWindow.level = .screenSaver
    overlayWindow.backgroundColor = .clear
    overlayWindow.isOpaque = false
    overlayWindow.ignoresMouseEvents = true
    overlayWindow.hasShadow = false
    overlayWindow.collectionBehavior = [.canJoinAllSpaces, .fullScreenAuxiliary, .stationary]
    penView = PenView(frame: NSRect(origin: .zero, size: screenFrame.size))
    penView.wantsLayer = true
    overlayWindow.contentView = penView
    overlayWindow.orderFrontRegardless()

    commandTimer = Timer.scheduledTimer(withTimeInterval: 0.15, repeats: true) { [weak self] _ in
      MainActor.assumeIsolated {
        self?.processCommands()
      }
    }
  }

  @MainActor func processCommands() {
    guard let handle = FileHandle(forUpdatingAtPath: commandFilePath) else { return }
    let data = handle.readDataToEndOfFile()
    handle.truncateFile(atOffset: 0)
    handle.closeFile()
    guard !data.isEmpty else { return }
    let text = String(data: data, encoding: .utf8) ?? ""
    for line in text.split(separator: "\n") {
      guard let lineData = line.data(using: .utf8),
            let jsonObject = try? JSONSerialization.jsonObject(with: lineData) as? [String: Any],
            let operation = jsonObject["op"] as? String
      else {
        recordError("bad line: \(line)")
        continue
      }
      switch operation {
      case "label": penView.addText(jsonObject)
      case "line": penView.addLine(jsonObject, hasArrowHead: false)
      case "arrow": penView.addLine(jsonObject, hasArrowHead: true)
      case "clear": penView.removeAllItems()
      case "hide": overlayWindow.orderOut(nil)
      case "show": overlayWindow.orderFrontRegardless()
      case "toggle":
        if overlayWindow.isVisible {
          overlayWindow.orderOut(nil)
        } else {
          overlayWindow.orderFrontRegardless()
        }
      case "quit": NSApp.terminate(nil)
      default: recordError("unknown op: \(operation)")
      }
    }
  }
}

let application = NSApplication.shared
let appDelegate = AppDelegate()
application.delegate = appDelegate
application.setActivationPolicy(.accessory)
application.run()
