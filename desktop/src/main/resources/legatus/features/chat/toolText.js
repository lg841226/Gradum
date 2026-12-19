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

// The plugin's parseLineRangePair: "12-20" is a range, "12" is a single line.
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
      return [reason, args.background === true ? "in background" : ""].filter(Boolean).join(" ");
    }

    case "written": {
      const path = firstText(args.path);
      return path ? (path.split("/").pop() || path) : "";
    }

    case "read": {
      const path = firstText(args.path);
      if (!path) {
        return "";
      }
      const [rangeStart, rangeEnd] = lineRange(result.lineRange);
      const start = asCount(result.startLine) ?? rangeStart;
      const end = asCount(result.endLine) ?? rangeEnd;
      const lineText = start !== null && end !== null
        ? `L${start} ~ L${end}`
        : start !== null ? `L${start}` : "";
      return [path.split("/").pop() || path, lineText].filter(Boolean).join(" ");
    }

    case "explored": {
      const depth = asCount(result.depth);
      return depth === null ? "" : `Depth ${depth}`;
    }

    case "grep":
    case "glob": {
      const pattern = firstText(args.pattern);
      const total = asCount(alias === "grep" ? result.total_matches : result.total_files);
      return [pattern, total === null ? "" : `${total} matches`].filter(Boolean).join(" ");
    }

    case "searched": {
      const query = firstText(args.query);
      const total = Array.isArray(result.results) ? result.results.length : null;
      return [query, total === null ? "" : `${total} results`].filter(Boolean).join(" ");
    }

    case "mcp tools": {
      const query = firstText(args.query);
      const tools = Array.isArray(result.tools) ? result.tools : null;
      const total = asCount(result.exposed_tools)
        ?? asCount(result.matched)
        ?? (tools ? tools.length : null);
      return [query, total === null ? "" : `${total} tools`].filter(Boolean).join(" ");
    }

    case "planned": {
      const tasks = Array.isArray(result.tasks)
        ? result.tasks
        : Array.isArray(args.tasks) ? args.tasks : null;
      if (!tasks) {
        return "";
      }
      return [firstText(tasks[0]), `${tasks.length} ${tasks.length === 1 ? "task" : "tasks"}`]
        .filter(Boolean).join(" ");
    }

    case "completed":
      return firstText(args.task, result.currentTask, result.skippedTask, result.task, args.content);

    case "delegate":
      return firstText(result.title, args.title);

    default:
      return "";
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
