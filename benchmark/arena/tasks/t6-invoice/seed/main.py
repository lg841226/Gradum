import argparse

from invoices import totals_by_vendor, grand_total


def main():
    parser = argparse.ArgumentParser(description="Summarize invoice CSVs")
    parser.add_argument("csv_path")
    args = parser.parse_args()

    for vendor, amount in sorted(totals_by_vendor(args.csv_path).items()):
        print(f"{vendor}: {amount:.2f}")
    print(f"TOTAL: {grand_total(args.csv_path):.2f}")


if __name__ == "__main__":
    main()
