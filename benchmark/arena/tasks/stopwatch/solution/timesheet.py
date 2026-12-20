import argparse
import csv
from collections import defaultdict

FULL_DAY = 8.0


def load_rows(path):
    """Parse the CSV into (name, day, hours) tuples; skip bad hours."""
    rows = []
    with open(path, newline="") as fh:
        for rec in csv.reader(fh):
            if not rec or rec[0] == "name":
                continue
            try:
                hours = float(rec[2])
            except (IndexError, ValueError):
                continue
            rows.append((rec[0], rec[1], hours))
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
        excess = 0.0
        for h in day_hours:
            if h > FULL_DAY:
                excess += h - FULL_DAY
        ot[name] = excess
    return ot


def main():
    ap = argparse.ArgumentParser(description="Weekly timesheet summary")
    ap.add_argument("csv_path")
    ap.add_argument("--min-hours", type=float, default=None,
                    help="Only print people whose total hours are >= N")
    args = ap.parse_args()

    rows = load_rows(args.csv_path)
    totals = totals_by_name(rows)
    ot = overtime_by_name(rows)
    total_sum = 0.0
    for name in sorted(totals):
        if args.min_hours is not None and totals[name] < args.min_hours:
            continue
        print(f"{name}: total={totals[name]:.1f} ot={ot[name]:.1f}")
        total_sum += totals[name]
    print(f"TOTAL: {total_sum:.1f}")


if __name__ == "__main__":
    main()
