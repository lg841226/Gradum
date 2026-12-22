import {createPager, DIFF_PAGE_ROWS} from "./pager.js";

function xmlLines(doc, containerTag) {
  return Array.from(doc.getElementsByTagName(containerTag))
    .flatMap((box) => Array.from(box.getElementsByTagName("Line")))
    .map((line) => line.textContent ?? "");
}

function parseXmlDoc(xml) {
  try {
    const doc = new DOMParser().parseFromString(xml, "text/xml");
    return doc.getElementsByTagName("parsererror").length ? null : doc;
  } catch (parseException) {
    return null;
  }
}

export function ranItems(data) {
  /** @type {any} */
  const args = data.arguments ?? {};
  /** @type {any} */
  const result = data.result ?? {};
  const items = [];
  const command = typeof args.command === "string" ? args.command : "";
  for (const line of command.split("\n")) {
    items.push({kind: "cmd", text: line});
  }

  if (result.background === true) {
    items.push({
      kind: "note",
      text: `Background task ${result.taskId ?? "?"} started; output arrives when it finishes`,
    });
    return items;
  }

  if (data.success !== true) {
    const err = result.error ?? {};
    const rawMessage = typeof err.message === "string" ? err.message : "";
    const doc = rawMessage.trimStart().startsWith("<Error") ? parseXmlDoc(rawMessage) : null;
    if (doc) {
      const text = (tag) => doc.getElementsByTagName(tag)[0]?.textContent ?? "";
      if (text("Code")) items.push({kind: "err-code", text: text("Code")});
      for (const line of text("Message").split("\n")) {
        if (line) items.push({kind: "err", text: line});
      }
      if (text("Partial")) items.push({kind: "err", text: text("Partial")});
      if (text("FixHint")) items.push({kind: "hint", text: text("FixHint")});
    } else {
      for (const line of rawMessage.split("\n")) {
        if (line) items.push({kind: "err", text: line});
      }
    }
    return items;
  }

  const output = typeof result.output === "string" ? result.output : "";
  const doc = output.trimStart().startsWith("<Output") ? parseXmlDoc(output) : null;
  const stdout = doc ? xmlLines(doc, "Stdout") : [];
  const stderr = doc ? xmlLines(doc, "Stderr") : [];
  if (doc && (stdout.length || stderr.length)) {
    if (stdout.length) {
      items.push({kind: "section", text: "stdout"});
      for (const line of stdout) items.push({kind: "out", text: line});
    }
    if (stderr.length) {
      items.push({kind: "section", text: "stderr"});
      for (const line of stderr) items.push({kind: "err", text: line});
    }
  } else if (output) {
    items.push({kind: "section", text: "output"});
    for (const line of output.split("\n")) items.push({kind: "out", text: line});
  }
  if (!items.some((item) => item.kind !== "cmd")) {
    const compacted = typeof result.output !== "string";
    items.push({
      kind: "out", text: compacted
        ? "the terminal output was compacted"
        : "the terminal produced no output"
    });
  }
  return items;
}

function appendRunRow(wrap, item, isCommandHead) {
  const el = document.createElement("div");
  el.className = `run-line run-${item.kind}`;
  if (item.kind === "section") {
    el.textContent = item.text;
    wrap.append(el);
    return;
  }
  const code = document.createElement("span");
  code.className = "diff-code";
  const prefix = isCommandHead ? "$ " : "";
  code.textContent = `${prefix}${item.text || "\u00A0"}`;
  el.append(code);
  wrap.append(el);
}

export function createRunPanel(items) {
  const panel = document.createElement("div");
  panel.className = "tool-capsule-diff";
  panel.hidden = true;

  let index = 0;
  const commandLines = [];
  while (index < items.length && items[index].kind === "cmd") {
    commandLines.push(items[index]);
    index++;
  }
  const rest = items.slice(index);

  const body = document.createElement("div");
  body.className = "diff-body";
  panel.append(body);

  const block = document.createElement("div");
  block.className = "diff-hunk";
  const inner = document.createElement("div");
  inner.className = "diff-hunk-inner";
  block.append(inner);
  body.append(block);

  commandLines.forEach((item, position) => appendRunRow(inner, item, position === 0));
  if (commandLines.length && rest.length) {
    inner.append(Object.assign(document.createElement("div"), {className: "run-divider"}));
  }

  if (!rest.length) {
    return panel;
  }
  const outputWrap = document.createElement("div");
  inner.append(outputWrap);
  if (rest.length <= DIFF_PAGE_ROWS) {
    for (const item of rest) {
      appendRunRow(outputWrap, item, false);
    }
    return panel;
  }
  const render = (page) => {
    outputWrap.replaceChildren();
    for (const item of rest.slice(page * DIFF_PAGE_ROWS, (page + 1) * DIFF_PAGE_ROWS)) {
      appendRunRow(outputWrap, item, false);
    }
  };
  render(0);
  const footer = document.createElement("div");
  footer.className = "diff-footer";
  footer.append(createPager(Math.ceil(rest.length / DIFF_PAGE_ROWS), render));
  panel.append(footer);
  return panel;
}
