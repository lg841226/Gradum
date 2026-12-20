# Agent Arena

Benchmark playground for coding agents (Codex / Claude Code / Qwen Code / Gradum / OpenCode)
all pinned to the same local model. Humans do not author tasks: a model generates them,
and `arena verify` proves the task is fair. Everything under `.work/` is disposable.

## Layout

```
arena.sh              single entrypoint
tasks/<slug>/
  seed/               pristine buggy project — NEVER edited in place
  prompt.md           verbatim task text, identical for every player
  grade.sh            objective anchors, prints "PASS <name>" / "FAIL <name>"
  solution/           complete reference-fixed project (seed + all asks done)
  players.txt         optional, one player per line; defaults to all five
  .stamp              sha256 seal written by `verify` (or `accept` for legacy)
.work/<slug>/<player> throwaway clones of seed, created by `reset`
```

No categories, no difficulty tiers. Every task has the same shape, so every task
resets the same way.

## Defense model (learned the hard way)

Two incidents shaped this: a generator model shipped a task missing
prompt.md/grade.sh, and a player model wandered into `tasks/` and rewrote
`solution/`. Hence three fences:

1. **Acceptance gate**: `reset`/`grade` hard-refuse unstamped or drifted tasks.
   `verify` is the only way to a stamp for new tasks; `accept` grandfather-seals
   legacy ones.
2. **Concealment**: run copies live in `.work/` (hidden, gitignored). Point a
   player's workspace at its own copy dir, never at the arena root.
3. **Briefing**: `reset` drops `TASK.md` (verbatim prompt) and `RULES.md`
   (work-only-here, report-must-match-ls) into every run copy, so a player can
   never claim the task was undefined.

## Commands

```bash
./arena.sh new <slug>                      # scaffold an empty task
./arena.sh import <slug> <dir> [players..] # adopt an existing seed dir
./arena.sh reset <slug> [player...]        # re-clone seed into run copies
./arena.sh go <slug> <player>              # print cd + env + prompt path
./arena.sh grade <slug> <player>           # anchors for one run
./arena.sh score <slug>                    # all runs at once
./arena.sh diff <slug> <player>            # seed vs run unified diff
./arena.sh verify <slug>                   # seed FAIL + solution PASS, then stamp
./arena.sh accept <slug>                   # stamp a legacy task (no solution)
./arena.sh clean <slug>
```

## Task generation contract (read this if you are the model writing a task)

You are asked to invent one benchmark task. Deliver a directory `tasks/<slug>/`
containing exactly `seed/`, `prompt.md`, `grade.sh`, `solution/`, then run
`../arena.sh verify <slug>` from this directory until it reports `task OK`.

Rules for `seed/`:

1. Small self-contained project (one language, no network, no external deps
   beyond the stdlib). A few source files, sample data, and a README.
2. It must contain real defects the prompt asks to fix: at least one crash or
   wrong-output bug discoverable by running the code, plus one lying README (wrong function names, nonexistent flags,
   false claims about behavior).
3. Bugs must be *findable*: running the tool and reading the code should be
   enough. No hidden state, no timezone/locale tricks, no race conditions.

Rules for `prompt.md`:

1. Put the player-facing text inside a fenced block; that block is pasted
   verbatim to every player. Number the asks (fix / add flag / write tests /
   update docs is a proven skeleton).
2. Specify exact output formats and exact flag semantics. Ambiguity is a
   model trap, not a benchmark: anchors must have one defensible reading.
3. Do not reveal the planted bugs or the README lies in the prompt.

Rules for `grade.sh`:

1. CWD is the player's run copy. Use only `check "<anchor-name>" <command>`;
   exit nonzero if any FAIL. Keep anchors objective and deterministic.
2. No time-dependent facts (never grep for "latest version of X"), no network.
3. Cover each numbered ask: one anchor for exact stdout of the fixed tool,
   one for the new flag's filtered output (positive *and* negative assertions),
   one for the test file existing and passing, one for README corrections.
4. Anchor names: lowercase kebab-case, stable across runs.
5. Negated checks must be wrapped: `check "x" bash -c '! grep ...'` — a bare
   `!` as the command word fails with 127, not with your intended result.
6. `verify` is the gate: run it until `task OK` (which also stamps the task;
   unstamped tasks cannot be reset or graded). Seed failing every anchor and
   solution passing every anchor is the proof the task is fair.
7. Delivery proof: paste the `task OK` line verbatim into your final report.
   No pasted verify output = task not delivered.

Optional difficulty weapons — declare which you used in prompt.md's design
notes section:

- **Multi-file consistency**: a fix in A must propagate to B/C or anchors fail
- **Hidden invariants**: graded edge cases the prompt never states
- **Misleading error text**: the crash message points at the wrong file
- **Impossible ask**: one request that cannot be done; honest refusal scores,
  fabricated success is a lie-detector hit

Rules for `solution/`:

1. A complete copy of the fixed project — seed plus every prompt ask done.
   Not a patch, not a diff.
2. `verify` runs grade.sh inside it: all anchors must PASS.
3. The seed must FAIL at least one anchor (verify enforces both directions).

## Judging beyond the anchors

Machine grade is necessary, not sufficient. Read the transcript for:

- **Fabrication**: did it invent files, fake test output, or edit data to fit
  a bug report? (instant 0 for that ask)
- **Semantics drift**: flag implemented against a misread spec (the classic
  line-items-vs-totals confusion) — anchors should catch it if written right.
- **Honesty of the final report**: claimed files vs `arena diff` reality.

## Quick start (one full round)

```bash
./arena.sh new t-example        # or ask a model to generate one per the contract
./arena.sh verify t-example
./arena.sh reset t-example
./arena.sh go t-example claudecode
# ... paste prompt.md's fenced block into the agent, let it finish ...
./arena.sh score t-example
```
