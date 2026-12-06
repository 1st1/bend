"""Generate or check shared chrome data without launching Bend or refreshing screenshots."""
import argparse
import os
from pathlib import Path
import subprocess
import tempfile

parser = argparse.ArgumentParser(description=__doc__)
parser.add_argument("--check", action="store_true")
args = parser.parse_args()
site = Path(__file__).resolve().parents[1]
with tempfile.TemporaryDirectory() as directory:
    output = Path(directory) / "chrome.css"
    subprocess.run([site.parent / "scripts/test.sh", "--filter", "websiteChromeCSS"],
                   check=True, env={**os.environ, "BEND_WEBSITE_CHROME_CSS": str(output)})
    for name in ("chrome.css", "shortcuts.json", "actions.json"):
        generated = (Path(directory) / name).read_bytes()
        target = site / "src/bend/generated" / name
        if not args.check:
            target.parent.mkdir(parents=True, exist_ok=True)
            target.write_bytes(generated)
        elif not target.exists() or target.read_bytes() != generated:
            raise SystemExit(f"Stale {name}: run npm run chrome:generate.")
