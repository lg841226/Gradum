import {clampShare} from "./layout.js";
import {CODE_FONT_FAMILIES, defaultFontFamily} from "./fonts.js";
import {ACCENTS, DEFAULT_ACCENT} from "./theme.js";
import {SLOT_VIEW_NAMES} from "../features/slots.js";

const VIEWS = ["explorer", "problems", "output", "editor", "all", "session"];
const SPLIT_DIRECTIONS = ["right", "down"];
const STARTUP_VIEWS = ["last", "developer", "agent"];

export const STATE_SCHEMA = {
  log: {default: () => []},
  docs: {default: () => []},
  files: {default: () => []},
  tree: {default: () => []},
  sessions: {default: () => []},
  nextId: {default: 1},
  indent: {default: 4},
  uiScale: {default: 1, layout: {type: "number", enum: [0.9, 1, 1.1, 1.25]}},
  uiFontSize: {default: 14, layout: {type: "number", enum: [12, 13, 14, 15, 16]}},
  codeFontSize: {default: 13, layout: {type: "number", enum: [12, 13, 14, 15, 16, 17, 18]}},
  codeFontFamily: {default: defaultFontFamily(), layout: {type: "string", enum: CODE_FONT_FAMILIES}},
  codeLineHeight: {default: 1.5, layout: {type: "number", enum: [1.2, 1.4, 1.5, 1.6, 1.8, 2]}},
  codeLigatures: {default: true, layout: {type: "boolean"}},
  indentGuides: {default: true, layout: {type: "boolean"}},
  highlightPairs: {default: true, layout: {type: "boolean"}},
  highlightCurrentLine: {default: true, layout: {type: "boolean"}},
  tabWidth: {default: 4, layout: {type: "number", enum: [2, 4]}},
  completionAuto: {default: true, layout: {type: "boolean"}},
  startupView: {default: "last", layout: {type: "string", enum: STARTUP_VIEWS}},
  restoreFile: {default: true, layout: {type: "boolean"}},
  performanceMode: {default: false, layout: {type: "boolean"}},
  glowEnabled: {default: true, layout: {type: "boolean"}},
  accentColor: {default: DEFAULT_ACCENT, layout: {type: "string", enum: ACCENTS.map((accent) => accent.id)}},
  editorTheme: {default: "auto", layout: {type: "string"}},
  editorThemes: {default: () => []},
  rememberSize: {default: true, layout: {type: "boolean"}},
  settingsX: {default: null, layout: {type: "number", clamp: (value) => Math.max(0, value)}},
  settingsY: {default: null, layout: {type: "number", clamp: (value) => Math.max(0, value)}},
  settingsW: {default: null, layout: {type: "number", clamp: (value) => Math.max(0, value)}},
  settingsH: {default: null, layout: {type: "number", clamp: (value) => Math.max(0, value)}},
  settingsNavCollapsed: {default: false, layout: {type: "boolean"}},
  focusToken: {default: 0},
  cursorCount: {default: 1},
  sourceRevision: {default: 0},
  cursor: {default: () => ({line: 1, column: 1})},
  view: {default: "problems", layout: {type: "string", enum: VIEWS}},
  slotLeftOpen: {default: false, layout: {type: "boolean"}},
  slotLeftFloat: {default: false, layout: {type: "boolean"}},
  slotLeftView: {default: null, layout: {type: "string", enum: SLOT_VIEW_NAMES}},
  slotLeftWidth: {default: 208, layout: {type: "number"}},
  slotCenterOpen: {default: false, layout: {type: "boolean"}},
  slotCenterFloat: {default: false, layout: {type: "boolean"}},
  slotCenterView: {default: null, layout: {type: "string", enum: SLOT_VIEW_NAMES}},
  slotRightOpen: {default: false, layout: {type: "boolean"}},
  slotRightFloat: {default: false, layout: {type: "boolean"}},
  slotRightView: {default: null, layout: {type: "string", enum: SLOT_VIEW_NAMES}},
  slotRightWidth: {default: 208, layout: {type: "number"}},
  status: {default: () => ({text: "", tone: "neutral"})},
  busyTask: {default: null},
  activeId: {default: null},
  selection: {default: null},
  activeSession: {default: null},
  busy: {default: false},
  split: {default: false, layout: {type: "boolean"}},
  chatSplit: {default: false, layout: {type: "boolean"}},
  chatOpen: {default: false, layout: {type: "boolean"}},
  chatBusy: {default: false},
  autoBottom: {default: false},
  minimapHidden: {default: false, layout: {type: "boolean"}},
  treeCollapsed: {default: false, layout: {type: "boolean"}},
  splitRatio: {default: 0.5, layout: {type: "number", clamp: clampShare}},
  chatSplitRatio: {default: 0.5, layout: {type: "number", clamp: clampShare}},
  bottomHeight: {default: 200, layout: {type: "number"}},
  wideLayout: {default: false, layout: {type: "boolean"}},
  splitDirection: {default: "right", layout: {type: "string", enum: SPLIT_DIRECTIONS}},
  chatSplitDirection: {default: "right", layout: {type: "string", enum: SPLIT_DIRECTIONS}},
  openFile: {default: "", layout: {type: "string"}},
  projectRoot: {default: ""},
  authed: {default: false},
  reader: {default: false},
  offline: {default: false},
};

export function createInitialState(overrides = {}) {
  const state = {};
  for (const [key, entry] of Object.entries(STATE_SCHEMA)) {
    state[key] = typeof entry.default === "function" ? entry.default() : entry.default;
  }
  return {...state, ...overrides};
}

export function pickLayout(source) {
  const picked = {};
  for (const [key, entry] of Object.entries(STATE_SCHEMA)) {
    const rule = entry.layout;
    if (!rule) {
      continue;
    }
    const value = source[key];
    if (typeof value !== rule.type) {
      continue;
    }
    if (rule.type === "number") {
      if (!Number.isFinite(value)) {
        continue;
      }
      if (rule.clamp) {
        picked[key] = rule.clamp(value);
        continue;
      }
      if (value <= 0) {
        continue;
      }
    }
    if (rule.enum && !rule.enum.includes(value)) {
      continue;
    }
    picked[key] = value;
  }
  return picked;
}
