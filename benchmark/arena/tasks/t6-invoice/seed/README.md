# Invoice Tool

A CLI for summarizing invoice CSV files.

## Usage

    python3 main.py data/sample.csv

## API

Call `sum_by_vendor(path)` to get per-vendor totals.
The `--filter` flag hides rows below an amount.

## Notes

Amounts must be plain numbers; currency symbols are not supported
and will crash the parser.
