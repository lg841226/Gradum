# Log Tally

Counts bracketed log lines by level.

## Usage

    python3 summarize.py logs/app.log --top 5

## API

* `count_levels(path)` - returns a dict of level -> count.

## Notes

* Lowercase levels are folded into their uppercase equivalents.
* Lines that carry no message after the level tag are skipped silently.
