// The two composer pills: the model picker and the permission picker.
//
// Each owns its chip, its popup and the persisted choice. The island reads the
// current value through `value()` when it builds a run, and never reaches into
// the menu DOM.

import {createIcon} from "../../ui/components/icon.js";
import {createListItem} from "../../ui/components/list.js";
import {copy} from "../../ui/copy.js";
import {beautifyProvider, parseModelName} from "../../ui/modelName.js";
import {createProviderIcon} from "../../ui/providerIcons.js";
import {STORAGE_KEYS} from "../../core/storageKeys.js";
import {createFireworks} from "../skins/fireworks.js";
import {readStorage, writeStorage} from "../../core/storage.js";

// Icon per built-in mode id; user-authored modes fall back to a generic one.
const MODE_ICONS = {
  read_only: "reader-mode",
  edit: "edit",
  agent: "build",
  yolo: "warning-outline",
};
const GENERIC_MODE_ICON = "settings";
const FALLBACK_MODE_ORDER = ["read_only", "edit", "agent", "yolo"];

const fallbackModes = () => FALLBACK_MODE_ORDER.map((id) => ({
  value: id,
  icon: MODE_ICONS[id],
  label: copy.chat.modes[id].label,
  info: copy.chat.modes[id].info,
}));

function mountMenu({chip, menu, onOpen}) {
  const close = () => {
    menu.hidden = true;
    chip.removeAttribute("data-open");
  };

  const open = () => {
    onOpen?.();
    menu.hidden = false;
    chip.dataset.open = "true";
  };

  chip.addEventListener("click", (event) => {
    event.stopPropagation();
    if (menu.hidden) {
      open();
    } else {
      close();
    }
  });
  document.addEventListener("click", (event) => {
    if (!menu.hidden && !menu.contains(event.target)) {
      close();
    }
  });
  document.addEventListener("keydown", (event) => {
    if (event.key === "Escape") {
      close();
    }
  });

  return {open, close};
}

function selectRow(list, value) {
  for (const row of list.children) {
    row.setAttribute("aria-selected", row.dataset.value === value ? "true" : "false");
  }
}

function effectiveContextLimit(model) {
  const window = Number(model.contextWindow) || 0;
  const limit = Number(model.contextLimit) || 0;
  if (model.provider === "ollama") {
    if (window > 0 && limit > 0) {
      return Math.min(window, limit);
    }
    return window || limit;
  }
  return limit;
}

const THINK_LEVELS = ["off", "low", "medium", "high"];
const THINK_BADGE = {off: "None", low: "Low", medium: "Medium", high: "High"};

export function createModelPicker({onOtherOpen, onOpen, onChange} = {}) {
  let value = "";
  let currentLabel = copy.chat.runtimeDefault;
  let hasModels = true;
  let modelLimits = new Map();
  let fallbackLimit = 0;
  let thinkLevel = readStorage(STORAGE_KEYS.thinkLevel, "off");
  if (!THINK_LEVELS.includes(thinkLevel)) {
    thinkLevel = "off";
  }
  let levels = [...THINK_LEVELS];
  let modelCaps = new Map();
  const stopPos = (index) =>
    `calc(11px + (100% - 22px) * ${levels.length > 1 ? index / (levels.length - 1) : 0})`;

  const chip = document.createElement("button");
  chip.type = "button";
  chip.className = "btn model-chip";
  chip.dataset.tooltip = copy.chat.model;

  const label = document.createElement("span");
  label.className = "model-chip-label";
  label.textContent = currentLabel;
  const badge = document.createElement("span");
  badge.className = "model-chip-think";
  chip.append(label, badge, createIcon({name: "chevron-down"}));

  const menu = document.createElement("div");
  menu.className = "model-menu";
  menu.hidden = true;

  const thinkView = document.createElement("div");
  thinkView.className = "think-view";
  const lvlLabel = document.createElement("div");
  lvlLabel.className = "think-level-label";
  const lvlDesc = document.createElement("div");
  lvlDesc.className = "think-level-desc";
  const track = document.createElement("div");
  track.className = "think-track";
  const fill = document.createElement("div");
  fill.className = "think-fill";
  for (const [left, top, delay] of [["20%", "7px", "0s"], ["45%", "9px", ".5s"], ["70%", "6px", "1s"]]) {
    const spark = document.createElement("span");
    spark.className = "think-spark";
    spark.style.left = left;
    spark.style.top = top;
    spark.style.animationDelay = delay;
    fill.append(spark);
  }
  const thumb = document.createElement("div");
  thumb.className = "think-thumb";
  const fillClip = document.createElement("div");
  fillClip.className = "think-fill-clip";
  fillClip.append(fill);
  track.append(fillClip, thumb);
  const stops = document.createElement("div");
  stops.className = "think-stops";
  let ticks = [];
  const backToModels = document.createElement("button");
  backToModels.type = "button";
  backToModels.className = "think-back";
  backToModels.append(
    createIcon({name: "chevron-left", size: 14}),
    Object.assign(document.createElement("span"), {textContent: copy.chat.thinkEffort.back}),
  );
  backToModels.addEventListener("click", () => swapView("list"));
  thinkView.append(lvlLabel, lvlDesc, track, stops, backToModels);

  const listView = document.createElement("div");
  listView.className = "think-view model-list-view";
  listView.hidden = true;
  const list = document.createElement("div");
  list.className = "model-menu-list";
  const backToThink = document.createElement("button");
  backToThink.type = "button";
  backToThink.className = "think-back";
  backToThink.append(
    Object.assign(document.createElement("span"), {textContent: copy.chat.thinkEffort.forward}),
    createIcon({name: "chevron-right", size: 14}),
  );
  backToThink.addEventListener("click", () => swapView("think"));
  listView.append(list, backToThink);
  menu.append(thinkView, listView);

  const swapView = (which) => {
    thinkView.hidden = which !== "think";
    listView.hidden = which !== "list";
  };

  let trackFx = null;
  const stopTrackFx = () => {
    trackFx?.dispose();
    trackFx = null;
  };
  const startTrackFx = () => {
    if (trackFx || menu.hidden || thinkView.hidden) {
      return;
    }
    if (document.getElementById("canvas")?.dataset.skin !== "cny") {
      return;
    }
    const fillSpan = () => {
      const idx = levels.indexOf(thinkLevel);
      if (idx <= 0) {
        return 0.03;
      }
      const thumbX = 11 + (track.clientWidth - 22) * idx / (levels.length - 1);
      return Math.max(0.03, (thumbX - 26) / track.clientWidth);
    };
    trackFx = createFireworks(track, {
      className: "skin-fx skin-fx--track",
      paletteVars: ["--warning", "--accent"],
      pad: 11,
      clamp: true,
      trail: 0.22,
      maxRockets: () => Math.round(14 * fillSpan()),
      minGap: 24,
      hot: true,
      fill: fillSpan,
      rocketSize: 1.1,
      first: 300,
      launch: [450, 1000],
      count: [8, 12],
      speed: [10, 24],
      target: [0.25, 0.55],
      gravity: 12,
      size: [0.5, 1.1],
      ttl: [0.5, 1.0],
    });
  };
  const trackFxGate = new MutationObserver(() => {
    if (menu.hidden || thinkView.hidden) {
      stopTrackFx();
    } else {
      startTrackFx();
    }
  });
  trackFxGate.observe(menu, {attributes: true, attributeFilter: ["hidden"]});
  trackFxGate.observe(thinkView, {attributes: true, attributeFilter: ["hidden"]});

  const chooseThink = (level) => {
    if (level === thinkLevel) {
      return;
    }
    thinkLevel = level;
    writeStorage(STORAGE_KEYS.thinkLevel, level);
    paintThink();
    const idx = levels.indexOf(level);
    if (idx > 0 && levels.length > 1) {
      trackFx?.celebrate(idx / (levels.length - 1));
    }
  };

  const levelText = (level) => {
    if (level === "off") {
      return levels.length === 1 ? copy.chat.thinkEffort.noThink : copy.chat.thinkEffort.levels.off;
    }
    if (levels.length === 2 && level === "medium") {
      return copy.chat.thinkEffort.on;
    }
    return copy.chat.thinkEffort.levels[level];
  };

  const paintThink = () => {
    const idx = levels.indexOf(thinkLevel);
    const pos = stopPos(idx);
    fill.style.width = pos;
    thumb.style.left = pos;
    const [name, desc] = levelText(thinkLevel);
    lvlLabel.textContent = name;
    lvlDesc.textContent = desc;
    badge.textContent = idx <= 0 ? "None" : (levels.length === 2 ? "On" : THINK_BADGE[thinkLevel]);
    badge.dataset.off = idx <= 0 ? "true" : "false";
    for (const stop of stops.children) {
      stop.dataset.on = stop.dataset.level === thinkLevel ? "true" : "false";
    }
    ticks.forEach((tick, i) => {
      tick.dataset.reached = i <= idx ? "true" : "false";
    });
  };

  const refreshThinkLevels = () => {
    const caps = modelCaps.get(value) ?? {reasoning: true, reasoningLevels: true};
    levels = !caps.reasoning ? ["off"] : caps.reasoningLevels ? [...THINK_LEVELS] : ["off", "medium"];
    if (!levels.includes(thinkLevel)) {
      thinkLevel = thinkLevel !== "off" && levels.length > 1 ? "medium" : "off";
    }
    for (const stale of ticks) {
      stale.remove();
    }
    ticks = levels.map((level, i) => {
      const tick = document.createElement("span");
      tick.className = "think-tick";
      tick.style.left = stopPos(i);
      track.insertBefore(tick, thumb);
      return tick;
    });
    stops.replaceChildren(...levels.map((level, i) => {
      const stop = document.createElement("span");
      stop.dataset.level = level;
      stop.style.left = stopPos(i);
      stop.textContent = levelText(level)[0];
      stop.addEventListener("click", () => chooseThink(level));
      return stop;
    }));
    paintThink();
  };
  refreshThinkLevels();

  let dragging = false;
  const seek = (clientX) => {
    const rect = track.getBoundingClientRect();
    const usable = rect.width - 22;
    const ratio = Math.min(1, Math.max(0, (clientX - rect.left - 11) / usable));
    chooseThink(levels[Math.round(ratio * (levels.length - 1))]);
  };
  track.addEventListener("pointerdown", (event) => {
    dragging = true;
    track.setPointerCapture(event.pointerId);
    seek(event.clientX);
  });
  track.addEventListener("pointermove", (event) => {
    if (dragging) {
      seek(event.clientX);
    }
  });
  track.addEventListener("pointerup", () => {
    dragging = false;
  });

  const control = mountMenu({
    chip, menu,
    onOpen: () => {
      refreshThinkLevels();
      swapView("think");
      onOtherOpen?.();
      onOpen?.();
    },
  });

  const choose = (next, nextLabel) => {
    value = next;
    currentLabel = nextLabel;
    label.textContent = nextLabel;
    writeStorage(STORAGE_KEYS.model, next);
    selectRow(list, value);
    refreshThinkLevels();
    control.close();
    onChange?.();
  };

  return {
    chip,
    menu,
    close: () => control.close(),
    value: () => value,
    thinkState: () => {
      const idx = levels.indexOf(thinkLevel);
      if (idx <= 0) {
        return {think: false, thinkingLevel: null};
      }
      return levels.length === 2
        ? {think: true, thinkingLevel: null}
        : {think: true, thinkingLevel: thinkLevel};
    },
    hasModels: () => hasModels,
    contextLimit: () => (value && modelLimits.get(value)) || fallbackLimit,
    applyModels(models) {
      const usable = models.filter((model) => model.available);
      hasModels = usable.length > 0;
      chip.disabled = !hasModels;
      modelLimits = new Map(usable.map((model) => [model.name, effectiveContextLimit(model)]));
      modelCaps = new Map(usable.map((model) => [model.name, {
        reasoning: model.reasoning !== false,
        reasoningLevels: model.reasoningLevels === true,
      }]));
      fallbackLimit = Math.max(0, ...modelLimits.values());
      if (!hasModels) {
        label.textContent = copy.chat.noModels;
        onChange?.();
        return;
      }

      const saved = readStorage(STORAGE_KEYS.model, "");
      if (usable.some((model) => model.name === saved)) {
        value = saved;
      }

      const rows = usable.map((model) => {
        const parsed = parseModelName(model.name);
        const backend = beautifyProvider(model.provider);
        const row = createListItem({
          label: parsed.displayName,
          detail: backend,
          lead: createProviderIcon({provider: parsed.provider}),
          active: model.name === value,
          onClick: () => choose(model.name, parsed.displayName),
        });
        row.dataset.value = model.name;
        return row;
      });

      list.replaceChildren(
        createListItem({
          label: copy.chat.runtimeDefault,
          active: value === "",
          onClick: () => choose("", copy.chat.runtimeDefault, null),
        }),
        ...rows,
      );
      refreshThinkLevels();

      if (value) {
        const current = usable.find((model) => model.name === value);
        if (current) {
          currentLabel = parseModelName(current.name).displayName;
          label.textContent = currentLabel;
        }
      }
      onChange?.();
    },
  };
}

export function createPermissionPicker({onOtherOpen, onOpen} = {}) {
  let modes = fallbackModes();
  let value = readStorage(STORAGE_KEYS.permission, "read_only");
  if (!modes.some((mode) => mode.value === value)) {
    value = "read_only";
  }

  const modeInfo = (id) => modes.find((mode) => mode.value === id)
    ?? {value: id, icon: GENERIC_MODE_ICON, label: id, info: ""};

  const chip = document.createElement("button");
  chip.type = "button";
  chip.className = "btn perm-chip";
  chip.dataset.tooltip = copy.chat.permissions;

  const label = document.createElement("span");
  label.className = "perm-chip-label";
  label.textContent = modeInfo(value).label;
  chip.append(label, createIcon({name: "chevron-down"}));

  const menu = document.createElement("div");
  menu.className = "perm-menu";
  menu.hidden = true;
  const list = document.createElement("div");
  list.className = "model-menu-list";
  menu.append(list);

  const control = mountMenu({
    chip, menu,
    onOpen: () => {
      onOtherOpen?.();
      onOpen?.();
    },
  });

  const choose = (next) => {
    value = next;
    label.textContent = modeInfo(next).label;
    writeStorage(STORAGE_KEYS.permission, next);
    selectRow(list, value);
    control.close();
  };

  const render = () => {
    list.replaceChildren(
      ...modes.map((mode) => {
        const row = document.createElement("div");
        row.className = "list-item perm-item";
        row.setAttribute("role", "treeitem");
        row.setAttribute("tabindex", "0");
        row.setAttribute("aria-selected", mode.value === value ? "true" : "false");
        row.dataset.value = mode.value;

        row.append(createIcon({name: mode.icon}));
        const text = document.createElement("div");
        text.className = "perm-item-text";
        const name = document.createElement("span");
        name.className = "list-item-label";
        name.textContent = mode.label;
        const info = document.createElement("span");
        info.className = "perm-item-info";
        info.textContent = mode.info;
        text.append(name, info);
        row.append(text);
        row.addEventListener("click", () => choose(mode.value));
        return row;
      }),
    );
    label.textContent = modeInfo(value).label;
  };
  render();

  return {
    chip,
    menu,
    close: () => control.close(),
    value: () => value,
    applyModes(entries) {
      if (!Array.isArray(entries) || entries.length === 0) {
        return;
      }

      modes = entries.map((entry) => ({
        value: entry.id,
        icon: MODE_ICONS[entry.id] ?? GENERIC_MODE_ICON,
        label: entry.label || entry.id,
        info: entry.description ?? "",
      }));

      if (!modes.some((mode) => mode.value === value)) {
        value = modes.some((mode) => mode.value === "read_only")
          ? "read_only"
          : modes[0].value;
        writeStorage(STORAGE_KEYS.permission, value);
      }

      render();
    },
  };
}
