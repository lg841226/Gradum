// The layout choices outlive a reload: which tool window sits in each panel
// slot, whether the chat is split and in which direction, how wide and tall
// the user dragged the panels, and whether the agent island is open. Keeping
// them is what makes a refreshed page look the way it was left.
//
// Only choices are kept. The sessions come back from the server, so they do
// not belong here. The theme has its own key in
// core/storageKeys.js, because it has to be applied before the first paint;
// this one is read while the store is being built.

import {STORAGE_KEYS} from "./storageKeys.js";
import {readJsonStorage, writeStorage} from "./storage.js";
import {pickLayout} from "./schema.js";
import {CODE_FONT_FAMILIES, defaultFontFamily} from "./fonts.js";

const FONT_KEYS = [["codeFontFamily", CODE_FONT_FAMILIES]];

function migrateFonts(stored, picked) {
  let migrated = false;
  for (const [key, families] of FONT_KEYS) {
    if (!(key in stored) || families.includes(stored[key])) {
      continue;
    }
    picked[key] = defaultFontFamily();
    migrated = true;
  }
  return migrated;
}

export function loadLayout() {
  const stored = readJsonStorage(STORAGE_KEYS.layout, null);
  if (!stored || typeof stored !== "object") {
    return {};
  }
  const picked = pickLayout(stored);

  if (migrateFonts(stored, picked)) {
    writeStorage(STORAGE_KEYS.layout, JSON.stringify(picked));
  }
  return picked;
}

export function createLayoutWriter() {
  let lastWritten = "";
  return (state) => {
    const serialized = JSON.stringify(pickLayout(state));
    if (serialized === lastWritten) {
      return;
    }
    lastWritten = serialized;
    writeStorage(STORAGE_KEYS.layout, serialized);
  };
}
