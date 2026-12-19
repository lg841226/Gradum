import {createButton, createIconButton} from "../ui/components/button.js";
import {createIcon} from "../ui/components/icon.js";
import {copy} from "../ui/copy.js";
import {isFloatLayout} from "./floatPanels.js";
import {SLOT_ICONS, slotEffectiveOpen, SLOTS} from "./slots.js";

export function mountMenubar(store, {
  canvas,
  panelMenus = [],
  onToggleSplit,
  onToggleSettings,
}) {
  const bar = document.createElement("nav");
  bar.className = "menubar";

  const views = [...panelMenus].sort((left, right) => left.order - right.order);

  const viewsGroup = document.createElement("div");
  viewsGroup.className = "menubar-group menubar-views";

  const items = views.map((view) => {
    const button = createButton({
      label: view.label,
      icon: view.icon,
      variant: "menu",
      onClick: () => {
        store.setState(view.select(store.getState()));
        closeNav();
      },
    });
    underlineMnemonic(button, view.mnemonic);
    viewsGroup.appendChild(button);
    return {name: view.name, button, modes: view.modes, pressed: view.pressed};
  });

  const closeNav = () => bar.classList.remove("nav-open");

  const navToggle = createIconButton({
    icon: "menu",
    tooltip: "Menu",
    onClick: () => bar.classList.toggle("nav-open"),
  });
  navToggle.classList.add("menubar-nav-toggle");
  document.addEventListener("click", (event) => {
    if (bar.classList.contains("nav-open") && !bar.contains(event.target)) closeNav();
  });

  const agentWidget = document.createElement("div");
  agentWidget.className = "run-widget agent-widget";

  const agentRepo = document.createElement("span");
  agentRepo.className = "agent-widget-repo";

  const agentSep = document.createElement("span");
  agentSep.className = "agent-widget-sep";
  agentSep.append(createIcon({name: "chevrons"}));

  const agentMark = document.createElement("span");
  agentMark.className = "agent-widget-mark";

  const agentName = document.createElement("span");
  agentName.className = "agent-widget-name";

  agentWidget.append(agentRepo, agentSep, agentMark, agentName);

  const splitButton = createIconButton({
    icon: "split",
    tooltip: copy.tooltip.split,
    onClick: () => onToggleSplit?.("right"),
  });
  splitButton.hidden = isFloatLayout();

  const splitDownButton = createIconButton({
    icon: "split-down",
    tooltip: copy.tooltip.splitDown,
    onClick: () => onToggleSplit?.("down"),
  });
  splitDownButton.hidden = isFloatLayout();

  const slotButtons = SLOTS.map((slot) => {
    const button = createIconButton({
      icon: SLOT_ICONS[slot.id],
      tooltip: copy.tooltip[`slot${slot.id[0].toUpperCase()}${slot.id.slice(1)}`],
      onClick: () => store.setState({
        [slot.openKey]: store.getState()[slot.openKey] !== true,
      }),
    });
    return {slot, button};
  });

  const slotGroup = document.createElement("div");
  slotGroup.className = "menubar-group menubar-slots";
  slotGroup.append(...slotButtons.map((entry) => entry.button));

  const leftGroup = document.createElement("div");
  leftGroup.className = "menubar-group menubar-left";
  leftGroup.append(slotGroup, viewsGroup);

  const settingsButton = createIconButton({
    icon: "settings",
    tooltip: copy.tooltip.settings,
    onClick: () => onToggleSettings?.(),
  });

  const rightGroup = document.createElement("div");
  rightGroup.className = "menubar-group menubar-right";
  rightGroup.append(splitButton, splitDownButton, settingsButton);

  bar.append(navToggle, leftGroup, agentWidget, rightGroup);
  canvas.appendChild(bar);

  let agentBusyShown = false;
  let markTimer = null;

  let measured = false;
  let measuredScale = "";
  let entryWidths = [];
  let entryGap = 0;

  // Read with every entry still unfolded, so the numbers are their natural
  // size. The entries never shrink: the stylesheet holds them at their content
  // width, so nothing is squeezed while this runs.
  function measure() {
    bar.classList.add("is-measuring");
    entryWidths = items.map((item) => item.button.hidden ? 0 : item.button.offsetWidth);
    bar.classList.remove("is-measuring");

    entryGap = parseFloat(getComputedStyle(viewsGroup).columnGap) || 0;
    items.forEach((item, index) => {
      if (!item.button.hidden) {
        item.button.style.setProperty("--menu-entry-width", `${entryWidths[index]}px`);
      }
    });
    measured = true;
  }

  function layout() {
    const room = leftGroup.clientWidth;
    let used = 0;
    let folding = false;

    const folded = items.map((item, index) => {
      if (item.button.hidden) {
        return false;
      }
      const cost = entryWidths[index] + (index > 0 ? entryGap : 0);
      const shouldFold = !folding && index > 0 && used + cost > room;
      if (shouldFold) {
        folding = true;
      }
      if (!folding) {
        used += cost;
      }
      return shouldFold;
    });
    items.forEach((item, index) => item.button.classList.toggle("is-folded", folded[index]));
  }

  const render = (state) => {
    for (const item of items) {
      item.button.hidden = !item.modes.includes("agent");
      const pressed = (item.pressed ? item.pressed(state) : false) && !item.button.hidden;
      item.button.setAttribute("aria-pressed", pressed ? "true" : "false");
    }

    const splittable = state.chatSplittable === true;
    const splitOn = state.chatSplit === true;
    const splitDir = state.chatSplitDirection === "down" ? "down" : "right";
    splitButton.disabled = !splittable;
    splitDownButton.disabled = !splittable;
    setToggle(
      splitButton,
      splitOn && splitDir === "right",
      splitOn && splitDir === "right" ? copy.tooltip.unsplit : copy.tooltip.split,
    );
    setToggle(
      splitDownButton,
      splitOn && splitDir === "down",
      splitOn && splitDir === "down" ? copy.tooltip.unsplit : copy.tooltip.splitDown,
    );

    const repo = state.projectRoot ? basename(state.projectRoot) : "";
    if (agentRepo.textContent !== repo) {
      agentRepo.textContent = repo;
    }
    agentRepo.hidden = !repo;
    agentSep.hidden = !repo;

    const busy = state.chatBusy === true;
    if (busy !== agentBusyShown) {
      agentBusyShown = busy;
      clearTimeout(markTimer);
      if (busy) {
        agentMark.classList.remove("is-done", "is-leaving");
        agentMark.classList.add("is-busy");
        agentMark.replaceChildren(createIcon({name: "spinner"}));
      } else {
        agentMark.classList.remove("is-busy");
        agentMark.classList.add("is-done");
        agentMark.replaceChildren(createIcon({name: "check"}));
        markTimer = setTimeout(() => {
          agentMark.classList.add("is-leaving");
          markTimer = setTimeout(() => {
            agentMark.classList.remove("is-done", "is-leaving");
            agentMark.replaceChildren();
          }, 180);
        }, 2400);
      }
    }

    const session = (state.sessions ?? []).find((item) => item.id === state.activeSession);
    const sessionLabel = session?.title ?? copy.agent.untitled;
    if (agentName.textContent !== sessionLabel) {
      agentName.textContent = sessionLabel;
    }

    for (const {slot, button} of slotButtons) {
      setToggle(
        button,
        slotEffectiveOpen(state, slot),
        copy.tooltip[`slot${slot.id[0].toUpperCase()}${slot.id.slice(1)}`],
      );
    }

    const scaleKey = `${state.uiScale ?? 1}:${state.uiFontSize ?? 14}`;
    if (scaleKey !== measuredScale) {
      if (measured) {
        for (const item of items) {
          item.button.classList.remove("is-folded");
          item.button.style.removeProperty("--menu-entry-width");
        }
      }
      measure();
      measuredScale = scaleKey;
    }
    layout();
  };

  store.subscribe(render);
  render(store.getState());

  new ResizeObserver(layout).observe(bar);

  return {bar};
}

// A toggle button's pressed look and its tooltip move together, and the tooltip
// is only rewritten when it actually changes, so the pointer sitting on the
// button is not disturbed by a render that did not touch it.
function setToggle(button, pressed, tooltip) {
  button.setAttribute("aria-pressed", pressed ? "true" : "false");
  if (button.dataset.tooltip !== tooltip) {
    button.dataset.tooltip = tooltip;
    button.setAttribute("aria-label", tooltip);
  }
}

function underlineMnemonic(button, index) {
  const span = button.querySelector("span");
  const text = span.textContent;
  const mark = document.createElement("span");

  mark.className = "mnemonic";
  mark.textContent = text.slice(index, index + 1);
  span.replaceChildren(text.slice(0, index), mark, text.slice(index + 1));
}

function basename(path) {
  return path.split("/").filter(Boolean).pop() ?? path;
}
