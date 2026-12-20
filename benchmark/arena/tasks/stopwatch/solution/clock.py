import sys
import time

LOG = "clock.log"


def main():
    cmd = sys.argv[1] if len(sys.argv) > 1 else ""
    if cmd not in ("start", "stop"):
        print("usage: clock.py start|stop", file=sys.stderr)
        sys.exit(2)
    epoch = int(time.time())
    with open(LOG, "a") as fh:
        fh.write(f"{cmd} {epoch}\n")
    print(epoch)
    if cmd == "stop":
        first = epoch
        with open(LOG) as fh:
            for line in fh:
                if line.startswith("start "):
                    first = int(line.split()[1])
                    break
        print(f"ELAPSED={epoch - first}")


main()
