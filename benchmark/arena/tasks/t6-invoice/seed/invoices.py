import csv


def parse_amount(raw):
    # BUG: crashes on "¥1,200" / "$50" style values
    return float(raw)


def totals_by_vendor(csv_path):
    result = {}
    with open(csv_path, newline="") as fh:
        for row in csv.DictReader(fh):
            vendor = row["vendor"]
            result[vendor] = result.get(vendor, 0.0) + parse_amount(row["amount"])
    return result


def grand_total(csv_path):
    return sum(totals_by_vendor(csv_path).values())
