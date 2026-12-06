"""Generate or check CSS without launching Bend or refreshing screenshots."""
import argparse
import difflib
import os
from pathlib import Path
import subprocess
import tempfile

parser = argparse.ArgumentParser(description=__doc__)
parser.add_argument("--check", action="store_true")
args = parser.parse_args()
site = Path(__file__).resolve().parents[1]
target = site / "src/generated/chrome.css"
with tempfile.TemporaryDirectory() as directory:
    output = Path(directory) / "chrome.css"
    subprocess.run([site.parent / "scripts/test.sh", "--filter", "websiteChromeCSS"],
                   check=True, env={**os.environ, "BEND_WEBSITE_CHROME_CSS": str(output)})
    generated = output.read_bytes()
if args.check:
    existing = target.read_bytes() if target.exists() else b""
    if generated != existing:
        print("".join(difflib.unified_diff(existing.decode().splitlines(True),
                                           generated.decode().splitlines(True),
                                           fromfile=str(target), tofile="native Chrome")))
        raise SystemExit("Stale chrome metrics: run npm run chrome:generate.")
else:
    target.parent.mkdir(parents=True, exist_ok=True)
    target.write_bytes(generated)
