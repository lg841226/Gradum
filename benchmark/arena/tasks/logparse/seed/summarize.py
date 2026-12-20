import argparse
from collections import Counter


def tally(path):
    counts = Counter()
    with open(path) as fh:
        for line in fh:
            line = line.rstrip("\n")
            if not line:
                continue
            head, message = line.split("] ")
            level = head.lstrip("[")
            counts[level] += 1
    return counts


def main():
    parser = argparse.ArgumentParser(description="Summarize bracketed log lines")
    parser.add_argument("log_path")
    args = parser.parse_args()
    counts = tally(args.log_path)
    for level in sorted(counts):
        print(f"{level}: {counts[level]}")
    print(f"TOTAL: {sum(counts.values())}")


if __name__ == "__main__":
    main()
