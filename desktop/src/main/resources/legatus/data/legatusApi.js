import {ensureOk, HttpError, markUnreachable, reachableFetch, requestJson} from "./http.js";
import {createNdjsonParser} from "./ndjson.js";

export async function listSessions(projectRoot) {
  return requestJson(`/sessions?projectRoot=${encodeURIComponent(projectRoot)}`);
}

export async function sessionState(projectRoot, sessionId) {
  return requestJson(
    `/session/state?projectRoot=${encodeURIComponent(projectRoot)}` +
    `&sessionId=${encodeURIComponent(sessionId)}`,
  );
}

export async function listModels() {
  const body = await requestJson("/models");
  return body?.models ?? [];
}

export async function listModes() {
  const body = await requestJson("/modes");
  return body?.modes ?? [];
}

export async function respond(sessionId, requestId, payload) {
  return requestJson("/events/respond", {
    method: "POST",
    headers: {"Content-Type": "application/json"},
    body: JSON.stringify({sessionId, requestId, ...payload}),
  });
}

export async function stop(runId) {
  return requestJson("/stop", {
    method: "POST",
    headers: {"Content-Type": "application/json"},
    body: JSON.stringify({runId}),
  });
}

export async function deleteSession(projectRoot, sessionId) {
  return requestJson("/session/delete", {
    method: "POST",
    headers: {"Content-Type": "application/json"},
    body: JSON.stringify({projectRoot, sessionId}),
  });
}

export async function streamEvents(body, {onEvent, signal, onParseError, runId, since}) {
  const query = runId
    ? `?runId=${encodeURIComponent(runId)}&since=${encodeURIComponent(String(since ?? 0))}`
    : "";
  const response = await reachableFetch(`/events${query}`, {
    method: "POST",
    headers: {"Content-Type": "application/json"},
    body: JSON.stringify(body),
    signal,
  });
  if (!response.ok || !response.body) {
    await ensureOk(response, "/events");
    throw new HttpError(0, "The event stream has no body", "/events");
  }

  const reader = response.body.getReader();
  const decoder = new TextDecoder();
  const parser = createNdjsonParser({
    onFrame: onEvent,
    onParseError: onParseError
      ?? ((error, line) => console.error("Undecodable event frame", line, error)),
  });

  for (; ;) {
    let read;
    try {
      read = await reader.read();
    } catch (error) {
      if (error.name !== "AbortError") {
        markUnreachable();
      }
      throw error;
    }
    const {done, value} = read;
    if (done) {
      break;
    }
    parser.push(decoder.decode(value, {stream: true}));
  }
  parser.push(decoder.decode());
  parser.flush();
}
