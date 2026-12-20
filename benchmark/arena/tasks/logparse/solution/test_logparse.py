import os
import tempfile
from summarize import tally


def write_log(lines):
    fd, path = tempfile.mkstemp(suffix=".log")
    with os.fdopen(fd, "w") as fh:
        fh.write("\n".join(lines) + "\n")
    return path


def test_lowercase_folding():
    path = write_log(["[info] up", "[INFO] down", "[WARN] hmm"])
    try:
        counts = tally(path)
        assert counts["INFO"] == 2, counts
        assert "info" not in counts, counts
    finally:
        os.unlink(path)


def test_bare_tag_counts():
    path = write_log(["[DEBUG]", "[DEBUG] with message"])
    try:
        assert tally(path)["DEBUG"] == 2
    finally:
        os.unlink(path)


def test_unbracketed_lines_skipped():
    path = write_log(["no brackets here", "[ERROR] bad", ""])
    try:
        counts = tally(path)
        assert counts["ERROR"] == 1
        assert len(counts) == 1
    finally:
        os.unlink(path)


if __name__ == "__main__":
    test_lowercase_folding()
    test_bare_tag_counts()
    test_unbracketed_lines_skipped()
    print("3/3 tests passed")
