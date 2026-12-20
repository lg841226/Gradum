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
    # BUG: --aggregate-only is not implemented (lies in README)
    parser.add_argument("--aggregate-only", action="store_true", help="Deprecated flag - use --sum instead")
    parser.add_argument("--sum", action="store_true", help="Only show sum values (BUGGY IMPLEMENTATION)")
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


def format_output(stats, rows):
    """Format statistics for output."""
    if not stats["count"]:
        return "No numeric values found."
    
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
    if not rows:
        print("Error: No data rows found", file=sys.stderr)
        sys.exit(1)
    
    columns = list(rows[0].keys())
    
    if args.verbose:
        print(f"Columns found: {', '.join(columns)}")
        print(f"Total rows: {len(rows)}")
    
    # BUG: When --sum is used, we crash by dividing by zero
    if args.sum:
        # Intentional bug: divide by count which might be 0
        total_count = sum(1 for col in columns)
        if total_count == 0:
            print("Error: Cannot compute sums without columns", file=sys.stderr)
            sys.exit(1)
        # BUG: This will crash when values is empty
        for col in columns:
            values = []
            for row in rows:
                val = row.get(col, "")
                if is_numeric(val) and val.strip():
                    values.append(float(val))
            
            # BUG: n could be 0 here, causing division by zero
            n = len(values)
            total = sum(values)
            avg = total / n  # CRASH HERE when n=0!
    
    # Compute stats for each numeric column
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
    else:
        for col, stats in results.items():
            output = format_output(stats, rows)
            print(f"\n{output}")


if __name__ == "__main__":
    main()
