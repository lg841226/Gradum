import {listModels, listModes, listSessions, sessionState, deleteSession} from "../../data/legatusApi.js";
import {STORAGE_KEYS} from "../../core/storageKeys.js";
import {readJsonStorage, readStorage, writeStorage} from "../../core/storage.js";
import {copy} from "../../ui/copy.js";
import {createIconButton} from "../../ui/components/button.js";
import {createTabStrip, renderTabStrip} from "../../ui/components/tab.js";
import {createChat} from "../chat/index.js";
import {createComposer} from "./composer.js";
import {createModelPicker, createPermissionPicker} from "./pickers.js";
import {createStreamController, readRunId} from "./stream.js";
import {notify} from "../notifications.js";
import {isFloatLayout} from "../floatPanels.js";
import {isDragging} from "../splitter.js";
import {createSplitLayout} from "../splitLayout.js";
import {filesVisible, toggleFilesPatch} from "../slots.js";

function newSessionId() {
  if (typeof crypto.randomUUID === "function") {
    return crypto.randomUUID();
  }
  return `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;
}

export function mountAssistant(store, {panel, onOpenFile}) {
  const makePane = (name) => {
    const pane = document.createElement("div");
    pane.className = "chat-pane";
    pane.dataset.pane = name;
    const strip = createTabStrip();
    pane.append(strip);
    return {pane, strip};
  };
  const left = makePane("left");
  const right = makePane("right");
  const columns = document.createElement("div");
  columns.className = "chat-columns";

  const split = createSplitLayout(store, {
    container: columns,
    panes: [left.pane, right.pane],
    keys: {direction: "chatSplitDirection", ratio: "chatSplitRatio"},
    isShown: splitShown,
  });
  const {divider} = split;

  const vault = document.createElement("div");
  vault.hidden = true;

  columns.append(left.pane, divider, right.pane, vault);

  const makeUi = () => {
    const ui = {};
    let modelPicker;
    let permissionPicker;

    const closePickers = () => {
      modelPicker?.close();
      permissionPicker?.close();
    };

    const toggleAttach = () => {
      closePickers();
      store.setState(toggleFilesPatch(store.getState()));
    };
    modelPicker = createModelPicker({
      onOtherOpen: closePickers,
      onOpen: () => refreshCatalog(),
      onChange: () => syncContextUsage(ui),
    });
    permissionPicker = createPermissionPicker({onOtherOpen: closePickers, onOpen: () => refreshCatalog()});
    ui.modelPicker = modelPicker;
    ui.permissionPicker = permissionPicker;
    ui.composer = createComposer({
      chips: [modelPicker.chip, permissionPicker.chip],
      menus: [modelPicker.menu, permissionPicker.menu],
      onAttach: toggleAttach,
      onSend: () => send(ui),
      onStop: () => tabs.get(paneTabId(ui))?.stream.stop(),
      onChange: () => saveDraft(ui),
    });

    ui.composer.askBar = document.createElement("div");
    ui.composer.askBar.className = "ask-bar";
    const syncAskBar = () => {
      const bottom = ui.composer.root.offsetHeight + 16;
      ui.composer.askBar.style.setProperty("--ask-bar-bottom", `${bottom}px`);
      const rise = Math.max(0, ui.composer.askBar.offsetHeight - 24);
      ui.composer.root.style.setProperty("--ask-rise", `${rise}px`);
    };

    const askBarObserver = new ResizeObserver(syncAskBar);
    askBarObserver.observe(ui.composer.root);
    askBarObserver.observe(ui.composer.askBar);
    return ui;
  };

  let wired = false;
  const tabs = new Map();
  let lastRoot = readStorage(STORAGE_KEYS.projectRoot, "");
  let sessionRequest = 0;

  const ui = makeUi();
  const splitUi = makeUi();
  const composer = ui.composer;

  const workspace = {left: null, right: null, focused: "left"};
  const SIDES = ["left", "right"];
  const paneScroll = {left: true, right: true};
  let chatBusy = null;
  let chatSplittableShown = null;

  function activeId() {
    return workspace[workspace.focused] ?? workspace.left;
  }

  function sideOf(forUi) {
    return forUi === splitUi ? "right" : "left";
  }

  function paneTabId(forUi) {
    return workspace[sideOf(forUi)];
  }

  window.testAsk = (variant = "choices") => {
    const tab = tabs.get(activeId());
    if (!tab) {
      return;
    }
    const data = variant === "input"
      ? {
        demo: true,
        details: "Which environment should the skill target before it runs?",
        input: {},
      }
      : {
        demo: true,
        details: "Legatus wants to edit skills/HelloSkill.kt outside the project root.",
        choices: [
          {semantics: "reject"},
          {semantics: "allow_once"},
          {semantics: "allow_always"},
        ],
      };
    tab.chat.handleEvent({type: "ask_interaction", data});
  };

  const draftKey = (sessionId) => `gradum.draft.${sessionId}`;

  function saveDraft(forUi) {
    const sessionId = paneTabId(forUi);
    if (!sessionId) {
      return;
    }
    const saved = forUi.composer.serialize();
    if (saved === null) {
      sessionStorage.removeItem(draftKey(sessionId));
      return;
    }
    sessionStorage.setItem(draftKey(sessionId), JSON.stringify(saved));
  }

  function readDraft(sessionId) {
    const raw = sessionStorage.getItem(draftKey(sessionId));
    if (!raw) {
      return null;
    }
    try {
      const parsed = JSON.parse(raw);
      return Array.isArray(parsed) ? parsed : null;
    } catch (_error) {
      return null;
    }
  }

  function applyDraft(tab) {
    const saved = readDraft(tab.id);
    if (!saved) {
      return;
    }

    const side = workspace.left === tab.id
      ? "left"
      : workspace.right === tab.id ? "right" : null;
    if (!side) {
      return;
    }

    const forUi = side === "left" ? ui : splitUi;
    if (forUi.composer.text().trim()) {
      return;
    }

    forUi.composer.restore(saved);
  }

  function detach(id) {
    for (const side of SIDES) {
      if (workspace[side] === id) {
        workspace[side] = null;
      }
    }
  }

  function attach(side, id) {
    detach(id);
    workspace[side] = id;
  }

  function seedRoot() {
    const {projectRoot} = store.getState();
    if (projectRoot) {
      return;
    }

    const defaultRoot = document.documentElement.dataset.defaultRoot || "";
    if (!defaultRoot) {
      return;
    }

    lastRoot = defaultRoot;
    writeStorage(STORAGE_KEYS.projectRoot, defaultRoot);
    store.setState({projectRoot: defaultRoot});
  }

  async function refreshSessions() {
    const {projectRoot} = store.getState();
    const request = ++sessionRequest;

    if (!projectRoot) {
      if (request === sessionRequest) {
        store.setState({sessions: []});
      }
      return;
    }

    let sessions;
    try {
      sessions = await listSessions(projectRoot);
    } catch (_error) {
      return;
    }
    if (request !== sessionRequest) {
      return;
    }

    const known = new Map(
      (store.getState().sessions ?? []).map((item) => [item.id, usableTitle(item.title)]),
    );
    store.setState({
      sessions: sessions.map((item) => ({
        ...item,
        title: known.get(item.id) ?? usableTitle(item.title) ?? "",
      })),
    });
  }

  function persistTabs() {
    const ids = [...tabs.values()].filter((tab) => !tab.fresh).map((tab) => tab.id);
    writeStorage(
      STORAGE_KEYS.chatTabs,
      JSON.stringify({
        tabs: ids,
        active: activeId(),
        left: workspace.left,
        right: workspace.right,
        focused: workspace.focused,
      }),
    );
  }

  function splitShown(state) {
    return Boolean(state.chatSplit) && !isFloatLayout() && tabs.size >= 2;
  }

  function restoreOwnership(saved) {
    const payload = saved && typeof saved === "object" ? saved : {};
    const liveId = (value) => typeof value === "string" && tabs.has(value);
    const leftOk = payload.left === null || liveId(payload.left);
    const rightOk = payload.right === null || liveId(payload.right);
    const focusedOk = payload.focused === "left" || payload.focused === "right";
    const distinct = payload.left !== payload.right || payload.left === null;

    if (!leftOk || !rightOk || !focusedOk || !distinct) {
      return;
    }
    workspace.left = payload.left;
    workspace.right = payload.right;
    workspace.focused = payload.focused;
  }

  function repairOwnership(splitOn) {
    for (const side of SIDES) {
      if (workspace[side] != null && !tabs.has(workspace[side])) {
        workspace[side] = null;
      }
    }

    const ids = [...tabs.keys()];
    if (ids.length === 0) {
      workspace.left = null;
      workspace.right = null;
      workspace.focused = "left";
      return;
    }

    if (workspace.right === workspace.left) {
      workspace.right = null;
    }
    if (workspace.left == null) {
      workspace.left = ids.find((id) => id !== workspace.right) ?? ids[0];
    }
    if (workspace.right === workspace.left) {
      workspace.right = null;
    }
    if (splitOn && workspace.right == null) {
      workspace.right = ids.find((id) => id !== workspace.left) ?? null;
    }
    if (workspace.focused === "right" && workspace.right == null) {
      workspace.focused = "left";
    }
  }

  function syncContextUsage(forUi) {
    const tab = tabs.get(paneTabId(forUi));
    forUi.composer.setContextUsage(tab?.contextTokens ?? 0, forUi.modelPicker.contextLimit());
  }

  function syncContextUsageForTab(tab) {
    const side = workspace.left === tab.id
      ? ui
      : workspace.right === tab.id ? splitUi : null;
    if (side) {
      syncContextUsage(side);
    }
  }

  function refreshContextUsage(tab) {
    const {projectRoot} = store.getState();
    if (!projectRoot || tabs.get(tab.id) !== tab) {
      return;
    }
    sessionState(projectRoot, tab.id)
      .then((state) => {
        if (tabs.get(tab.id) !== tab) {
          return;
        }
        tab.contextTokens = Number(state?.tokenUsage?.contextTokens) || 0;
        syncContextUsageForTab(tab);
      })
      .catch(() => {
      });
  }

  function render() {
    const state = store.getState();
    const splitOn = split.apply(state);

    repairOwnership(splitOn);

    placePanes(splitOn);
    refreshScrollState(splitOn);

    ui.composer.setStreaming(tabs.get(workspace.left)?.stream.streaming ?? false);
    const rightTab = splitOn ? tabs.get(workspace.right) : null;
    splitUi.composer.setStreaming(rightTab?.stream.streaming ?? false);

    const attachOpen = filesVisible(state);
    ui.composer.setAttachOpen(attachOpen);
    splitUi.composer.setAttachOpen(attachOpen);

    syncContextUsage(ui);
    syncContextUsage(splitUi);

    renderTabs();
    persistTabs();
    applyScrollButtons(splitOn);

    const busy = [...tabs.values()].some((tab) => tab.stream.streaming);
    if (busy !== chatBusy) {
      chatBusy = busy;
      store.setState({chatBusy: busy});
    }

    const splittable = tabs.size >= 2 && !isFloatLayout();
    if (splittable !== chatSplittableShown) {
      chatSplittableShown = splittable;
      store.setState({chatSplittable: splittable});
    }
  }

  function placePanes(splitOn) {
    const rightTab = splitOn ? tabs.get(workspace.right) : null;
    const hosts = [
      [left.pane, ui.composer, workspace.left],
      [right.pane, splitUi.composer, splitOn ? workspace.right : null],
    ];

    for (const [pane, composer, id] of hosts) {
      const tab = tabs.get(id);
      if (tab && tab.messages.parentElement !== pane) {
        pane.append(tab.messages, composer.askBar, composer.root, composer.bar);
      }
      // Request cards live in this side's own strip, never in the chip bar.
      if (tab && tab.askSlot.parentElement !== composer.askBar) {
        composer.askBar.replaceChildren(tab.askSlot);
      }
    }

    for (const tab of tabs.values()) {
      const parked = tab !== tabs.get(workspace.left) && tab !== rightTab;
      if (parked && tab.messages.parentElement !== vault) {
        vault.append(tab.messages, tab.askSlot);
      }
    }
  }

  function hostTab(side, id) {
    if (!tabs.has(id)) {
      return;
    }
    attach(side, id);

    const tab = tabs.get(id);
    if (side === workspace.focused) {
      store.setState({activeSession: tab.fresh ? null : id});
    }
    render();
    (side === "left" ? ui : splitUi).composer.focus();
  }

  function setActive(id) {
    hostTab(workspace.focused, id);
  }

  const titleLimit = 512;

  function usableTitle(value) {
    if (typeof value !== "string") {
      return null;
    }
    const title = value.trim();
    if (!title || title.length > titleLimit || title.includes("\uFFFD")) {
      return null;
    }
    return title;
  }

  function firstLineTitle(text) {
    const line = String(text).split("\n").find((part) => part.trim().length > 0);
    const trimmed = line?.trim() ?? "";
    return trimmed ? Array.from(trimmed).slice(0, 48).join("") : null;
  }

  function syncSessionTitle(id, title) {
    const sessions = store.getState().sessions ?? [];
    if (sessions.some((item) => item.id === id)) {
      if (sessions.find((item) => item.id === id).title !== title) {
        store.setState({
          sessions: sessions.map((item) => (item.id === id ? {...item, title} : item)),
        });
      }
      return;
    }
    store.setState({sessions: [...sessions, {id, title}]});
  }

  function labelFor(tab) {
    if (tab.fresh) {
      return copy.agent.untitled;
    }
    const local = usableTitle(tab.title);
    if (local && local !== tab.id) {
      return local;
    }
    const session = store.getState().sessions.find((item) => item.id === tab.id);
    const remote = usableTitle(session?.title);
    if (remote && remote !== tab.id) {
      tab.title = remote;
      return remote;
    }
    return tab.id;
  }

  let tabsSignature = null;

  function renderTabs() {
    const offline = store.getState().offline;
    const next = JSON.stringify({
      focused: workspace.focused,
      left: workspace.left,
      right: workspace.right,
      offline,
      tabs: [...tabs.values()].map((tab) => [
        tab.id,
        tab.stream.streaming,
        labelFor(tab),
      ]),
    });

    if (next === tabsSignature) {
      return;
    }

    tabsSignature = next;

    const items = [...tabs.values()].map((tab) => ({
      id: tab.id,
      label: labelFor(tab),
      icon: "session",
      variant: "file",
      dirty: tab.stream.streaming,
      offline,
      tooltip: labelFor(tab),
    }));

    for (const [side, strip] of [["left", left.strip], ["right", right.strip]]) {
      renderTabStrip(strip, items.map((item) => ({
        ...item,
        active: item.id === workspace[side],
      })), {
        onActivate: (node, id) => hostTab(side, id),
        onClose: (node, id) => closeTab(id),
        closeTooltip: copy.tooltip.closeTab,
      });
    }
  }

  function createTab({id = newSessionId(), fresh = true} = {}) {
    const messages = document.createElement("div");
    messages.className = "messages";

    const askSlot = document.createElement("div");
    askSlot.className = "ask-slot";

    const tab = {id, fresh, messages, askSlot, started: false, contextTokens: 0};

    tab.watch = new MutationObserver(() => scheduleScrollSync());
    tab.watch.observe(messages, {childList: true, subtree: true, characterData: true});
    tab.chat = createChat({messages, askSlot, onRetry: () => retryTab(tab), onOpenFile});
    tab.stream = createStreamController({
      onStart: () => render(),
      onFrame: (frame) => {
        tab.chat.handleEvent(frame);
        if (frame.type === "session_end") {
          const used = frame.data?.tokenUsage?.contextTokens;
          if (Number.isFinite(used)) {
            tab.contextTokens = used;
            syncContextUsageForTab(tab);
          }
        }
      },
      onEnd: () => {
        tab.chat.finishTurn();
        render();
        void refreshContextUsage(tab);
        void refreshSessions();
      },
      onError: (error) => {
        tab.chat.fail({message: error.message, code: "CLIENT_ERROR"});
        render();
      },
    });

    tabs.set(id, tab);
    vault.append(messages, askSlot);
    return tab;
  }

  function resumeRun(tab, messages, runId) {
    const cut = messages.map((item) => item.role).lastIndexOf("user");
    if (cut >= 0) {
      tab.chat.loadHistory(messages.slice(0, cut));
      tab.chat.beginUserTurn(messages[cut].content ?? "", Number(messages[cut].ts));
      tab.lastUser = messages[cut].content ?? "";
    } else {
      tab.chat.loadHistory(messages);
    }
    tab.started = true;
    tab.stream.resume(runId, tab.id).catch((error) => {
      if (error.status === 404 && tabs.get(tab.id) === tab) {
        tab.chat.loadHistory(messages);
      }
    });
  }

  function loadHistory(tab) {
    const {projectRoot} = store.getState();
    if (!projectRoot) {
      return;
    }
    sessionState(projectRoot, tab.id)
      .then((state) => {
        if (tabs.get(tab.id) !== tab) {
          return;
        }
        const messages = state?.messages ?? [];
        tab.contextTokens = Number(state?.tokenUsage?.contextTokens) || 0;
        syncContextUsageForTab(tab);
        const runId = readRunId(tab.id);
        if (runId && !tab.stream.streaming) {
          resumeRun(tab, messages, runId);
        } else {
          tab.chat.loadHistory(messages);
        }

        const lastUser = [...messages].reverse().find((item) => item.role === "user");
        const title = firstLineTitle(lastUser?.content ?? "");
        if (title) {
          tab.title = title;
          syncSessionTitle(tab.id, title);
          renderTabs();
        }
      })
      .catch((error) => {
        if (tabs.get(tab.id) !== tab || tab.fresh) {
          return;
        }
        if (error.status === 404) {
          notify({
            severity: "error",
            title: copy.notification.sessionDeletedTitle,
            body: copy.notification.sessionDeletedBody,
            source: copy.notification.sourceRuntime,
          });
          tab.chat.loadHistory([]);
          return;
        }
        tab.chat.notice(copy.chat.loadFailed(error.message));
      })
      .finally(() => {
        if (tabs.get(tab.id) === tab) {
          applyDraft(tab);
        }
      });
  }

  function wire() {
    if (wired) {
      return;
    }

    wired = true;

    seedRoot();
    void refreshSessions();

    const saved = readJsonStorage(STORAGE_KEYS.chatTabs, {tabs: [], active: null});
    const savedTabs = Array.isArray(saved?.tabs) ? saved.tabs : [];
    for (const id of savedTabs) {
      const tab = createTab({id, fresh: false});
      loadHistory(tab);
    }

    if (tabs.size === 0) {
      createTab();
    }

    restoreOwnership(saved);
    setActive(saved.active && tabs.has(saved.active) ? saved.active : tabs.keys().next().value);

    refreshCatalog();
  }

  let catalogRetryTimer = null;
  const CATALOG_RETRY_MS = 10_000;

  function refreshCatalog() {
    listModels()
      .then((models) => {
        ui.modelPicker.applyModels(models);
        splitUi.modelPicker.applyModels(models);
        const sendable = ui.modelPicker.hasModels();
        ui.composer.setSendEnabled(sendable);
        splitUi.composer.setSendEnabled(sendable);
        syncContextUsage(ui);
        syncContextUsage(splitUi);
        if (sendable) {
          stopCatalogRetry();
        } else {
          scheduleCatalogRetry();
        }
      })
      .catch(() => {
        scheduleCatalogRetry();
      });

    listModes()
      .then((modes) => {
        ui.permissionPicker.applyModes(modes);
        splitUi.permissionPicker.applyModes(modes);
      })
      .catch(() => {
      });
  }

  function scheduleCatalogRetry() {
    if (catalogRetryTimer) {
      return;
    }
    catalogRetryTimer = setTimeout(() => {
      catalogRetryTimer = null;
      refreshCatalog();
    }, CATALOG_RETRY_MS);
  }

  function stopCatalogRetry() {
    if (catalogRetryTimer) {
      clearTimeout(catalogRetryTimer);
      catalogRetryTimer = null;
    }
  }

  function sendText(forUi, text, {retry = false} = {}) {
    const tab = tabs.get(paneTabId(forUi));
    if (!text || !tab || tab.stream.streaming) {
      return;
    }
    const {projectRoot} = store.getState();
    if (!projectRoot) {
      tab.chat.notice(copy.chat.rootMissing);
      return;
    }
    if (!forUi.modelPicker.hasModels()) {
      tab.chat.notice(copy.chat.noModels);
      return;
    }

    const started = tab.stream.start({
      message: text,
      projectRoot,
      sessionId: tab.id,
      loadContext: true,
      model: forUi.modelPicker.value() || null,
      toolMode: forUi.permissionPicker.value(),
      ...forUi.modelPicker.thinkState(),
    });
    if (!started) {
      return;
    }

    tab.lastUser = text;
    const title = firstLineTitle(text);
    if (title) {
      tab.title = title;
      syncSessionTitle(tab.id, title);
    }
    if (retry) {
      tab.chat.discardTurn();
    } else {
      forUi.composer.clear();
    }
    tab.started = true;
    if (tab.fresh) {
      tab.fresh = false;
      if (tab.id === activeId()) {
        store.setState({activeSession: tab.id});
      }
    }
    tab.chat.beginUserTurn(text);
    render();
    forUi.composer.focus();
  }

  function send(forUi = ui) {
    sendText(forUi, forUi.composer.text());
  }

  function retryTab(tab) {
    if (!tab.lastUser || tab.stream.streaming) {
      return;
    }
    const side = workspace.left === tab.id
      ? "left"
      : workspace.right === tab.id ? "right" : null;
    if (!side) {
      return;
    }
    sendText(side === "left" ? ui : splitUi, tab.lastUser, {retry: true});
  }

  function newChat() {
    const active = tabs.get(activeId());
    if (active && active.fresh && !active.started) {
      composer.focus();
      return;
    }
    const tab = createTab();
    setActive(tab.id);
  }

  function openSession(sessionId) {
    const existing = tabs.get(sessionId);
    if (existing) {
      setActive(sessionId);
      return;
    }
    const tab = createTab({id: sessionId, fresh: false});
    tab.started = true;
    setActive(sessionId);
    loadHistory(tab);
  }

  function closeTab(id) {
    const tab = tabs.get(id);
    if (!tab) {
      return;
    }

    tab.stream.reset();
    tab.watch?.disconnect();
    tab.messages.remove();
    tabs.delete(id);
    detach(id);

    if (tabs.size === 0) {
      const fresh = createTab();
      workspace.focused = "left";
      workspace.left = fresh.id;
      workspace.right = null;
      setActive(fresh.id);
      return;
    }

    render();
    const active = tabs.get(activeId());
    store.setState({activeSession: active && !active.fresh ? activeId() : null});
  }

  async function removeSession(sessionId) {
    const {projectRoot} = store.getState();
    if (!projectRoot) {
      return;
    }
    try {
      await deleteSession(projectRoot, sessionId);
    } catch (_error) {
      return;
    }
    closeTab(sessionId);
    void refreshSessions();
  }

  store.subscribe((state) => {
    const root = state.projectRoot;
    if (root === lastRoot) {
      return;
    }
    lastRoot = root;
    writeStorage(STORAGE_KEYS.projectRoot, root);
    if (wired) {
      void refreshSessions();
    }
  });

  panel.append(columns);

  const noteFocus = (event) => {
    const side = event.target.closest?.(".chat-pane")?.dataset.pane;
    if ((side === "left" || side === "right") && side !== workspace.focused) {
      workspace.focused = side;
      render();
      const tab = tabs.get(activeId());
      store.setState({activeSession: tab && !tab.fresh ? activeId() : null});
    }
  };
  panel.addEventListener("pointerdown", noteFocus, {capture: true});
  panel.addEventListener("focusin", noteFocus, {capture: true});

  const BOTTOM_SLACK = 40;

  const isAtBottom = (el) =>
    el.scrollHeight - el.scrollTop - el.clientHeight < BOTTOM_SLACK;

  const makeScrollButton = (side) => {
    const button = createIconButton({
      icon: "scroll-down",
      tooltip: "Scroll to Bottom",
      onClick: () => {
        const tab = tabs.get(workspace[side]);
        if (!tab) {
          return;
        }
        tab.messages.scrollTo({
          top: tab.messages.scrollHeight,
          behavior: "smooth",
        });
        (side === "left" ? ui : splitUi).composer.focus();
      },
    });
    button.classList.add("composer-scroll-bottom");
    button.hidden = true;
    (side === "left" ? ui : splitUi).composer.root.append(button);
    return button;
  };

  const leftScroll = makeScrollButton("left");
  const rightScroll = makeScrollButton("right");

  function refreshScrollState(splitOn) {
    let changed = false;
    for (const side of SIDES) {
      const tab = side === "right" && !splitOn ? null : tabs.get(workspace[side]);
      const atBottom = tab ? isAtBottom(tab.messages) : true;
      if (atBottom !== paneScroll[side]) {
        paneScroll[side] = atBottom;
        changed = true;
      }
    }
    return changed;
  }

  function applyScrollButtons(splitOn) {
    leftScroll.hidden = paneScroll.left;
    rightScroll.hidden = !splitOn || paneScroll.right;
  }

  let scrollFrame = 0;

  function scheduleScrollSync() {
    if (scrollFrame) {
      return;
    }
    scrollFrame = requestAnimationFrame(() => {
      scrollFrame = 0;
      if (refreshScrollState(splitShown(store.getState()))) {
        render();
      }
    });
  }

  for (const pane of [left.pane, right.pane]) {
    pane.addEventListener("scroll", scheduleScrollSync, {passive: true, capture: true});
  }
  window.addEventListener("resize", scheduleScrollSync);

  new ResizeObserver(([entry]) => {
    const height = entry.borderBoxSize?.[0]?.blockSize ?? entry.contentRect.height;
    panel.style.setProperty("--composer-h", `${Math.ceil(height)}px`);
  }).observe(composer.root);

  store.subscribe(() => renderTabs());

  let attachSignature = filesVisible(store.getState());
  store.subscribe((state) => {
    const open = filesVisible(state);
    if (open === attachSignature) {
      return;
    }
    attachSignature = open;
    if (wired) {
      render();
    }
  });

  const splitState = store.getState();
  let splitSignature = `${Boolean(splitState.chatSplit)}/${splitState.chatSplitDirection ?? ""}`;
  let splitRatio = String(splitState.chatSplitRatio ?? 0.5);
  store.subscribe((state) => {
    const ratio = String(state.chatSplitRatio ?? 0.5);
    const ratioChanged = ratio !== splitRatio;
    splitRatio = ratio;
    if (!isDragging()) {
      columns.style.setProperty("--split-ratio", ratio);
    }

    const mode = `${Boolean(state.chatSplit)}/${state.chatSplitDirection ?? ""}`;
    if (mode !== splitSignature) {
      splitSignature = mode;
      if (wired) {
        render();
      }
      return;
    }
    if (ratioChanged && wired) {
      scheduleScrollSync();
    }
  });

  let openSignature = null;
  const renderOpen = (state) => {
    const next = String(state.chatOpen === true);
    if (next === openSignature) {
      return;
    }
    openSignature = next;

    if (state.chatOpen) {
      wire();
      scheduleScrollSync();
    }
  };

  store.subscribe(renderOpen);
  renderOpen(store.getState());

  function setSplit(on, direction) {
    store.setState({
      chatSplit: on === true,
      chatSplitDirection: direction === "down" ? "down" : "right",
    });
  }

  function toggleSplit(direction) {
    const state = store.getState();
    const dir = direction === "down" ? "down" : "right";
    const already = state.chatSplit === true && (state.chatSplitDirection ?? "right") === dir;
    setSplit(!already, dir);
  }

  return {
    newChat,
    openSession,
    removeSession,
    setSplit,
    toggleSplit,
    insertPath(path) {
      const target = workspace.focused === "right" && splitShown(store.getState())
        ? splitUi
        : ui;
      target.composer.insertPath(path);
    },
  };
}
