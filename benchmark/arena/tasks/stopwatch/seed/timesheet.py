import argparse

from worklog import load_rows, totals_by_name, overtime_by_name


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
