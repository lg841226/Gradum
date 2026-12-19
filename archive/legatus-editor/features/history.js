const MAX_STATES = 300;
const COALESCE_MS = 900;

const stacks = new Map();

function stackFor(docId) {
  let entry = stacks.get(docId);
  if (!entry) {
    entry = {states: [], index: -1, lastAt: 0};
    stacks.set(docId, entry);
  }
  return entry;
}

function seedHistory(docId, snapshot) {
  const entry = stackFor(docId);
  if (entry.index === -1) {
    entry.states = [snapshot];
    entry.index = 0;
  }
}

function recordEdit(docId, snapshot) {
  const entry = stackFor(docId);
  const now = Date.now();
  const current = entry.index >= 0 ? entry.states[entry.index] : null;
  if (current && current.text === snapshot.text) {
    return;
  }

  if (entry.index >= 0 && now - entry.lastAt <= COALESCE_MS) {
    entry.states[entry.index] = snapshot;
  } else {
    entry.states = entry.states.slice(0, entry.index + 1);
    entry.states.push(snapshot);
    entry.index += 1;
    if (entry.states.length > MAX_STATES) {
      entry.states.shift();
      entry.index -= 1;
    }
  }
  entry.lastAt = now;
}

function undo(docId) {
  const entry = stacks.get(docId);
  if (!entry || entry.index <= 0) {
    return null;
  }
  entry.index -= 1;
  entry.lastAt = 0;
  return entry.states[entry.index];
}

function redo(docId) {
  const entry = stacks.get(docId);
  if (!entry || entry.index >= entry.states.length - 1) {
    return null;
  }
  entry.index += 1;
  entry.lastAt = 0;
  return entry.states[entry.index];
}

export {recordEdit, redo, seedHistory, undo};
