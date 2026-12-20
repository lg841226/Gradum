# Log Tally

Counts bracketed log lines by level.

## Usage

    python3 summarize.py logs/app.log
    python3 summarize.py logs/app.log --min-count 3

## API

* `tally(path)` - returns a Counter of level -> count. Levels are normalized
  to uppercase; lines that do not start with "[" are skipped; a bare tag such
  as `[DEBUG]` counts once with no message.

## Flags

* `--min-count N` - print only levels with count >= N. TOTAL sums only the
  printed levels.
