"""Generate original layered relief artwork. Deterministic; no remote image service."""
import math,random
from pathlib import Path
rng=random.Random(24)
W,H=960,400
s=['<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 960 400" preserveAspectRatio="xMidYMid slice"><defs><linearGradient id="sky" x2="0" y2="1"><stop stop-color="#aebdb1"/><stop offset="1" stop-color="#e8d9b2"/></linearGradient><filter id="grain"><feTurbulence type="fractalNoise" baseFrequency=".63" numOctaves="3" stitchTiles="stitch"/></filter></defs><path fill="url(#sky)" d="M0 0h960v400H0z"/><circle cx="705" cy="82" r="38" fill="#f5e5bb"/>']
for idx,col in enumerate(['#9caea0','#839b8e','#657f73','#536d62','#344f44','#283f35']):
 xs=range(-10,975,5);phase=rng.random()*12;base=138+idx*39
 points=[(x,base+36*math.sin(x/133+phase)+15*math.cos(x/46+phase)+6*math.sin(x/20+phase)+2*math.cos(x/7)) for x in xs];path=' '.join(f'{x},{y:.1f}' for x,y in points)
 s.append(f'<path fill="{col}" d="M{path} L975,410H-10Z"/>');
 for j in range(1,12):
  line=' '.join(f'{x},{y+j*(3.4+2*math.sin(x/105+phase)):.1f}' for x,y in points)
  s.append(f'<polyline points="{line}" fill="none" stroke="#eadbb7" stroke-opacity=".14" stroke-width=".8"/>')
s.append('<path opacity=".07" filter="url(#grain)" d="M0 0h960v400H0z"/></svg>');(Path(__file__).resolve().parents[1]/'public/ridge.svg').write_text(''.join(s))
