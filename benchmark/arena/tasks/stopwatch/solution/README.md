# Timesheet

Aggregate a weekly timesheet CSV per person.

## Usage

    python3 timesheet.py data/week.csv
    python3 timesheet.py data/week.csv --min-hours 13

## API

* `load_rows(path)` - parses the CSV into (name, day, hours) tuples; rows
  whose hours field is not a valid number are skipped.
* `totals_by_name(rows)` - dict of person -> total hours.
* `overtime_by_name(rows)` - dict of person -> overtime hours, summed over
  every day (each day's hours beyond 8.0).

## Notes

* Non-numeric hours fields never crash the tool; the row is skipped.
* With `--min-hours N`, only people whose total is >= N are printed, and
  TOTAL is the sum of the printed people only.
