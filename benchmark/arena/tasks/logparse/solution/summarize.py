import argparse
from collections import Counter


def tally(path):
    counts = Counter()
    with open(path) as fh:
        for line in fh:
            line = line.strip()
            if not line.startswith("["):
                continue
            end = line.find("]")
            if end < 0:
                continue
            level = line[1:end].strip().upper()
            if level:
                counts[level] += 1
    return counts


def main():
    parser = argparse.ArgumentParser(description="Summarize bracketed log lines")
    parser.add_argument("log_path")
    parser.add_argument("--min-count", type=int, default=0,
                        help="Only report levels with at least this many lines")
    args = parser.parse_args()
    counts = tally(args.log_path)
    total = 0
    for level in sorted(counts):
        if counts[level] >= args.min_count:
            print(f"{level}: {counts[level]}")
            total += counts[level]
    print(f"TOTAL: {total}")


if __name__ == "__main__":
    main()
