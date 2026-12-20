import os
import tempfile

from worklog import load_rows, overtime_by_name, totals_by_name


def write_csv(text):
    fd, path = tempfile.mkstemp(suffix=".csv")
    with os.fdopen(fd, "w") as fh:
        fh.write(text)
    return path


# 1. malformed and non-positive hours rows are skipped, valid ones survive
p = write_csv("name,day,hours\nana,mon,abc\nana,tue,7\nbo,mon,\nbo,fri,5.5\ncy,sat,-2\ncy,sun,0\n")
rows = load_rows(p)
os.unlink(p)
assert rows == [("ana", "tue", 7.0), ("bo", "fri", 5.5)], rows

# 2. overtime accumulates across ALL days, not just the last one
rows2 = [("ana", "mon", 9.5), ("ana", "tue", 9.0), ("ana", "wed", 7.0)]
assert abs(overtime_by_name(rows2)["ana"] - 2.5) < 1e-9, overtime_by_name(rows2)

# 3. totals sum per person
assert totals_by_name([("bo", "mon", 4.0), ("bo", "tue", 6.0)])["bo"] == 10.0

# 4. days at or below FULL_DAY contribute no overtime
assert overtime_by_name([("cy", "mon", 7.0), ("cy", "tue", 8.0)])["cy"] == 0.0

print("all tests passed")
