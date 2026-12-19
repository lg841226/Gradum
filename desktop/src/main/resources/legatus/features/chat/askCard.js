import {respond} from "../../data/legatusApi.js";
import {copy} from "../../ui/copy.js";
import {createIcon} from "../../ui/components/icon.js";

export function l10nText(value) {
  if (typeof value === "string") return value;
  if (!value) return "";
  if (value.kind === "raw") return value.text ?? "";
  if (value.kind === "key") return copy.chat.askTitles[value.key] ?? value.key ?? "";
  return value.key ?? "";
}

export function renderAskCard({append, frame, docked = false}) {
  const data = frame.data ?? {};
  const card = document.createElement("div");
  card.className = "ask-card";

  const head = document.createElement("div");
  head.className = "ask-head";
  head.append(createIcon({name: "info-outline", size: 18}));

  const heading = document.createElement("div");

  heading.className = "ask-title";
  heading.textContent = l10nText(data.title) || copy.chat.askTitle;
  head.append(heading);
  card.append(head);

  if (data.details) {
    const detailsLine = document.createElement("div");
    detailsLine.className = "ask-details";
    const stamp = document.createElement("span");
    stamp.className = "ask-elapsed";
    const startedAt = Date.now();
    const elapsed = () => {
      const seconds = Math.floor((Date.now() - startedAt) / 1000);
      if (seconds < 60) {
        return copy.chat.ago(seconds, "second");
      }
      if (seconds < 3600) {
        return copy.chat.ago(Math.floor(seconds / 60), "minute");
      }
      return copy.chat.ago(Math.floor(seconds / 3600), "hour");
    };
    stamp.textContent = elapsed();
    const ticker = setInterval(() => {
      if (!card.isConnected) {
        clearInterval(ticker);
        return;
      }
      stamp.textContent = elapsed();
    }, 1000);
    detailsLine.append(stamp, l10nText(data.details));
    card.append(detailsLine);
  }

  const sessionId = data.sessionId ?? frame.sessionId;
  const requestId = data.requestId;
  let busy = false;
  let pendingFocus = null;

  const controls = () => [...card.querySelectorAll("button, input")];

  const settle = (note) => {
    if (docked) {
      card.remove();
      return;
    }
    card.replaceChildren(
      Object.assign(document.createElement("p"), {
        className: "ask-answered",
        textContent: note,
      }),
    );
  };

  const answer = async (payload, note) => {
    if (busy) {
      return;
    }

    busy = true;

    for (const control of controls()) {
      control.disabled = true;
    }

    if (data.demo) {
      settle(note);
      return;
    }

    try {
      await respond(sessionId, requestId, payload);
      settle(note);
    } catch (error) {
      console.error("respond failed", error);
      busy = false;
      for (const control of controls()) {
        control.disabled = false;
      }
      if (!card.querySelector(".ask-error")) {
        const failure = document.createElement("div");
        failure.className = "ask-error";
        failure.textContent = copy.chat.answerFailed(error.message);
        card.append(failure);
      }
    }
  };

  if (data.input) {
    const row = document.createElement("div");
    row.className = "ask-input";
    const field = document.createElement("input");
    field.spellcheck = false;
    field.placeholder = data.input.placeholder
      ? l10nText(data.input.placeholder)
      : copy.chat.answerPlaceholder;
    field.addEventListener("keydown", (event) => {
      if (event.key === "Enter") {
        event.preventDefault();
        void answer({text: field.value}, copy.chat.answered(field.value));
      }
    });
    const send = document.createElement("button");
    send.type = "button";
    send.className = "ask-button";
    send.dataset.semantics = "submit";
    send.dataset.tooltip = copy.chat.send;
    send.append(createIcon({name: "send", size: 16}));
    send.addEventListener("click", () => {
      void answer({text: field.value}, copy.chat.answered(field.value));
    });
    row.append(createIcon({name: "edit", size: 16}), field, send);
    card.append(row);
    pendingFocus = field;
  } else {
    const actions = document.createElement("div");
    actions.className = "ask-actions";
    const choiceIcons = {allow_once: "check", allow_always: "unlocked", reject: "prohibited"};
    const rank = {reject: 0, allow_once: 1, allow_always: 2};
    const choices = [...(data.choices ?? [])]
      .sort((a, b) => (rank[a.semantics] ?? 1) - (rank[b.semantics] ?? 1));

    for (const choice of choices) {
      const semantics = choice.semantics;
      const label = copy.chat.choices[semantics] ?? semantics;
      const button = document.createElement("button");
      button.type = "button";
      button.className = "ask-button";
      button.dataset.semantics = semantics;
      const icon = choiceIcons[semantics];

      if (icon) {
        button.append(createIcon({name: icon, size: 16}));
      }

      button.append(label);
      button.addEventListener("click", () => {
        void answer({choice: semantics}, copy.chat.answered(label));
      });

      actions.append(button);
    }
    card.append(actions);

    const buttons = [...actions.querySelectorAll(".ask-button")];
    pendingFocus = buttons.find((item) => item.dataset.semantics === "reject") ?? buttons[0];
  }

  append(card);
  pendingFocus?.focus();
}
