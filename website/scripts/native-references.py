"""Capture real Bend windows and controls at 2× on a macOS test desktop."""
from pathlib import Path
import os
import subprocess

site = Path(__file__).resolve().parents[1]
subprocess.run([str(site.parent / 'scripts/test.sh'), '--filter', 'websiteNativeReferences'],
               cwd=site.parent, check=True, env={**os.environ, 'BEND_WEBSITE_REFERENCES': str(site / 'tests/native')})
