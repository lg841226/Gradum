import {pair} from "../data/skillsApi.js";
import {createIcon} from "../ui/components/icon.js";
import {createUnlock} from "../ui/components/unlock.js";
import {notify} from "./notifications.js";
import {copy} from "../ui/copy.js";

const mobileItems = [];
const stripChips = new Map();

let strip = null;

// Mobile status API. Entries affect the compact strip only; the desktop
// bar keeps mounting its full items as before. Contract for registrants:
// - {id, order, compact, onSelect?}: sorted by order, every entry with a
//   non-null compact renders, one chip each.
// - compact() must be an idempotent pure read returning {icon, text} or
//   null when there is nothing to show. The icon is mandatory — a bare
//   number tells nobody what it counts — and text stays plain, <=8 chars.
// - onSelect is the chip's only gesture; omit it for read-only numbers.
// - providers call refreshStatusMobile() whenever their data changes.
export function registerStatusItem(entry) {
  mobileItems.push(entry);
  mobileItems.sort((a, b) => a.order - b.order);
  refreshStatusMobile();
}

export function refreshStatusMobile() {
  if (!strip) {
    return;
  }
  for (const item of mobileItems) {
    const compact = item.compact ? item.compact() : null;
    let chip = stripChips.get(item.id);
    if (!chip) {
      const text = document.createElement("span");
      const root = document.createElement(item.onSelect ? "button" : "span");
      if (item.onSelect) {
        root.type = "button";
        root.addEventListener("click", () => item.onSelect());
      }
      root.className = "statusbar-strip-item";
      chip = {root, text, icon: null};
      stripChips.set(item.id, chip);
      strip.appendChild(root);
    }
    if (compact) {
      if (chip.icon !== compact.icon) {
        chip.icon = compact.icon;
        chip.root.replaceChildren(createIcon({name: compact.icon}), chip.text);
      }
      const label = compact.text ?? "";
      if (chip.text.textContent !== label) {
        chip.text.textContent = label;
      }
    }
    chip.root.hidden = compact === null;
  }
}

function splitPath(path) {
  if (!path) {
    return [];
  }
  const parts = path.startsWith("/") ? ["/"] : [];
  for (const part of path.split(/[\\/]+/)) {
    if (part) {
      parts.push(part);
    }
  }
  return parts;
}

export function mountStatusBar(store, {canvas, scope = null, sessionRemaining = null}) {
  const bar = document.createElement("footer");
  bar.className = "statusbar";
  bar.setAttribute("aria-label", copy.statusBar.label);

  strip = document.createElement("div");
  strip.className = "statusbar-strip";
  bar.appendChild(strip);

  const home = document.documentElement.dataset.home || "";
  const shorten = (path) =>
    home && path.startsWith(home) ? `~${path.slice(home.length)}` : path;
  const expand = (path) =>
    path === "~" || path.startsWith("~/")
      ? home + path.slice(1)
      : path;

  const rootInput = document.createElement("input");
  rootInput.className = "text-field statusbar-root";
  rootInput.spellcheck = false;

  rootInput.placeholder = copy.statusBar.projectRoot;
  rootInput.addEventListener("change", () => {
    store.setState({projectRoot: expand(rootInput.value.trim())});
  });

  const pathDisplay = document.createElement("span");
  pathDisplay.className = "statusbar-path";
  pathDisplay.setAttribute("aria-hidden", "true");

  const rootField = document.createElement("div");
  rootField.className = "statusbar-path-field";
  rootField.append(rootInput, pathDisplay);

  let pathShown = null;

  const renderPath = (path) => {
    if (pathShown === path) {
      return;
    }
    pathShown = path;
    const nodes = [];
    for (const [index, part] of splitPath(path).entries()) {
      if (index > 0) {
        nodes.push(createIcon({name: "chevron-right", size: 14}));
      }
      const segment = document.createElement("span");
      segment.className = "statusbar-path-segment";
      segment.textContent = part;
      nodes.push(segment);
    }
    pathDisplay.replaceChildren(...nodes);
  };

  const left = document.createElement("div");
  left.className = "statusbar-left";
  left.append(rootField);

  const right = document.createElement("div");
  right.className = "statusbar-right";

  bar.append(left, right);
  canvas.appendChild(bar);

  const lock = document.createElement("button");
  lock.type = "button";
  lock.className = "statusbar-item statusbar-session";
  left.prepend(lock);

  const unlock = createUnlock({
    container: canvas,
    onToken: (token) => {
      location.assign(`/skills/editor?token=${encodeURIComponent(token)}`);
    },
    onCode: (code) => {
      pair(code).then((ok) => {
        if (ok) {
          location.assign(location.pathname);
          return;
        }
        unlock.show(copy.unlock.codeInvalid, "code");
      }).catch(() => {
        unlock.show(copy.unlock.codeInvalid, "code");
      });
    },
  });

  const sessionLabel = document.createElement("span");
  lock.replaceChildren(
    createIcon({name: scope === "remote" ? "webServer" : "desktop"}),
    sessionLabel,
  );

  const deadline = sessionRemaining === null
    ? null : Date.now() + sessionRemaining * 1000;
  let shownLabel = null;
  let sessionShown = null;
  let ended = false;
  let warned = false;

  const secondsLeft = () =>
    deadline === null ? null : Math.max(0, Math.ceil((deadline - Date.now()) / 1000));

  const formatLeft = (seconds) => {
    const pad = (value) => String(value).padStart(2, "0");
    const hours = Math.floor(seconds / 3600);
    const minutes = Math.floor((seconds % 3600) / 60);
    return hours > 0 ? `${hours}:${pad(minutes)}:${pad(seconds % 60)}` : `${minutes}:${pad(seconds % 60)}`;
  };

  const renderSession = (state) => {
    const seconds = secondsLeft();
    const label = !state.authed
      ? copy.statusBar.locked
      : seconds === null ? "" : formatLeft(seconds);
    if (shownLabel !== label) {
      shownLabel = label;
      sessionLabel.textContent = label;
    }
    const signature = `${state.authed}:${label}`;
    if (sessionShown !== signature) {
      sessionShown = signature;
      refreshStatusMobile();
    }
    const tip = !state.authed
      ? copy.statusBar.sessionLockedTip
      : seconds !== null
        ? copy.statusBar.sessionTip(formatLeft(seconds))
        : copy.statusBar.sessionOpenTip;
    if (lock.dataset.tooltip !== tip) {
      lock.dataset.tooltip = tip;
      lock.setAttribute("aria-label", tip);
    }
    if (state.authed && !warned && seconds !== null && seconds > 0 && seconds <= 60) {
      warned = true;
      notify({
        severity: "warning",
        title: copy.notification.sessionExpiringTitle,
        body: copy.notification.sessionExpiring(formatLeft(seconds)),
        source: copy.notification.sourceWorkspace,
      });
    }
    if (state.authed && seconds === 0 && !ended) {
      ended = true;
      if (document.documentElement.dataset.offline !== "true") {
        location.reload();
      }
    }
  };

  lock.addEventListener("click", () => {
    if (!store.getState().authed) {
      unlock.show();
    }
  });

  store.subscribe(renderSession);
  renderSession(store.getState());

  registerStatusItem({
    id: "session",
    order: 1,
    compact: () => {
      const state = store.getState();
      const seconds = secondsLeft();
      if (state.authed && seconds === null) {
        return null;
      }
      return {
        icon: scope === "remote" ? "webServer" : "desktop",
        text: !state.authed ? copy.statusBar.locked : formatLeft(seconds),
      };
    },
    onSelect: () => {
      if (!store.getState().authed) {
        unlock.show();
      }
    },
  });

  if (deadline !== null) {
    setInterval(() => renderSession(store.getState()), 1000);
    document.addEventListener("visibilitychange", () => {
      if (!document.hidden) {
        renderSession(store.getState());
      }
    });
  }

  if (document.documentElement.getAttribute("data-reader") === "invalid") {
    unlock.show(copy.unlock.invalid, "token");
  }

  const fileLock = document.createElement("button");
  fileLock.type = "button";
  fileLock.className = "statusbar-item statusbar-lock";
  right.appendChild(fileLock);

  let fileLockShown = null;

  const renderFileLock = (state) => {
    fileLock.hidden = !state.authed;
    const locked = Boolean(state.reader);
    const signature = `${state.authed}:${locked}`;
    if (fileLockShown !== signature) {
      fileLockShown = signature;
      refreshStatusMobile();
    }
    const tip = locked ? copy.statusBar.lockedTip : copy.statusBar.unlockedTip;
    if (fileLock.dataset.tooltip !== tip) {
      fileLock.dataset.tooltip = tip;
      fileLock.setAttribute("aria-label", tip);
      fileLock.replaceChildren(createIcon({name: locked ? "locked" : "unlocked"}));
    }
  };

  fileLock.addEventListener("click", () => {
    const state = store.getState();
    if (state.authed) {
      store.setState({reader: !state.reader});
    }
  });

  store.subscribe(renderFileLock);
  renderFileLock(store.getState());

  registerStatusItem({
    id: "lock",
    order: 2,
    compact: () => {
      const state = store.getState();
      if (!state.authed) {
        return null;
      }
      return {icon: state.reader ? "locked" : "unlocked"};
    },
    onSelect: () => {
      const state = store.getState();
      if (state.authed) {
        store.setState({reader: !state.reader});
      }
    },
  });

  const render = (state) => {
    if (rootInput.value !== shorten(state.projectRoot) && document.activeElement !== rootInput) {
      rootInput.value = shorten(state.projectRoot);
    }
    renderPath(shorten(state.projectRoot));
  };

  store.subscribe(render);
  render(store.getState());
  return {container: bar, right};
}
