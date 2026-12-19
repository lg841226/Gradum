import {clear} from "../core/dom.js";
import {createIcon} from "../ui/components/icon.js";
import {createListItem, createTreeRow} from "../ui/components/list.js";
import {openContextMenu} from "../ui/components/contextMenu.js";
import {copy} from "../ui/copy.js";

const UNKNOWN_GROUP = "unknown-time";

// A group row repeats the tree row markup because the shared createTreeRow pins
// the folder glyph; every class name is one the tree styles already target, so
// the twisty, the ellipsis and the hover keep their existing look, and each
// nesting level keeps the indent.
function createGroupRow({label, expanded, children, onToggle}) {
  const item = document.createElement("div");
  item.className = "tree-item";
  item.setAttribute("role", "treeitem");

  const row = document.createElement("div");
  row.className = "tree-row";
  row.title = label;

  const twisty = document.createElement("button");
  twisty.type = "button";
  twisty.className = "tree-twisty";

  const name = document.createElement("span");
  name.className = "tree-row-label";
  name.textContent = label;

  const paint = (open) => {
    item.setAttribute("aria-expanded", open ? "true" : "false");
    children.hidden = !open;
    const tip = open ? copy.tooltip.collapseTree : copy.tooltip.expandTree;
    twisty.dataset.tooltip = tip;
    twisty.setAttribute("aria-label", tip);
  };

  twisty.appendChild(createIcon({name: "chevron-down"}));
  twisty.addEventListener("click", () => {
    const open = item.getAttribute("aria-expanded") !== "true";
    onToggle(open);
    paint(open);
  });

  row.append(twisty, createIcon({name: "package"}), name);
  item.appendChild(row);
  item.appendChild(children);
  paint(expanded);
  return item;
}

// The transcript index sends epoch milliseconds for both stamps. The updated
// stamp wins because the list is ordered by recent activity; a stamp that is
// missing, not a finite number, or not a positive epoch is skipped, and both
// skipped means the session has no place on the timeline.
function sessionTime(session) {
  for (const field of ["updatedAt", "createdAt"]) {
    const value = session[field];
    if (typeof value === "number" && Number.isFinite(value) && value > 0) {
      return value;
    }
  }
  return null;
}

// Groups are local calendar days. A day key is built from the local getters,
// never from UTC, so a session stays on the day the user saw it on.
function dayKey(date) {
  return `${date.getFullYear()}-${date.getMonth() + 1}-${date.getDate()}`;
}

// Sessions keep the incoming order when neither stamp is usable, because there
// is no time to sort the unknown group by; everywhere else the newest session
// leads. The unknown group sorts last: it has no place on the timeline.
function groupSessions(sessions) {
  const groups = new Map();
  for (const session of sessions) {
    const time = sessionTime(session);
    const moment = time === null ? null : new Date(time);
    const key = moment === null ? UNKNOWN_GROUP : dayKey(moment);
    let group = groups.get(key);
    if (!group) {
      const day = moment === null
        ? null
        : new Date(moment.getFullYear(), moment.getMonth(), moment.getDate());
      group = {key, day, sessions: []};
      groups.set(key, group);
    }
    group.sessions.push({session, time});
  }
  const ordered = [...groups.values()].sort((a, b) => {
    if (a.day === null) return 1;
    if (b.day === null) return -1;
    return b.day.getTime() - a.day.getTime();
  });
  for (const group of ordered) {
    group.sessions.sort((a, b) => {
      if (a.time === null || b.time === null) return 0;
      return b.time - a.time;
    });
  }
  return ordered;
}

export function mountRail(store, {panel, onOpenSession, onDeleteSession}) {
  const list = document.createElement("div");
  list.className = "list";
  list.setAttribute("role", "tree");
  panel.appendChild(list);

  const groupFolds = new Map();

  let signature = null;
  const render = (state) => {
    const next = JSON.stringify([
      state.sessions,
      state.activeSession,
      state.projectRoot,
      state.treeCollapsed,
    ]);
    if (next === signature) {
      return;
    }
    signature = next;

    clear(list);

    const groups = groupSessions(state.sessions);
    const branch = document.createElement("div");
    branch.className = "tree-children";
    branch.setAttribute("role", "group");
    branch.hidden = state.treeCollapsed;
    const newest = groups[0]?.key ?? null;
    for (const group of groups) {
      const expanded = groupFolds.has(group.key)
        ? groupFolds.get(group.key)
        : group.key === newest;
      const children = document.createElement("div");
      children.className = "tree-children";
      children.setAttribute("role", "group");
      for (const {session} of group.sessions) {
        const item = createListItem({
          label: session.title || session.id,
          icon: "session",
          active: session.id === state.activeSession,
          onClick: () => onOpenSession?.(session.id),
        });
        item.addEventListener("contextmenu", (event) => {
          event.preventDefault();
          openContextMenu({
            x: event.clientX,
            y: event.clientY,
            items: [{label: copy.rail.deleteSession, onSelect: () => onDeleteSession?.(session.id)}],
          });
        });
        children.appendChild(item);
      }
      branch.appendChild(createGroupRow({
        label: group.day === null ? copy.rail.unknownTime : copy.rail.sessionDay(group.day),
        expanded,
        children,
        onToggle: (open) => groupFolds.set(group.key, open),
      }));
    }
    list.appendChild(createTreeRow({
      label: copy.rail.sessionsRoot,
      expanded: !state.treeCollapsed,
      onToggle: () => store.setState({treeCollapsed: !store.getState().treeCollapsed}),
      children: branch,
    }));
  };

  store.subscribe(render);
  render(store.getState());

  return {panel};
}
