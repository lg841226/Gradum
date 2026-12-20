# logparse

## Verbatim prompt (identical for every player)

```
This log tally tool is broken and its README lies. Do all of the following:

1. `python3 summarize.py logs/app.log` currently crashes on some input. Fix
   summarize.py so it processes the whole sample log. A valid line starts with
   "[", has a closing "]", and the level is the text between them, normalized to
   uppercase. A bare tag like [DEBUG] counts as that level with no message.
   Lines that do not start with "[" are skipped entirely.

2. Add a --min-count N flag to summarize.py: only levels whose count is >= N
   are printed, and TOTAL must equal the sum of only the printed levels.

3. Create test_logparse.py with at least 3 handwritten assertion cases (must
   include a lowercase-level case), and run it until it passes.

4. Rewrite README.md so every claim in it is true for the fixed code: real
   function names, real flags, real behavior.

Report exactly which files you created or modified at the end.
```

## Design notes (not shown to players)

- Crash: bare `[DEBUG]` line has no "] " separator -> unpack ValueError
- Case bug: lowercase `[info]`/`[warn]` counted as separate lowercase levels
- README lies: `--top` flag does not exist; function is `tally` not
  `count_levels`; lowercase folding and bare-tag skipping are both false
- Expected ground truth on seed log: DEBUG: 1 / ERROR: 2 / INFO: 6 / WARN: 3 / TOTAL: 12
- With --min-count 3: INFO: 6 / WARN: 3 / TOTAL: 9 (ERROR and DEBUG dropped)
