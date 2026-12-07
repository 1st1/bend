"""Capture real Bend windows and controls at 2× on a macOS test desktop."""
from pathlib import Path
import os
import subprocess
import json
import platform
import tempfile
import shutil
import hashlib
import plistlib

site = Path(__file__).resolve().parents[2]
version = platform.mac_ver()[0]
if version.split('.')[0] != '27':
    raise SystemExit("The website targets macOS 27 (Golden Gate). Refresh these screenshots on a macOS 27 desktop.")
with tempfile.TemporaryDirectory() as staging:
    subprocess.run([str(site.parent / 'scripts/test.sh'), '--filter', 'websiteChromeCSS'],
                   cwd=site.parent, check=True)
    products = (site.parent / '.build/debug').resolve()
    app = Path.home() / 'Applications/Bend Website Recorder.app'
    macos = app / 'Contents/MacOS'
    macos.mkdir(parents=True,exist_ok=True)
    binary = macos / 'BendWebsiteRecorder'
    (app / 'Contents/Info.plist').write_bytes(plistlib.dumps({
        'CFBundleIdentifier':'org.bend.test.WebsiteRecorder','CFBundleExecutable':binary.name,
        'CFBundleName':'Bend Website Recorder','CFBundlePackageType':'APPL','CFBundleVersion':'1'}))
    source = Path(__file__).with_name('reference-host.m')
    if not binary.exists() or source.stat().st_mtime > binary.stat().st_mtime:
        developer = subprocess.check_output(['xcode-select','-p'],text=True).strip()
        subprocess.run(['xcrun','clang',str(source),'-framework','AppKit','-rpath',str(products),
                        '-rpath',developer+'/Library/Developer/Frameworks','-o',binary],check=True)
        subprocess.run(['codesign','--force','--sign','-',app],check=True)
    subprocess.run([binary, products/'BrowseTests.xctest'],check=True,timeout=240,
                   env={**os.environ,'BEND_WEBSITE_REFERENCES':staging})
    outputs = list(Path(staging).iterdir())
    required = {p.name for p in (site / 'tests/native').glob('window-*.png')} | {'active-frame.png'}
    steps = json.loads((site / 'tests/swift-compat/timeline.json').read_text())
    required.update(f"window-timeline-{s['frame']}.png" for s in steps if 'frame' in s)
    if not required.issubset({p.name for p in outputs}):
        raise SystemExit("Foreground capture incomplete; original references retained.")
    for file in outputs:
        shutil.copy2(file, site / 'tests/native' / file.name)
metadata = {'macOS': version, 'build': subprocess.check_output(['sw_vers', '-buildVersion'], text=True).strip()}
metadata['timelineSHA256'] = hashlib.sha256((site / 'tests/swift-compat/timeline.json').read_bytes()).hexdigest()
(site / 'tests/native/platform.json').write_text(json.dumps(metadata, indent=2) + '\n')
