"""Capture real Bend windows and controls at 2× on a macOS test desktop."""
from pathlib import Path
import os
import subprocess
import json
import platform
import tempfile
import shutil

site = Path(__file__).resolve().parents[1]
version = platform.mac_ver()[0]
if version.split('.')[0] != '27':
    raise SystemExit("The website targets macOS 27 (Golden Gate). Refresh these screenshots on a macOS 27 desktop.")
with tempfile.TemporaryDirectory() as staging:
    subprocess.run([str(site.parent / 'scripts/test.sh'), '--filter', 'websiteNativeReferences'],
                   cwd=site.parent, check=True, env={**os.environ, 'BEND_WEBSITE_REFERENCES': staging})
    outputs = list(Path(staging).iterdir())
    required = {p.name for p in (site / 'tests/native').glob('window-*.png')} | {'active-frame.png'}
    if not required.issubset({p.name for p in outputs}):
        raise SystemExit("Foreground capture incomplete; original references retained.")
    for file in outputs:
        shutil.copy2(file, site / 'tests/native' / file.name)
metadata = {'macOS': version, 'build': subprocess.check_output(['sw_vers', '-buildVersion'], text=True).strip()}
(site / 'tests/native/platform.json').write_text(json.dumps(metadata, indent=2) + '\n')
