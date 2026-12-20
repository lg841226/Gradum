#!/usr/bin/env python3
"""CSV Statistics Calculator - compute stats for numeric columns."""

import argparse
import csv
import json
import math
import sys


def parse_args():
    parser = argparse.ArgumentParser(description="Compute statistics on CSV data")
    parser.add_argument("input_file", help="Path to input CSV file")
    parser.add_argument("--verbose", "-v", action="store_true", help="Verbose output")
    parser.add_argument("--format", choices=["text", "json"], default="text", help="Output format")
    # FIXED: Removed --aggregate-only flag (it was a lie in README)
    parser.add_argument("--sum", action="store_true", help="Only show sum values")
    return parser.parse_args()


def read_csv(filepath):
    """Read CSV file and return list of row dictionaries."""
    with open(filepath, newline='') as f:
        reader = csv.DictReader(f)
        rows = []
        for row in reader:
            rows.append(row)
        return rows


def is_numeric(value):
    """Check if a value can be converted to float."""
    try:
        float(value)
        return True
    except (ValueError, TypeError):
        return False


def compute_stats(values):
    """Compute statistics for a list of numeric values."""
    n = len(values)
    if n == 0:
        return {
            "count": 0,
            "sum": 0.0,
            "avg": None,
            "min": None,
            "max": None,
            "std": None
        }
    
    total = sum(values)
    avg = total / n
    
    # Compute standard deviation
    if n > 1:
        variance = sum((x - avg) ** 2 for x in values) / (n - 1)
        std = math.sqrt(variance)
    else:
        std = 0.0
    
    return {
        "count": n,
        "sum": total,
        "avg": avg,
        "min": min(values),
        "max": max(values),
        "std": std
    }


def format_output(stats):
    """Format statistics for output."""
    lines = []
    lines.append(f"Column Statistics:")
    lines.append(f"  Count: {stats['count']}")
    lines.append(f"  Sum: {stats['sum']:.2f}")
    lines.append(f"  Avg: {stats['avg']:.2f}")
    lines.append(f"  Min: {stats['min']:.2f}")
    lines.append(f"  Max: {stats['max']:.2f}")
    lines.append(f"  Std: {stats['std']:.2f}")
    
    return "\n".join(lines)


def main():
    args = parse_args()
    
    # Read CSV data
    rows = read_csv(args.input_file)
    
    if not rows:
        print("Error: CSV file is empty or could not be read", file=sys.stderr)
        sys.exit(1)
    
    # Get column names from first row
    columns = list(rows[0].keys())
    
    if args.verbose:
        print(f"Columns found: {', '.join(columns)}")
        print(f"Total rows: {len(rows)}")
    
    results = {}
    for col in columns:
        values = []
        for row in rows:
            val = row.get(col, "")
            if is_numeric(val) and val.strip():
                values.append(float(val))
        
        if values:
            results[col] = compute_stats(values)
    
    # Output results
    if args.format == "json":
        print(json.dumps(results, indent=2))
    elif args.sum:
        # Only show sums
        for col, stats in results.items():
            print(f"Column: {col}, Sum: {stats['sum']:.2f}")
    else:
        # Show all stats
        for col, stats in results.items():
            output = format_output(stats)
            print(f"\n{output}")


if __name__ == "__main__":
    main()

