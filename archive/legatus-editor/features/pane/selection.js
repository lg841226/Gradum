import {matchPairs} from "../analysis.js";

export function createSelectionLayer({source, highlightCode, advance, getTokenize, getState}) {
  let bands = [];
  let matches = [];
  let occurrences = [];

  function clear() {
    for (const band of bands) {
      band.remove();
    }
    bands = [];
    for (const box of matches) {
      box.remove();
    }
    matches = [];
    for (const box of occurrences) {
      box.remove();
    }
    occurrences = [];
  }

  function drawOccurrence(text, word, offset) {
    const before = text.slice(0, offset).split("\n");
    const lineNumber = before.length;
    const column = before[before.length - 1].length;
    const lineNode = highlightCode.querySelector(`.line[data-line="${lineNumber}"]`);
    if (!lineNode) {
      return;
    }

    const left = advance(lineNumber, column);
    const band = document.createElement("span");
    band.className = "occurrence";
    band.style.left = `${left}px`;
    band.style.width = `${advance(lineNumber, column + word.length) - left}px`;
    lineNode.appendChild(band);
    occurrences.push(band);
  }

  function drawMatch(text, offset) {
    const before = text.slice(0, offset);
    const row = before.split("\n");
    const lineNumber = row.length;
    const column = row[row.length - 1].length;
    const lineNode = highlightCode.querySelector(`.line[data-line="${lineNumber}"]`);
    if (!lineNode) {
      return;
    }

    const left = advance(lineNumber, column);
    const right = advance(lineNumber, column + 1);
    if (right <= left) {
      return;
    }

    const box = document.createElement("span");
    box.className = "match";
    box.style.left = `${left}px`;
    box.style.width = `${right - left}px`;
    lineNode.appendChild(box);
    matches.push(box);
  }

  function render(cursors) {
    clear();

    const text = source.value;
    for (const cursor of cursors) {
      const start = Math.min(cursor.anchor, cursor.head);
      const end = Math.max(cursor.anchor, cursor.head);
      if (end <= start) {
        continue;
      }

      const head = text.slice(0, start).split("\n");
      let lineNumber = head.length;
      let lineStart = start - head[head.length - 1].length;
      let firstBand = null;
      let lastBand = null;

      while (lineStart < end) {
        let lineEnd = text.indexOf("\n", lineStart);
        if (lineEnd === -1) {
          lineEnd = text.length;
        }

        const from = Math.max(start, lineStart) - lineStart;
        const to = Math.min(end, lineEnd) - lineStart;
        const lineNode = highlightCode.querySelector(`.line[data-line="${lineNumber}"]`);
        if (lineNode && to > from) {
          const left = advance(lineNumber, from);
          const band = document.createElement("span");
          band.className = "band";
          band.style.left = `${left}px`;
          band.style.width = `${advance(lineNumber, to) - left}px`;
          lineNode.appendChild(band);
          bands.push(band);
          if (!firstBand) {
            firstBand = band;
          }
          lastBand = band;
        }

        lineStart = lineEnd + 1;
        lineNumber += 1;
      }

      if (firstBand) {
        firstBand.classList.add("band-first");
        lastBand.classList.add("band-last");
      }
    }

    if (cursors.length === 1) {
      const cursor = cursors[0];
      const start = Math.min(cursor.anchor, cursor.head);
      const end = Math.max(cursor.anchor, cursor.head);
      const selectedText = text.slice(start, end);

      if (selectedText && !/\s/.test(selectedText)) {
        let occurrenceIndex = text.indexOf(selectedText);

        while (occurrenceIndex !== -1) {
          if (occurrenceIndex !== start) {
            drawOccurrence(text, selectedText, occurrenceIndex);
          }

          occurrenceIndex = text.indexOf(
            selectedText,
            occurrenceIndex + selectedText.length
          );
        }
      }
    }

    if (getState().highlightPairs !== false) {
      for (const [open, close] of matchPairs(text, cursors, getTokenize())) {
        drawMatch(text, open);
        drawMatch(text, close);
      }
    }

    const byLine = new Map();
    for (const box of matches) {
      const siblings = byLine.get(box.parentElement);
      if (siblings) {
        siblings.push(box);
      } else {
        byLine.set(box.parentElement, [box]);
      }
    }
    for (const siblings of byLine.values()) {
      siblings.sort((a, b) => parseFloat(a.style.left) - parseFloat(b.style.left));
      for (let index = 1; index < siblings.length; index++) {
        const left = siblings[index - 1];
        const right = siblings[index];
        const leftEdge = parseFloat(left.style.width) + parseFloat(left.style.left);
        const gap = leftEdge - parseFloat(right.style.left);
        if (Math.abs(gap) < 0.5) {
          left.style.borderRightWidth = "0";
          right.style.borderLeftWidth = "0";
        }
      }
    }
  }

  return {render, clear};
}
