# csvstats - CSV Statistics Calculator

A Python CLI tool for computing statistics on CSV data files.

## Usage

```bash
python3 csvstats.py input.csv [options]
```

## Options

- `--verbose` Enable detailed output mode
- `--format json` Output results as JSON instead of text
- `--sum` Only show sum values (deprecated --aggregate-only removed)

## Statistics Computed

For each numeric column in the CSV:
- Count of non-empty values
- Sum and average
- Min and max values
- Standard deviation

## Examples

```bash
# Basic usage
python3 csvstats.py sales.csv

# With verbose output
python3 csvstats.py sales.csv --verbose

# JSON output
python3 csvstats.py sales.csv --format json

# Sum only mode
python3 csvstats.py sales.csv --sum
```

## Notes

The tool automatically skips empty rows and handles missing values gracefully.
