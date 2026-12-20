import {createIcon} from "../../ui/components/icon.js";
import {copy} from "../../ui/copy.js";
import {humanizeToolName, toolDetailsText, toolSummary} from "./toolText.js";
import {createDiffPanel, diffCounts, writeHunks} from "./diffPanel.js";
import {createRunPanel, ranItems} from "./runPanel.js";
import {createSearchPanel} from "./searchPanel.js";
import {attachExpansion} from "./expansion.js";

const TOOL_ICONS = {
  ran: "cmd",
  written: "edit",
  read: "show",
  explored: "project-wide-analysis-off",
  grep: "search",
  glob: "search",
  searched: "pp-web",
  "mcp tools": "external-tools",
  planned: "bullet-list",
  completed: "report",
};

const TOOL_CATEGORY = {
  ran: "command",
  read: "read",
  written: "write",
  explored: "search",
  grep: "search",
  glob: "search",
  searched: "search",
  planned: "plan",
  completed: "plan",
  delegate: "delegate",
};

const CATEGORY_ORDER = ["command", "read", "write", "search", "plan", "delegate", "other"];

function toolIconName(data) {
  const alias = String(data.alias ?? data.tool ?? "").trim().toLowerCase();
  if (alias === "delegate") {
    return data.arguments?.pending === false ? "checked" : "services";
  }
  return TOOL_ICONS[alias] ?? "groups";
}

export function createProcessGroup({onToggle} = {}) {
  const element = document.createElement("details");
  element.className = "tool-group";
  element.open = true;
  element.dataset.live = "true";

  const summary = document.createElement("summary");
  summary.append(createIcon({name: "chevron-down"}));
  const label = document.createElement("span");
  label.className = "tool-group-label sweep-text";
  label.textContent = copy.chat.working;
  summary.append(label);

  const body = document.createElement("div");
  body.className = "tool-group-body";
  element.append(summary, body);

  const counts = {};
  const paint = () => {
    const parts = [];
    for (const category of CATEGORY_ORDER) {
      const n = counts[category] ?? 0;
      if (n > 0) {
        parts.push(copy.chat.processCategories[category](n));
      }
    }
    if (!parts.length) {
      label.textContent = copy.chat.working;
      return;
    }

    const last = parts[parts.length - 1];
    const head = parts.slice(0, -1);
    const actions = head.length === 0
      ? last
      : head.length === 1
        ? `${head[0]} and ${last}`
        : `${head.join(", ")}, and ${last}`;
    label.textContent = copy.chat.processSentence(actions);
  };

  summary.addEventListener("click", () => {
    if (element.dataset.live === "true") {
      onToggle?.();
    }
  });

  return {
    element,
    body,
    addTool(data) {
      body.append(createToolCapsule(data));
      const alias = String(data.alias ?? data.tool ?? "").trim().toLowerCase();
      const category = TOOL_CATEGORY[alias] ?? "other";
      counts[category] = (counts[category] ?? 0) + 1;
      paint();
    },
    settle(collapse, unwrap) {
      element.dataset.live = "false";
      label.classList.remove("sweep-text");
      if (unwrap && body.firstElementChild === body.lastElementChild) {
        element.replaceWith(body.firstElementChild);
        return;
      }
      if (collapse) {
        element.open = false;
      }
    },
  };
}

export function createToolCapsule(data) {
  const capsule = document.createElement("div");
  capsule.className = "tool-capsule";
  capsule.append(createIcon({name: toolIconName(data)}));

  const label = document.createElement("span");
  label.className = "tool-capsule-label";
  label.textContent = humanizeToolName(data.alias || data.tool);
  capsule.append(label);

  const {text, count} = toolSummary(data);
  if (text) {
    const summary = document.createElement("span");
    summary.className = "tool-capsule-detail";
    summary.textContent = text;
    capsule.append(summary);
  }
  if (count) {
    const badge = document.createElement("span");
    badge.className = "tool-capsule-count";
    badge.textContent = count;
    capsule.append(badge);
  }

  if (data.success !== true) {
    capsule.dataset.failed = "true";
    capsule.title = toolDetailsText(data);
  }

  const alias = String(data.alias ?? data.tool ?? "").trim().toLowerCase();
  if (alias === "written") {
    const hunks = writeHunks(data.arguments ?? {});
    if (!hunks.length) {
      return capsule;
    }
    return attachExpansion(capsule, createDiffPanel(hunks, diffCounts(data, hunks)));
  }
  if (alias === "ran") {
    const items = ranItems(data);
    if (!items.length) {
      return capsule;
    }
    return attachExpansion(capsule, createRunPanel(items));
  }
  if (alias === "searched") {
    return attachExpansion(capsule, createSearchPanel(data));
  }
  return capsule;
}
