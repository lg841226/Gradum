import {createStore} from "./core/store.js";
import {watchConnection} from "./data/http.js";
import {fetchDirectory, fetchTree, filePaths, readFile} from "./data/workspaceApi.js";
import {mountCommands} from "./features/commands.js";
import {mountMenubar} from "./features/menubar.js";
import {mountMonitor} from "./features/monitor.js";
import {mountOffline} from "./features/offline.js";
import {mountSettings} from "./features/settings.js";
import {mountSkins} from "./features/skins/index.js";
import {mountStatusBar} from "./features/statusbar.js";
import {createPanelRegistry, mountPanelRegistry} from "./features/panelRegistry.js";
import {mountTooltip} from "./ui/components/tooltip.js";
import {createLayoutWriter, loadLayout} from "./core/persistence.js";
import {createInitialState} from "./core/schema.js";
import {createTheme} from "./core/theme.js";
import {applyCodeFontFamily, remeasureAfterFonts} from "./core/fonts.js";
import {STORAGE_KEYS} from "./core/storageKeys.js";
import {readStorage} from "./core/storage.js";

const bootUrl = new URL(location.href);

if (bootUrl.searchParams.has("token")) {
  bootUrl.searchParams.delete("token");
  history.replaceState(null, "", bootUrl);
}

const userStyles = new Map();

async function reloadUserStyles(paths, prune = false) {
  const cssPaths = paths.filter((path) => path.startsWith("ui/") && path.toLowerCase().endsWith(".css"));
  if (prune) {
    for (const [path, node] of userStyles) {
      if (!cssPaths.includes(path)) {
        node.remove();
        userStyles.delete(path);
      }
    }
  }

  await Promise.all(cssPaths.map(async (path) => {
    let node = userStyles.get(path);
    if (!node) {
      node = document.createElement("style");
      node.dataset.workspaceStyle = path;
      document.head.appendChild(node);
      userStyles.set(path, node);
    }
    try {
      const source = await readFile(path);
      if (source !== null) {
        node.textContent = source;
      }
    } catch (_error) {
    }
  }));
}

const canvas = document.getElementById("canvas");

const readerMark = document.documentElement.getAttribute("data-reader");

const layout = loadLayout();

const store = createStore({
  ...createInitialState(),
  projectRoot: readStorage(STORAGE_KEYS.projectRoot, ""),
  ...layout,
  chatOpen: true,
  authed: readerMark === null,
  reader: readerMark !== null,
});

watchConnection((reachable) => store.setState({offline: !reachable}));

store.subscribe(createLayoutWriter());

applyCodeFontFamily(canvas, store.getState());

let assistant = null;

const commands = [
  {
    id: "new-chat",
    keys: ["Mod+N"],
    enabled: ({state, isTextEntry}) => state.chatOpen && !isTextEntry,
    run: () => assistant.newChat(),
  },
];

try {
  canvas.classList.add("canvas");

  const dock = document.createElement("div");
  dock.className = "dock";
  const dockRow = document.createElement("div");
  dockRow.className = "dock-row";
  const dockMain = document.createElement("div");
  dockMain.className = "dock-main";
  dockRow.appendChild(dockMain);
  dock.appendChild(dockRow);
  canvas.appendChild(dock);

  const panels = mountPanelRegistry(store, {
    canvas,
    dockRow,
    dockMain,
    panels: createPanelRegistry({
      store,
      onCreateSession: () => assistant?.newChat(),
      onOpenSession: (id) => assistant?.openSession(id),
      onDeleteSession: (id) => assistant?.removeSession(id),
      listDirectory: (path) => fetchDirectory(store.getState().projectRoot, path),
      onPick: (path) => assistant?.insertPath(path),
      onOpenFile: (path) => assistant?.insertPath(path),
    }),
  });
  assistant = panels.api.assistant;

  const theme = createTheme(canvas);
  theme.start();

  mountSkins(store, canvas);

  mountCommands(canvas, commands, {store});

  const settings = mountSettings(store, {canvas, theme});
  mountMenubar(store, {
    canvas,
    panelMenus: panels.menus,
    onToggleSplit: (direction) => assistant?.toggleSplit(direction),
    onToggleSettings: () => settings.toggle(),
  });

  const sessionRemaining = document.documentElement.getAttribute("data-session-remaining");
  const statusBar = mountStatusBar(store, {
    canvas,
    scope: document.documentElement.getAttribute("data-session-scope"),
    sessionRemaining: sessionRemaining === null ? null : Number(sessionRemaining),
  });

  mountMonitor({host: statusBar.right});
  mountOffline({canvas});
  mountTooltip({container: canvas});

  remeasureAfterFonts();

  const pinScroll = () => {
    if (window.scrollY !== 0 || window.scrollX !== 0) {
      window.scrollTo(0, 0);
    }
  };
  window.visualViewport?.addEventListener("resize", pinScroll);
  window.addEventListener("scroll", pinScroll, {passive: true});

  fetchTree()
    .then((tree) => {
      const files = filePaths(tree);
      store.setState({files});
      return reloadUserStyles(files, true);
    })
    .catch(() => {
    });

  requestAnimationFrame(() => {
    requestAnimationFrame(() => canvas.classList.remove("is-booting"));
  });
} catch (error) {
  console.error(error);
  document.body.replaceChildren();
  document.body.style.color = "#000000";
  document.body.style.background = "#ffffff";
  document.documentElement.style.background = "#ffffff";
  document.body.textContent = error.message || String(error);
}
