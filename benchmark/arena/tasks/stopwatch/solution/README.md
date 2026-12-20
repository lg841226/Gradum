# Timesheet

Aggregate a weekly timesheet CSV per person. Logic lives in `worklog.py`;
the CLI is `timesheet.py`.

## Usage

    python3 timesheet.py data/week.csv
    python3 timesheet.py data/week.csv --min-hours 13

## API

* `worklog.load_rows(path)` - parses the CSV into (name, day, hours) tuples;
  rows whose hours field is not a valid number, or whose hours are <= 0, are
  skipped.
* `worklog.totals_by_name(rows)` - dict of person -> total hours.
* `worklog.overtime_by_name(rows)` - dict of person -> overtime hours, summed
  over every day (each day's hours beyond 8.0).

## Notes

* Invalid or non-positive rows never crash the tool; if every row of a
  person is skipped, that person does not appear in the output.
* With `--min-hours N`, only people whose total is >= N are printed, and
  TOTAL is the sum of the printed people only.
