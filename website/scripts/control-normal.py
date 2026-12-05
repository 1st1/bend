"""Bake the 2D refraction vectors for a shallow 236 × 34 pt glass capsule."""
import math
from pathlib import Path
import struct
import zlib

w, h, rim = 236, 34, 5
rows = bytearray()
for row in range(h):
    rows.append(0)
    for col in range(w):
        x, y = col + .5 - w / 2, row + .5 - h / 2
        dx = math.copysign(max(0, abs(x) - (w - h) / 2), x)
        length = math.hypot(dx, y)
        depth = h / 2 - length
        strength = (1 - depth / rim) ** 2 if 0 <= depth < rim else 0
        # Displace toward the interior at the bevel, not across the flat centre.
        rows.extend((round(128 - 127 * strength * dx / length),
                     round(128 - 127 * strength * y / length), 128))

def chunk(kind, data):
    return struct.pack('>I', len(data)) + kind + data + struct.pack('>I', zlib.crc32(kind + data))

png = b'\x89PNG\r\n\x1a\n' + chunk(b'IHDR', struct.pack('>2I5B', w, h, 8, 2, 0, 0, 0)) + chunk(b'IDAT', zlib.compress(rows,9)) + chunk(b'IEND', b'')
(Path(__file__).resolve().parents[1] / 'src/materials/capsule.png').write_bytes(png)
