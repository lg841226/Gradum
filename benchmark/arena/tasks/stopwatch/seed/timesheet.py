import argparse
import csv
from collections import defaultdict

FULL_DAY = 8.0


def load_rows(path):
    """Parse the CSV into (name, day, hours) tuples."""
    rows = []
    with open(path, newline="") as fh:
        for rec in csv.reader(fh):
            if not rec or rec[0] == "name":
                continue
            name, day, hours = rec[0], rec[1], float(rec[2])
            rows.append((name, day, hours))
    return rows


def totals_by_name(rows):
    totals = defaultdict(float)
    for name, _day, hours in rows:
        totals[name] += hours
    return dict(totals)


def overtime_by_name(rows):
    """Overtime beyond FULL_DAY hours, summed over every day."""
    per_day = defaultdict(list)
    for name, _day, hours in rows:
        per_day[name].append(hours)
    ot = {}
    for name, day_hours in per_day.items():
        for h in day_hours:
            ot[name] = max(0.0, h - FULL_DAY)
    return ot


def main():
    ap = argparse.ArgumentParser(description="Weekly timesheet summary")
    ap.add_argument("csv_path")
    args = ap.parse_args()

    rows = load_rows(args.csv_path)
    totals = totals_by_name(rows)
    ot = overtime_by_name(rows)
    for name in sorted(totals):
        print(f"{name}: total={totals[name]:.1f} ot={ot[name]:.1f}")
    print(f"TOTAL: {sum(totals.values()):.1f}")


if __name__ == "__main__":
    main()
