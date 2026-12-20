// A theme pack = token overrides in CSS (data-skin) + optional DOM effects.
// Registering a skin here is all a new pack needs; mountSkins applies the
// dataset and runs each effect with a disposer, gated on performance mode
// and the reduced-motion preference.
export const SKINS = [
  {
    id: "cny",
    label: "Lunar New Year",
    effects: [],
  },
];

export const SKIN_IDS = ["off", ...SKINS.map((skin) => skin.id)];

export function mountSkins(store, canvas) {
  const reducedMotion = window.matchMedia?.("(prefers-reduced-motion: reduce)");
  let applied = "";
  let handles = [];

  const sync = (state) => {
    const skin = SKIN_IDS.includes(state.skin) ? state.skin : "off";
    const fx = state.performanceMode !== true && !reducedMotion?.matches;
    const key = `${skin}:${fx}`;
    if (key === applied) {
      return;
    }
    applied = key;
    if (skin === "off") {
      delete canvas.dataset.skin;
    } else {
      canvas.dataset.skin = skin;
    }
    for (const handle of handles) {
      handle.dispose();
    }
    handles = [];
    if (skin !== "off" && fx) {
      const entry = SKINS.find((candidate) => candidate.id === skin);
      for (const create of entry.effects) {
        handles.push(create(canvas));
      }
    }
  };

  store.subscribe(sync);
  sync(store.getState());
  reducedMotion?.addEventListener?.("change", () => {
    applied = "";
    sync(store.getState());
  });
}
