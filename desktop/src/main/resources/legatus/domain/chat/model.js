function idleState() {
  return {
    phase: "idle",
    group: null,
    pending: false,
    thinking: null,
    agent: {open: false, text: ""},
  };
}

export function createChatModel() {
  let state = idleState();

  function closePending() {
    if (!state.pending) {
      return [];
    }
    state.pending = false;
    return [{type: "pending:clear"}];
  }

  function finishThinking(now) {
    if (!state.thinking || state.thinking.done) {
      return [];
    }
    state.thinking = {
      ...state.thinking,
      done: true,
      elapsed: Math.max(0, now - state.thinking.startedAt),
    };
    return [{type: "thinking:finish", elapsed: state.thinking.elapsed}];
  }

  function closeAgent(now) {
    const out = [...closePending(), ...finishThinking(now)];
    if (state.agent.open) {
      state.agent = {open: false, text: ""};
      out.push({type: "agent:close"});
    }
    return out;
  }

  function settleGroup() {
    if (!state.group || !state.group.live) {
      return [];
    }
    state.group = {...state.group, live: false};
    const solo = state.group.tools.length === 1 && !state.group.hasThinking;
    return [{type: "group:settle", collapse: !state.group.userToggled && !solo, unwrap: solo}];
  }

  function reset() {
    state = idleState();
    return [{type: "reset"}];
  }

  return {
    getState() {
      return state;
    },

    beginTurn(text, now = Date.now()) {
      state = {...idleState(), phase: "streaming", pending: true};
      return [
        {type: "user", text, at: now},
        {type: "pending:show"},
      ];
    },

    apply(frame, now = Date.now()) {
      const data = frame.data ?? {};

      switch (frame.type) {
        case "response": {
          const content = typeof data.content === "string" ? data.content : "";
          if (!content) {
            return [];
          }
          const out = [
            ...closePending(),
            ...finishThinking(now),
            ...settleGroup(),
          ];
          if (!state.agent.open) {
            state.agent = {open: true, text: ""};
            out.push({type: "agent:start"});
          }
          state.agent.text += content;
          out.push({type: "agent:update", text: state.agent.text});
          return out;
        }

        case "thinking": {
          const out = [...closePending()];
          if (state.agent.open) {
            state.agent = {open: false, text: ""};
            out.push({type: "agent:close"});
          }
          if (!state.thinking || state.thinking.done) {
            if (!state.group || !state.group.live) {
              state.group = {live: true, userToggled: false, tools: [], hasThinking: true};
              out.push({type: "group:start"});
            } else {
              state.group.hasThinking = true;
            }
            state.thinking = {startedAt: now, text: "", done: false, capped: false};
            out.push({type: "thinking:start", startedAt: now});
          }
          state.thinking.text += typeof data.content === "string" ? data.content : "";
          if (!state.thinking.capped && state.thinking.text.trim().length > 600) {
            state.thinking.capped = true;
          }
          out.push({
            type: "thinking:update",
            text: state.thinking.text,
            capped: state.thinking.capped,
          });
          return out;
        }

        case "tool_call_start":
          return closeAgent(now);

        case "tool_call": {
          const out = [...closeAgent(now)];
          if (!state.group || !state.group.live) {
            state.group = {live: true, userToggled: false, tools: [], hasThinking: false};
            out.push({type: "group:start"});
          }
          state.group.tools.push(data);
          out.push({type: "tool:add", data});
          return out;
        }

        case "ask_interaction":
          return [...closeAgent(now), ...settleGroup(), {type: "ask", frame}];

        case "error": {
          const out = [...closeAgent(now)];
          if (data.scope === "turn") {
            out.push(...settleGroup());
            out.push({
              type: "error",
              message: typeof data.message === "string" ? data.message : "",
              code: typeof data.code === "string" ? data.code : "",
              detail: typeof data.detail === "string" ? data.detail : "",
              tool: typeof data.tool === "string" ? data.tool : "",
            });
          }
          return out;
        }

        case "session_end":
          return [...closeAgent(now), ...settleGroup()];

        case "playback_start":
          return reset();

        default:
          return [];
      }
    },

    finishTurn(now = Date.now()) {
      const out = [...closeAgent(now), ...settleGroup()];
      state = {...state, phase: "idle"};
      return out;
    },

    toggleGroup() {
      if (state.group) {
        state.group = {...state.group, userToggled: true};
      }
    },

    notice(text) {
      return [{type: "notice", text}];
    },

    fail({message = "", code = "", detail = "", tool = ""} = {}, now = Date.now()) {
      return [
        ...closeAgent(now),
        ...settleGroup(),
        {type: "error", message, code, detail, tool},
      ];
    },

    loadHistory(bubbles, now = Date.now()) {
      state = idleState();
      const out = [{type: "reset"}];
      for (const bubble of Array.isArray(bubbles) ? bubbles : []) {
        if (bubble.role === "user") {
          out.push({type: "user", text: bubble.content ?? "", at: Number(bubble.ts) || 0});
          continue;
        }
        const blocks = Array.isArray(bubble.blocks) ? bubble.blocks : [];
        const merged = [];

        for (const block of blocks) {
          const last = merged[merged.length - 1];
          if (block.type === "thinking" && last?.type === "thinking") {
            last.content = `${last.content}\n\n${block.content ?? ""}`;
            continue;
          }
          merged.push({...block});
        }

        let groupOpen = false;
        let groupTools = 0;
        let groupThinking = false;
        const settleHistoryGroup = () => {
          if (!groupOpen) {
            return;
          }
          const solo = groupTools === 1 && !groupThinking;
          state.group = {...state.group, live: false};
          out.push({type: "group:settle", collapse: !solo, unwrap: solo});
          groupOpen = false;
        };

        for (const block of merged) {
          if (block.type === "thinking") {
            if (!groupOpen) {
              state.group = {live: true, userToggled: false, tools: [], hasThinking: true};
              out.push({type: "group:start"});
              groupOpen = true;
              groupTools = 0;
              groupThinking = false;
            }
            groupThinking = true;
            state.group.hasThinking = true;
            const text = typeof block.content === "string" ? block.content : "";
            state.thinking = {startedAt: now, text, done: true, elapsed: 0};
            out.push(
              {type: "thinking:start", startedAt: now},
              {type: "thinking:update", text, capped: text.trim().length > 600},
              {type: "thinking:finish", elapsed: -1},
            );
          } else if (block.type === "toolCall") {
            if (!groupOpen) {
              state.group = {live: true, userToggled: false, tools: [], hasThinking: false};
              out.push({type: "group:start"});
              groupOpen = true;
              groupTools = 0;
              groupThinking = false;
            }
            const data = {
              alias: block.alias ?? block.toolCallId,
              success: block.success !== false,
              arguments: block.arguments,
              result: block.result,
            };
            groupTools += 1;
            state.group.tools.push(data);
            out.push({type: "tool:add", data});
          } else if (block.type === "response") {
            settleHistoryGroup();
            const text = typeof block.content === "string" ? block.content : "";
            state.agent = {open: true, text};
            out.push({type: "agent:start"}, {type: "agent:update", text});
            state.agent = {open: false, text: ""};
            out.push({type: "agent:close"});
          }
        }

        settleHistoryGroup();
      }
      return out;
    },

    reset,
  };
}
