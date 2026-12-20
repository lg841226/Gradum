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
