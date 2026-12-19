// Panel slots: two IDE tool windows (left column, right column), each holding
// an open flag plus an optional view. Pure state logic, no DOM, no
// dependencies, so panelRegistry / menubar / assistant / main can all import
// it safely.

export const SLOT_VIEWS = [
  {name: "sessions", placements: ["left", "right"]},
  {name: "files", placements: ["left", "right"]},
];

export const SLOT_VIEW_NAMES = SLOT_VIEWS.map((view) => view.name);

export const SLOT_ICONS = {left: "panelLeft", right: "panelRight"};

export function viewFitsSlot(name, slotId) {
  return SLOT_VIEWS.some(
    (view) => view.name === name && view.placements.includes(slotId),
  );
}

export const SLOTS = [
  {id: "left", openKey: "slotLeftOpen", viewKey: "slotLeftView", floatKey: "slotLeftFloat"},
  {id: "right", openKey: "slotRightOpen", viewKey: "slotRightView", floatKey: "slotRightFloat"},
];

export function slotOfView(state, name) {
  return SLOTS.find((slot) => state[slot.viewKey] === name) ?? null;
}

export function viewHasContent(state, name) {
  switch (name) {
    case "sessions":
      return (state.sessions ?? []).length > 0;
    case "files":
      return state.files.length > 0;
    default:
      return true;
  }
}

export function viewOptions(state, selfId) {
  return SLOT_VIEWS.map(({name}) => {
    const holder = slotOfView(state, name);
    const free = holder === null || holder.id === selfId;
    const fits = viewFitsSlot(name, selfId);
    return {view: name, enabled: fits && free && viewHasContent(state, name)};
  });
}

export function showViewPatch(state, name) {
  if (!viewHasContent(state, name)) {
    return {};
  }
  const holder = slotOfView(state, name);
  if (holder) {
    return {[holder.openKey]: true};
  }
  const free = SLOTS.find(
    (slot) => state[slot.viewKey] == null && viewFitsSlot(name, slot.id),
  );
  return free ? {[free.viewKey]: name, [free.openKey]: true} : {};
}

export function toggleFilesPatch(state) {
  const holder = slotOfView(state, "files");
  if (holder && state[holder.openKey]) {
    return {[holder.openKey]: false};
  }
  return showViewPatch(state, "files");
}

export function filesVisible(state) {
  const holder = slotOfView(state, "files");
  return Boolean(holder && state[holder.openKey]);
}

export function slotEffectiveOpen(state, slot) {
  return state[slot.openKey] === true;
}
