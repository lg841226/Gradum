import argparse

from worklog import load_rows, totals_by_name, overtime_by_name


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
