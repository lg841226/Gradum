import {asCount} from "./toolText.js";
import {createPager, DIFF_PAGE_ROWS} from "./pager.js";

export function writeHunks(args) {
  const source = Array.isArray(args.edits)
    ? args.edits
    : (args.oldString || args.newString) ? [args] : [];
  return source
    .map((edit) => ({
      oldText: typeof edit?.oldString === "string" ? edit.oldString : "",
      newText: typeof edit?.newString === "string" ? edit.newString : "",
    }))
    .filter((hunk) => hunk.oldText || hunk.newText);
}

function splitLines(text) {
  const lines = text.split("\n");
  if (lines.length > 1 && lines[lines.length - 1] === "") {
    lines.pop();
  }
  return lines;
}

// Server-computed line counts are authoritative; hunk lines only fill in when
// the result payload has not arrived yet.
export function diffCounts(data, hunks) {
  /** @type {any} */
  const result = data.result ?? {};
  const added = asCount(result.linesAdded);
  const removed = asCount(result.linesRemoved);
  if (added !== null || removed !== null) {
    return [added ?? 0, removed ?? 0];
  }
  let add = 0;
  let del = 0;
  for (const hunk of hunks) {
    if (hunk.newText) add += splitLines(hunk.newText).length;
    if (hunk.oldText) del += splitLines(hunk.oldText).length;
  }
  return [add, del];
}

function createDiffStat(added, removed) {
  const wrap = document.createElement("span");
  wrap.className = "diffstat";
  const bar = document.createElement("span");
  bar.className = "diffstat-bar";
  // Five GitHub-style blocks: each covers a 20% slice; a block takes the color
  // whose share contains its midpoint.
  const addRatio = added / (added + removed);
  for (let i = 0; i < 5; i++) {
    const seg = document.createElement("span");
    seg.className = (i + 0.5) / 5 < addRatio ? "diffstat-seg diffstat-seg-add" : "diffstat-seg diffstat-seg-del";
    bar.append(seg);
  }
  const plus = document.createElement("span");
  plus.className = "diffstat-add";
  plus.textContent = `+${added}`;
  const minus = document.createElement("span");
  minus.className = "diffstat-del";
  minus.textContent = `-${removed}`;
  wrap.append(bar, plus, minus);
  return wrap;
}

// LCS alignment of the two sides of one hunk: identical lines become neutral
// context rows, so only the real changes carry the red/green tint.
function alignLines(oldLines, newLines) {
  const n = oldLines.length;
  const m = newLines.length;
  const dp = Array.from({length: n + 1}, () => new Uint16Array(m + 1));
  for (let i = n - 1; i >= 0; i--) {
    for (let j = m - 1; j >= 0; j--) {
      dp[i][j] = oldLines[i] === newLines[j]
        ? dp[i + 1][j + 1] + 1
        : Math.max(dp[i + 1][j], dp[i][j + 1]);
    }
  }
  const rows = [];
  let i = 0;
  let j = 0;
  while (i < n && j < m) {
    if (oldLines[i] === newLines[j]) {
      rows.push({type: "ctx", text: oldLines[i]});
      i++;
      j++;
    } else if (dp[i + 1][j] >= dp[i][j + 1]) {
      rows.push({type: "old", text: oldLines[i]});
      i++;
    } else {
      rows.push({type: "new", text: newLines[j]});
      j++;
    }
  }
  while (i < n) rows.push({type: "old", text: oldLines[i++]});
  while (j < m) rows.push({type: "new", text: newLines[j++]});
  return rows;
}

// Common prefix/suffix trim of a paired old/new line: the leftover cores are
// the changed words; skipped when almost the whole line differs.
function coreSpans(a, b) {
  let start = 0;
  const min = Math.min(a.length, b.length);
  while (start < min && a[start] === b[start]) {
    start++;
  }
  let endA = a.length;
  let endB = b.length;
  while (endA > start && endB > start && a[endA - 1] === b[endB - 1]) {
    endA--;
    endB--;
  }
  if (endA <= start && endB <= start) {
    return null;
  }
  if (a.length > 0 && b.length > 0
    && (endA - start) > a.length * 0.8 && (endB - start) > b.length * 0.8) {
    return null;
  }
  return {pre: start, oldEnd: endA, newEnd: endB};
}

function pairEmphasis(rows) {
  let block = [];
  const flush = () => {
    const olds = block.filter((row) => row.type === "old");
    const news = block.filter((row) => row.type === "new");
    const count = Math.min(olds.length, news.length);
    for (let k = 0; k < count; k++) {
      const spans = coreSpans(olds[k].text, news[k].text);
      if (spans) {
        olds[k].spans = spans;
        news[k].spans = spans;
      }
    }
    block = [];
  };
  for (const row of rows) {
    if (row.type === "ctx") {
      flush();
    } else {
      block.push(row);
    }
  }
  flush();
}

function appendDiffRow(wrap, row) {
  const el = document.createElement("div");
  el.className = `diff-line diff-${row.type}`;
  const code = document.createElement("span");
  code.className = "diff-code";
  if (row.spans) {
    const cut = row.type === "old" ? row.spans.oldEnd : row.spans.newEnd;
    const head = row.text.slice(0, row.spans.pre);
    const core = row.text.slice(row.spans.pre, cut);
    const tail = row.text.slice(cut);
    if (head) code.append(document.createTextNode(head));
    if (core) {
      const word = document.createElement("span");
      word.className = "diff-word";
      word.textContent = core;
      code.append(word);
    }
    if (tail) code.append(document.createTextNode(tail));
    if (!code.childNodes.length) {
      code.textContent = "\u00A0";
    }
  } else {
    code.textContent = row.text || "\u00A0";
  }
  if (!row.text && row.type !== "ctx") {
    el.dataset.blank = "true";
  }
  el.append(code);
  wrap.append(el);
}

function collectHunkRows(hunk, hunkId) {
  const oldLines = hunk.oldText ? splitLines(hunk.oldText) : [];
  const newLines = hunk.newText ? splitLines(hunk.newText) : [];
  const rows = oldLines.length && newLines.length
    ? alignLines(oldLines, newLines)
    : [
      ...oldLines.map((text) => ({type: "old", text})),
      ...newLines.map((text) => ({type: "new", text})),
    ];
  pairEmphasis(rows);
  for (const row of rows) {
    row.hunkId = hunkId;
  }
  return rows;
}

// Consecutive rows of one hunk stay grouped in a .diff-hunk block even when a
// page boundary cuts through the hunk list.
function appendHunkRows(body, rows) {
  let current = null;
  let inner = null;
  for (let k = 0; k < rows.length; k++) {
    const row = rows[k];
    if (!current || current.dataset.hunk !== String(row.hunkId)) {
      current = document.createElement("div");
      current.className = "diff-hunk";
      current.dataset.hunk = String(row.hunkId);
      inner = document.createElement("div");
      inner.className = "diff-hunk-inner";
      current.append(inner);
      body.append(current);
    }
    if (!row.text && row.type !== "ctx") {
      let run = 1;
      while (k + run < rows.length && rows[k + run].hunkId === row.hunkId
      && !rows[k + run].text && rows[k + run].type !== "ctx") {
        run++;
      }
      if (run > 1) {
        const band = document.createElement("div");
        band.className = "diff-line diff-blank-run";
        band.style.setProperty("--blank-rows", String(run));
        inner.append(band);
        k += run - 1;
        continue;
      }
    }
    appendDiffRow(inner, row);
  }
}

export function createDiffPanel(hunks, counts) {
  const panel = document.createElement("div");
  panel.className = "tool-capsule-diff";
  panel.hidden = true;
  const rows = [];
  hunks.forEach((hunk, index) => rows.push(...collectHunkRows(hunk, index)));

  const body = document.createElement("div");
  body.className = "diff-body";
  panel.append(body);

  const footer = document.createElement("div");
  footer.className = "diff-footer";
  const [added, removed] = counts;
  if (added > 0 || removed > 0) {
    footer.append(createDiffStat(added, removed));
  }
  if (rows.length <= DIFF_PAGE_ROWS) {
    appendHunkRows(body, rows);
    if (footer.childElementCount > 0) {
      panel.append(footer);
    }
    return panel;
  }

  const render = (page) => {
    body.replaceChildren();
    appendHunkRows(body, rows.slice(page * DIFF_PAGE_ROWS, (page + 1) * DIFF_PAGE_ROWS));
  };
  render(0);
  footer.append(createPager(Math.ceil(rows.length / DIFF_PAGE_ROWS), render));
  panel.append(footer);
  return panel;
}
