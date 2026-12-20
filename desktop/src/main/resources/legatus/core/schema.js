import {clampShare} from "./layout.js";
import {CODE_FONT_FAMILIES, defaultFontFamily} from "./fonts.js";
import {ACCENTS, DEFAULT_ACCENT} from "./theme.js";
import {SKIN_IDS} from "../features/skins/index.js";
import {SLOT_VIEW_NAMES} from "../features/slots.js";

const SPLIT_DIRECTIONS = ["right", "down"];

export const STATE_SCHEMA = {
  files: {default: () => []},
  sessions: {default: () => []},
  uiScale: {default: 1, layout: {type: "number", enum: [0.9, 1, 1.1, 1.25]}},
  uiFontSize: {default: 14, layout: {type: "number", enum: [12, 13, 14, 15, 16]}},
  codeFontSize: {default: 13, layout: {type: "number", enum: [12, 13, 14, 15, 16, 17, 18]}},
  codeFontFamily: {default: defaultFontFamily(), layout: {type: "string", enum: CODE_FONT_FAMILIES}},
  codeLineHeight: {default: 1.5, layout: {type: "number", enum: [1.2, 1.4, 1.5, 1.6, 1.8, 2]}},
  performanceMode: {default: false, layout: {type: "boolean"}},
  glowEnabled: {default: true, layout: {type: "boolean"}},
  skin: {default: "off", layout: {type: "string", enum: SKIN_IDS}},
  accentColor: {default: DEFAULT_ACCENT, layout: {type: "string", enum: ACCENTS.map((accent) => accent.id)}},
  rememberSize: {default: true, layout: {type: "boolean"}},
  settingsX: {default: null, layout: {type: "number", clamp: (value) => Math.max(0, value)}},
  settingsY: {default: null, layout: {type: "number", clamp: (value) => Math.max(0, value)}},
  settingsW: {default: null, layout: {type: "number", clamp: (value) => Math.max(0, value)}},
  settingsH: {default: null, layout: {type: "number", clamp: (value) => Math.max(0, value)}},
  settingsNavCollapsed: {default: false, layout: {type: "boolean"}},
  slotLeftOpen: {default: false, layout: {type: "boolean"}},
  slotLeftFloat: {default: false, layout: {type: "boolean"}},
  slotLeftView: {default: null, layout: {type: "string", enum: SLOT_VIEW_NAMES}},
  slotLeftWidth: {default: 208, layout: {type: "number"}},
  slotRightOpen: {default: false, layout: {type: "boolean"}},
  slotRightFloat: {default: false, layout: {type: "boolean"}},
  slotRightView: {default: null, layout: {type: "string", enum: SLOT_VIEW_NAMES}},
  slotRightWidth: {default: 208, layout: {type: "number"}},
  activeSession: {default: null},
  chatSplit: {default: false, layout: {type: "boolean"}},
  chatOpen: {default: false, layout: {type: "boolean"}},
  chatBusy: {default: false},
  chatSplittable: {default: false},
  treeCollapsed: {default: false, layout: {type: "boolean"}},
  chatSplitRatio: {default: 0.5, layout: {type: "number", clamp: clampShare}},
  chatSplitDirection: {default: "right", layout: {type: "string", enum: SPLIT_DIRECTIONS}},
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
