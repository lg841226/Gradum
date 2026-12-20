// Single source of truth for every user facing string. Descriptive copy is
// written as complete sentences; control labels stay short verb phrases.
//
// Style: lines stay under 100 characters. Long sentences break at clause
// boundaries inside a parenthesized and chain, one clause per line. Branching
// copy uses if/return instead of a wide ternary, so each variant reads as its
// own block. The fragments must reassemble to the exact same output string.

function plural(count, noun) {
  return count === 1 ? noun : `${noun}s`;
}

export const copy = {
  control: {
    agent: "Agent",
  },

  agent: {
    untitled: "New session",
  },

  theme: {
    dark: "Dark",
    light: "Light",
    system: "System",
  },

  chat: {
    stop: "Stop",
    send: "Send",
    model: "Model",
    contextUsage: "Context Usage",
    thinking: "Thinking",
    thoughtNoTime: "Thought",
    working: "Work in progress",
    processCategories: {
      command: (n) => `ran ${n} ${plural(n, "command")}`,
      read: (n) => `read ${n} ${plural(n, "file")}`,
      write: (n) => `made ${n} ${plural(n, "edit")}`,
      search: (n) => `ran ${n} ${plural(n, "search")}`,
      plan: (n) => `updated the plan ${n} ${plural(n, "time")}`,
      delegate: (n) => `spawned ${n} ${plural(n, "sub-agent")}`,
      other: (n) => `used ${n} ${plural(n, "other tool")}`,
    },
    processSentence: (actions) => `Agent ${actions}`,
    permissions: "Permissions",
    noModels: "No models available",
    runtimeDefault: "Runtime Default",
    thinkEffort: {
      back: "Back to models",
      forward: "Thinking settings",
      on: ["On", "This model has no effort levels"],
      noThink: ["None", "Selected model does not support thinking"],
      levels: {
        off: ["None", "Without thinking and fastest responses"],
        low: ["Low", "Light thinking for simple edits"],
        medium: ["Medium", "Balanced speed and depth"],
        high: ["High", "Deep thinking for long horizon tasks"],
      },
    },
    askTitle: "Approval Required",
    askTitles: {
      "gradum.ask.run_cmd.title": "Do you want agent to execute this command?",
      "gradum.ask.write.title": "Do you want agent to write this file?",
      "gradum.ask.mcp_tool.title": "Do you want agent to run this tool?",
    },
    answerPlaceholder: "Type your answer or idea",
    answered: (label) => `Answered: ${label}`,
    ago: (count, noun) => `${count} ${plural(count, noun)} ago`,
    justNow: "Just now",
    placeholder: "Ask Gradum anything",
    attach: "Attach a file path",
    attachEmpty: "This folder is empty",
    attachLoading: "Loading files",
    attachNoRoot: "Set the project root in the status bar first",
    answerFailed: (message) => `Could not answer: ${message}`,
    thoughtFor: (seconds) => `Thought for ${seconds.toFixed(1)}s`,
    rootMissing:
      "Set the project root in the status bar first: the absolute path of the " +
      "directory Gradum should work in. Sessions and file tools are rooted there.",
    loadFailed: (message) => `Could not load session: ${message}`,
    retry: "Retry",
    copyDetails: "Copy details",
    copied: "Copied",
    showRawError: "Show raw error details",
    errorUnknown: "Something went wrong",
    errors: {
      CLIENT_ERROR: "Could not reach the model service",
      LLM_UPSTREAM_ERROR: "The model service returned an error",
      LLM_AUTH_ERROR: "Authentication with the model service failed",
      TIMEOUT: "The request timed out",
      INVALID_SCENARIO_XML: "The scenario could not be parsed",
    },
    choices: {
      reject: "Reject this request",
      allow_once: "Allow once and ask again next time",
      allow_always: "Always allow for this session",
    },
    modes: {
      edit: {label: "Edit Permissions", info: "Edit files and code by hand"},
      agent: {label: "Full Agent Mode", info: "Reads, writes, executes complex tasks"},
      read_only: {label: "Read Permissions", info: "Read, explore and run diagnostics"},
      yolo: {label: "Full Access", info: "Skips all approvals, runs edits and commands directly"},
    },
  },

  tooltip: {
    hide: "Hide",
    floatPanel: "Float Panel",
    dockPanel: "Dock Panel",
    settings: "Settings",
    closeTab: "Close",
    newChat: "New chat",
    expandTree: "Expand",
    unsplit: "Close split view",
    split: "Split conversations side by side",
    splitDown: "Stack conversations top and bottom",
    collapseTree: "Collapse this folder",
    slotLeft: "Toggle the left panel slot",
    slotRight: "Toggle the right panel slot",
  },

  rail: {
    sessions: "Sessions",
    sessionsRoot: "sessions",
    deleteSession: "Delete session",
    unknownTime: "Unknown Time",
    sessionDay: (date) => {
      const month = String(date.getMonth() + 1).padStart(2, "0");
      const day = String(date.getDate()).padStart(2, "0");
      return `${date.getFullYear()}-${month}-${day}`;
    },
  },

  files: {
    title: "Files",
  },

  slot: {
    left: "Left Panel",
    right: "Right Panel",
    pick: "Open",
  },

  statusBar: {
    label: "Status bar",
    projectRoot: "Project working directory",
    lockedTip: "Leave read only mode and edit again",
    unlockedTip: "Switch the workspace to read only",
    memory: (used, max) => `${used} / ${max} MB`,
    memoryTip: (used, max) => `Heap ${used} of ${max} MB`,
    cpuTip: (cpu, cores) => ` & CPU ${cpu}% on ${plural(cores, "core")}`,
    onlineTip: (count, external) => (external > 0
      ? `${count} ${plural(count, "device")} polling the server, ${external} from outside this machine`
      : `${count} local ${plural(count, "device")} polling the server`),
    monitorOffline: "Cannot reach the server",
    locked: "Locked",
    sessionLockedTip: "No active session, click to unlock",
    sessionOpenTip: "Full access from this device",
    sessionTip: (remaining) => `Session ends in ${remaining} and reloads read only`,
  },
  notification: {
    close: "Dismiss notification",
    sourceWorkspace: "Gradum Workspace",
    sourceRuntime: "Gradum Runtime",
    sourceV8: "V8 Interpreter",
    sessionDeletedTitle: "Session Deleted",
    sessionDeletedBody: "The Legatus session was deleted while the terminal was inactive. Start a new chat to run Legatus again.",
    sessionExpiringTitle: "Session Expiring",
    sessionExpiring: (remaining) => `The remote session ends in ${remaining}, the workspace will switch to read only.`,
  },

  offline: {
    title: (time) => `Your connection lost at ${time}`,
    hint: "Retrying automatically, please don't close this page",
    givenUp: "Retrying stopped, start the server again and reload this page",
  },

  settings: {
    title: "Settings",
    back: "Back",
    collapse: "Collapse settings",
    collapseNav: "Collapse categories",
    expandNav: "Expand categories",
    groups: {
      settings: "Settings",
      system: "System",
    },
    categories: {
      appearance: "General",
      about: "About",
    },
    appearance: {
      interfaceGroup: "Interface",
      theme: "Theme",
      scale: "Interface scale",
      scaleDetail: "Scales spacing, text and panels together.",
      interfaceFont: "Interface font size",
      interfaceFontDetail: "Menus, panels and dialogs.",
      accentColor: "Theme color",
      accentColorDetail: "Accent shared by buttons, selection, matches and the glow.",
      backgroundGlow: "Background glow",
      backgroundGlowDetail: "Soft colored halo behind the panels.",
      themePack: "Theme pack",
      themePackDetail: "Seasonal skin: its own palette and ambient effects.",
      themePackOff: "Off",
      behaviorGroup: "Behavior",
      performanceMode: "Performance mode",
      performanceModeDetail: "Stops entrance animations, transitions and fades.",
      rememberSize: "Remember panel size",
      rememberSizeDetail: "Off reopens the settings panel at its default size, centered.",
    },
    code: {
      codeGroup: "Code",
      codeFont: "Code font size",
      codeFontDetail: "Monospace text in code blocks and tool panels.",
      codeFontFamily: "Code font",
      codeFontFamilyDetail: "Any font installed on this computer.",
      lineHeight: "Line height",
      lineHeightDetail: "Leading as a multiple of the code font size.",
    },
    about: {
      applicationGroup: "Application",
      thirdPartyGroup: "Third party notices",
      version: "Version",
      versionDetail: "Gradum Workspace",
      versionValue: "1.0.5",
      license: "License",
      licenseValue: "MIT License",
      icons: "Icon sources",
      iconsValue: "JetBrains IntelliJ Platform",
      iconsDetail: "Copyright 2000-2025 JetBrains s.r.o. and contributors.",
      iconsLicense: "Apache 2.0",
    },
    value: {
      percent: (value) => `${Math.round(value * 100)}%`,
      pixels: (value) => `${value} px`,
      multiple: (value) => `${value}x`,
    },
  },

  unlock: {
    submit: "Unlock",
    cancel: "Cancel",
    title: "Enable Editing",
    codePlaceholder: "Pairing code",
    placeholder: "Enter server token",
    invalid: "Sorry, the token did not match, please try again",
    codeInvalid: "Sorry, the code was incorrect, please try again",
    codeHint: "Enter the pairing code shown on the Gradum console.",
    hint: "Paste server token ~/.gradum/server.token to exit reader mode.",
  },

};
