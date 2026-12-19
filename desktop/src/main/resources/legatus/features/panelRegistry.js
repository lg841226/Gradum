import {STATE_SCHEMA} from "../core/schema.js";
import {copy} from "../ui/copy.js";
import {createIconButton} from "../ui/components/button.js";
import {createIcon} from "../ui/components/icon.js";
import {createPanel, createPanelHeader} from "../ui/components/panel.js";
import {createSelect} from "../ui/components/select.js";
import {createTab} from "../ui/components/tab.js";
import {isFloatLayout, mountFloatPanels, onFloatChange} from "./floatPanels.js";
import {mountFileTree} from "./fileTree.js";
import {mountAssistant} from "./assistant/index.js";
import {mountRail} from "./rail.js";
import {isDragging, mountSplitters} from "./splitter.js";
import {filesVisible, SLOT_ICONS, SLOTS, viewHasContent, viewOptions} from "./slots.js";

const resolve = (value, context) => (typeof value === "function" ? value(context) : value);
const defaultOf = (key) => STATE_SCHEMA[key].default;

function createSize(key, cssVar, min, max, splitterClass) {
  return {key, cssVar, default: defaultOf(key), min, max, splitterClass};
}

function isOpen(descriptor, state) {
  const spec = descriptor.open;
  const fallback = spec.inverted ? !spec.defaultOpen : spec.defaultOpen;
  const raw = state[spec.key] ?? fallback;
  return spec.inverted ? !raw : Boolean(raw);
}

function isSlotFloating(descriptor, state, layoutFloating) {
  return layoutFloating === true || (descriptor.floatKey != null && state[descriptor.floatKey] === true);
}

function applyOpenState(descriptor, element, open, floating) {
  element.hidden = !open;
  if (descriptor.splitter) {
    descriptor.splitter.hidden = !open || floating === true;
  }
}

function applySize(canvas, descriptor, state) {
  if (isDragging()) {
    return;
  }
  const spec = descriptor.size;
  const value = state[spec.key] ?? spec.default;
  canvas.style.setProperty(spec.cssVar, `calc(${value}px * var(--ui-scale))`);
}

function createAction(spec, state) {
  const icon = resolve(spec.icon, state);
  const node = createIconButton({
    icon,
    tooltip: resolve(spec.tooltip, state),
    disabled: resolve(spec.disabled, state) === true,
    onClick: spec.onClick,
  });
  return {node, spec, icon};
}

function applyAction(handle, state) {
  const icon = resolve(handle.spec.icon, state);
  if (icon !== handle.icon) {
    handle.icon = icon;
    handle.node.replaceChildren(createIcon({name: icon}));
  }
  const tooltip = resolve(handle.spec.tooltip, state);
  if (tooltip && handle.node.dataset.tooltip !== tooltip) {
    handle.node.dataset.tooltip = tooltip;
    handle.node.setAttribute("aria-label", tooltip);
  }
  handle.node.disabled = resolve(handle.spec.disabled, state) === true;
}

function createHeader(descriptor, state) {
  const actionHandles = (descriptor.actions ?? []).map((spec) => createAction(spec, state));
  const actionNodes = actionHandles.map((handle) => handle.node);
  const header = createPanelHeader({
    title: resolve(descriptor.title, state) ?? "",
    actions: actionNodes,
  });
  const tabHandles = (descriptor.tabs ?? []).map((spec) => ({
    spec,
    node: createTab({
      label: spec.label,
      variant: "panel",
      active: resolve(spec.active, state) === true,
      onActivate: spec.onActivate,
    }),
  }));
  const spacer = header.querySelector(".spacer");
  for (const handle of tabHandles) {
    header.insertBefore(handle.node, spacer);
  }
  descriptor.element.appendChild(header);
  return {
    titleNode: header.querySelector(".panel-title"),
    actions: actionHandles,
    tabs: tabHandles,
  };
}

const VIEW_LABELS = {
  sessions: copy.rail.sessions,
  files: copy.files.title,
};

// The two slots are IDE tool windows: the left slot is the full-height left
// column, the right slot the full-height right column. Opening a slot with no
// view shows an empty panel whose centred
// "Open Tool" dropdown picks the view; once picked, the view's own panel
// (header + body) replaces the slot content outright. Slots remember their
// view: closing a slot only hides it, reopening restores the same view.
// Each view has exactly one host element, moved between slots.
function createSlots(store, {
  listDirectory,
  onPick,
  onCreateSession,
  onOpenSession,
  onDeleteSession,
}) {
  const createBody = () => {
    const body = document.createElement("div");
    body.className = "panel-body";
    return body;
  };
  const hosts = {
    sessions: createBody(),
    files: createBody(),
  };
  mountRail(store, {panel: hosts.sessions, onOpenSession, onDeleteSession});
  mountFileTree(store, {panel: hosts.files, listDirectory, onPick, visible: filesVisible});

  let canvas = null;
  const views = SLOTS.map((spec) => ({spec, nodes: null, signature: null, host: null}));

  const apply = (state) => {
    if (!canvas) {
      return;
    }
    for (const view of views) {
      const {nodes} = view;
      if (!nodes) {
        continue;
      }
      const assigned = state[view.spec.viewKey] ?? null;
      // A view that runs out of content only falls back to the empty panel;
      // the assignment survives, so the view returns when its content does.
      const active = assigned !== null && viewHasContent(state, assigned);
      nodes.empty.hidden = active;
      nodes.viewWrap.hidden = !active;
      nodes.hideWrap.hidden = active;
      // Windowed either by the per-slot toggle or by the narrow-screen rule.
      const floating = isFloatLayout() || state[view.spec.floatKey] === true;
      nodes.panel.classList.toggle("slot-float", floating);
      nodes.floatBtn.hidden = !active;
      const floatTip = floating ? copy.tooltip.dockPanel : copy.tooltip.floatPanel;
      for (const button of [nodes.floatBtn, nodes.floatEmpty]) {
        if (button.dataset.tooltip !== floatTip) {
          button.dataset.tooltip = floatTip;
          button.setAttribute("aria-label", floatTip);
        }
      }
      const creatable = active && assigned === "sessions";
      nodes.plus.hidden = !creatable;
      if (assigned) {
        const title = VIEW_LABELS[assigned];
        if (nodes.titleNode.textContent !== title) {
          nodes.titleNode.textContent = title;
        }
        if (creatable) {
          if (nodes.plus.dataset.tooltip !== copy.tooltip.newChat) {
            nodes.plus.dataset.tooltip = copy.tooltip.newChat;
            nodes.plus.setAttribute("aria-label", copy.tooltip.newChat);
          }
          nodes.plus.disabled = state.reader === true;
        }
        if (view.host !== hosts[assigned]) {
          view.host = hosts[assigned];
          nodes.viewWrap.replaceChildren(nodes.header);
          nodes.viewWrap.appendChild(hosts[assigned]);
        }
      } else {
        view.host = null;
      }

      const entries = viewOptions(state, view.spec.id);
      const signature = entries.map((e) => `${e.view}${e.enabled ? 1 : 0}`).join(",");
      const options = entries.map((e) => ({
        value: e.view,
        label: VIEW_LABELS[e.view],
        disabled: !e.enabled,
      }));
      if (signature !== view.signature) {
        view.signature = signature;
        nodes.select.setOptions(options, copy.slot.pick);
      } else {
        nodes.select.setValue(copy.slot.pick);
      }
      nodes.select.element.disabled = !entries.some((e) => e.enabled);
    }
  };

  store.subscribe(apply);

  const render = (view, panel, host) => {
    canvas = host;
    const empty = document.createElement("div");
    empty.className = "slot-empty";
    const title = document.createElement("div");
    title.className = "slot-empty-title";
    title.textContent = copy.slot[view.spec.id];
    const select = createSelect({
      label: copy.slot.pick,
      options: [],
      value: copy.slot.pick,
      portal: canvas,
      onChange: (name) => store.setState({[view.spec.viewKey]: name, [view.spec.openKey]: true}),
    });
    const head = document.createElement("div");
    head.className = "slot-empty-head";
    head.append(createIcon({name: SLOT_ICONS[view.spec.id], size: 24}), title);
    empty.append(head, select.element);

    const floatEmpty = createIconButton({
      icon: "moveToWindow",
      tooltip: copy.tooltip.floatPanel,
      onClick: () => store.setState({
        [view.spec.floatKey]: store.getState()[view.spec.floatKey] !== true,
      }),
    });

    const hideEmpty = createIconButton({
      icon: "hide",
      tooltip: copy.tooltip.hide,
      onClick: () => store.setState({[view.spec.openKey]: false}),
    });

    const hideWrap = document.createElement("div");
    hideWrap.className = "slot-empty-controls";
    hideWrap.append(floatEmpty, hideEmpty);

    const plus = createIconButton({
      icon: "plus",
      tooltip: copy.tooltip.newChat,
      onClick: () => onCreateSession?.(),
    });
    plus.hidden = true;
    const floatBtn = createIconButton({
      icon: "moveToWindow",
      tooltip: copy.tooltip.floatPanel,
      onClick: () => store.setState({
        [view.spec.floatKey]: store.getState()[view.spec.floatKey] !== true,
      }),
    });
    floatBtn.hidden = true;
    const hide = createIconButton({
      icon: "hide",
      tooltip: copy.tooltip.hide,
      onClick: () => store.setState({[view.spec.viewKey]: null}),
    });
    const header = createPanelHeader({title: "", actions: [plus, floatBtn, hide]});
    const viewWrap = document.createElement("div");
    viewWrap.className = "slot-view";

    panel.append(hideWrap, empty, viewWrap);
    view.nodes = {
      panel,
      empty,
      viewWrap,
      header,
      plus,
      floatBtn,
      floatEmpty,
      hideWrap,
      select,
      titleNode: header.querySelector(".panel-title"),
    };
    apply(store.getState());
  };

  const sides = {
    left: {
      side: "left",
      size: createSize("slotLeftWidth", "--slot-left-width", 150, 480, "splitter-slot-left"),
    },
    right: {
      side: "right",
      size: createSize("slotRightWidth", "--slot-right-width", 150, 480, "splitter-slot-right"),
    },
  };

  return views.map((view) => {
    const place = sides[view.spec.id];
    return {
      id: `slot${view.spec.id[0].toUpperCase()}${view.spec.id.slice(1)}`,
      side: place.side,
      className: `slot slot-${view.spec.id}`,
      header: false,
      size: place.size,
      floatKey: view.spec.floatKey,
      open: {
        key: view.spec.openKey,
        defaultOpen: defaultOf(view.spec.openKey),
      },
      floating: true,
      render: ({panel, canvas: host}) => render(view, panel, host),
    };
  });
}

export function mountPanelRegistry(store, {canvas, dockRow, dockMain, panels}) {
  const api = {};
  const entries = [];
  const initialState = store.getState();
  const floating = isFloatLayout();

  mountSplitters(store, {
    canvas,
    dockRow,
    panels: panels.filter((descriptor) => descriptor.size),
  });

  // The assistant island lives in the main column; the slots flank it in the row.
  const hostFor = (descriptor) => (descriptor.id === "assistant" ? dockMain : dockRow);

  for (const descriptor of panels) {
    const element = createPanel();
    element.classList.add(...descriptor.className.split(/\s+/));
    descriptor.element = element;
    hostFor(descriptor).appendChild(element);

    applyOpenState(
      descriptor, element, isOpen(descriptor, initialState),
      isSlotFloating(descriptor, initialState, floating),
    );

    const chrome = descriptor.header === false ? null : createHeader(descriptor, initialState);
    api[descriptor.id] = descriptor.render({panel: element, state: initialState, canvas}) ?? {};

    if (descriptor.size) {
      applySize(canvas, descriptor, initialState);
    }
    entries.push({descriptor, chrome});
  }

  store.subscribe((state) => {
    const floating = isFloatLayout();
    for (const {descriptor, chrome} of entries) {
      applyOpenState(
        descriptor, descriptor.element, isOpen(descriptor, state),
        isSlotFloating(descriptor, state, floating),
      );
      if (chrome) {
        const title = resolve(descriptor.title, state) ?? "";
        if (chrome.titleNode.textContent !== title) {
          chrome.titleNode.textContent = title;
        }
        for (const handle of chrome.actions) {
          applyAction(handle, state);
        }
        for (const handle of chrome.tabs) {
          handle.node.setAttribute(
            "aria-selected",
            resolve(handle.spec.active, state) === true ? "true" : "false",
          );
        }
      }
      if (descriptor.size) {
        applySize(canvas, descriptor, state);
      }
    }
  });

  mountFloatPanels(store, {
    canvas,
    panels: panels.filter((descriptor) => descriptor.floating),
  });

  onFloatChange(() => store.setState({}));

  return {
    panels,
    api,
    menus: panels.flatMap((descriptor) => descriptor.menus ?? []),
  };
}

export function createPanelRegistry({
                                      store,
                                      onCreateSession,
                                      onOpenSession,
                                      onDeleteSession,
                                      listDirectory,
                                      onPick,
                                      onOpenFile,
                                    }) {
  const slots = createSlots(store, {
    listDirectory,
    onPick,
    onCreateSession,
    onOpenSession,
    onDeleteSession,
  });

  const assistant = {
    id: "assistant",
    title: copy.control.agent,
    side: "center",
    className: "assistant",
    header: false,
    open: {
      key: "chatOpen",
      defaultOpen: defaultOf("chatOpen"),
    },
    floating: false,
    render: ({panel}) => mountAssistant(store, {panel, onOpenFile}),
  };

  return [...slots, assistant];
}
