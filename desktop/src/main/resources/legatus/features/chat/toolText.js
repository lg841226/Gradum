// Text-level helpers for tool capsules: argument/result extraction, the
// one-line summary shown next to each capsule, and the failure tooltip.

function asText(value) {
  return typeof value === "string" ? value : "";
}

function firstText(...values) {
  for (const value of values) {
    const text = asText(value);
    if (text) {
      return text;
    }
  }
  return "";
}

export function asCount(value) {
  return typeof value === "number" && Number.isFinite(value) ? value : null;
}

function lineRange(value) {
  const text = asText(value);
  if (!text) {
    return [null, null];
  }
  const parts = text.split("-");
  if (parts.length === 2) {
    return [Number.parseInt(parts[0], 10) || null, Number.parseInt(parts[1], 10) || null];
  }
  if (parts.length === 1) {
    return [Number.parseInt(parts[0], 10) || null, null];
  }
  return [null, null];
}

export function toolSummary(data) {
  /** @type {any} */
  const args = data.arguments ?? {};
  /** @type {any} */
  const result = data.result ?? {};
  const alias = String(data.alias ?? data.tool ?? "").trim().toLowerCase();

  switch (alias) {
    case "ran": {
      const reason = firstText(args.reason);
      return {
        text: [reason, args.background === true ? "in background" : ""].filter(Boolean).join(" "),
        count: "",
      };
    }

    case "written": {
      const path = firstText(args.path);
      return {text: path ? (path.split("/").pop() || path) : "", count: ""};
    }

    case "read": {
      const path = firstText(args.path);
      if (!path) {
        return {text: "", count: ""};
      }
      const [rangeStart, rangeEnd] = lineRange(result.lineRange);
      const start = asCount(result.startLine) ?? rangeStart;
      const end = asCount(result.endLine) ?? rangeEnd;
      const lineText = start !== null && end !== null
        ? `L${start} ~ L${end}`
        : start !== null ? `L${start}` : "";
      return {text: [path.split("/").pop() || path, lineText].filter(Boolean).join(" "), count: ""};
    }

    case "explored": {
      const depth = asCount(result.depth);
      return {text: "", count: depth === null ? "" : `Depth ${depth}`};
    }

    case "grep":
    case "glob": {
      const total = asCount(alias === "grep" ? result.total_matches : result.total_files);
      return {text: firstText(args.pattern), count: total === null ? "" : `${total} matches`};
    }

    case "searched": {
      const total = Array.isArray(result.results) ? result.results.length : null;
      return {text: firstText(args.query), count: total === null ? "" : `${total} results`};
    }

    case "mcp tools": {
      const tools = Array.isArray(result.tools) ? result.tools : null;
      const total = asCount(result.exposed_tools)
        ?? asCount(result.matched)
        ?? (tools ? tools.length : null);
      return {text: firstText(args.query), count: total === null ? "" : `${total} tools`};
    }

    case "planned": {
      const tasks = Array.isArray(result.tasks)
        ? result.tasks
        : Array.isArray(args.tasks) ? args.tasks : null;
      if (!tasks) {
        return {text: "", count: ""};
      }
      return {
        text: firstText(tasks[0]),
        count: `${tasks.length} ${tasks.length === 1 ? "task" : "tasks"}`,
      };
    }

    case "completed":
      return {
        text: firstText(args.task, result.currentTask, result.skippedTask, result.task, args.content),
        count: "",
      };

    case "delegate":
      return {text: firstText(result.title, args.title), count: ""};

    default:
      return {text: "", count: ""};
  }
}

export function humanizeToolName(raw) {
  return String(raw ?? "").split("_").filter(Boolean)
    .map((word) => word.toLowerCase().replace(/^./, (char) => char.toUpperCase()))
    .join(" ") || "Tool";
}

export function toolDetailsText(data) {
  const lines = [`Tool: ${data.alias || data.tool || "unknown"}`];
  const args = data.arguments;
  if (args && typeof args === "object") {
    lines.push("Arguments:");
    for (const [key, value] of Object.entries(args)) {
      lines.push(`  ${key}: ${JSON.stringify(value)}`);
    }
  }
  if (data.result != null) {
    lines.push(`Result: ${JSON.stringify(data.result)}`);
  }
  if (data.errorMessage) {
    lines.push(`Error: ${data.errorMessage}`);
  }
  if (data.errorDetail) {
    lines.push(`Detail:\n${data.errorDetail}`);
  }
  return lines.join("\n");
}
