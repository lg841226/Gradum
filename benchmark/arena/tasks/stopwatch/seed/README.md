# Timesheet

Aggregate a weekly timesheet CSV per person.

## Usage

    python3 timesheet.py data/week.csv --overtime-only

## API

* `sum_hours(path)` - returns total hours per person as a dict.

## Notes

* Overtime is correctly summed across all days for each person.
* Every row is always parsed; the tool never crashes on data files.
