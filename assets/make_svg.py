"""Generate the app icon as SVG: a 3D-projected soccer ball inside rotation arrows."""
import math
import sys

PHI = (1 + 5 ** 0.5) / 2
S = 1024
CX = CY = S / 2


def norm(v):
    l = math.sqrt(sum(c * c for c in v))
    return tuple(c / l for c in v)


def sub(a, b): return tuple(x - y for x, y in zip(a, b))
def add(a, b): return tuple(x + y for x, y in zip(a, b))
def mul(a, k): return tuple(x * k for x in a)
def dot(a, b): return sum(x * y for x, y in zip(a, b))
def cross(a, b): return (a[1]*b[2]-a[2]*b[1], a[2]*b[0]-a[0]*b[2], a[0]*b[1]-a[1]*b[0])


# Icosahedron
ico = []
for a in (-1, 1):
    for b in (-PHI, PHI):
        ico += [(0, a, b), (a, b, 0), (b, 0, a)]
ico = [norm(v) for v in ico]
edge_len = min(math.dist(ico[0], v) for v in ico[1:])
edges = [(i, j) for i in range(12) for j in range(i + 1, 12)
         if abs(math.dist(ico[i], ico[j]) - edge_len) < 1e-6]
tris = [(i, j, k) for i in range(12) for j in range(i + 1, 12) for k in range(j + 1, 12)
        if (i, j) in edges and (j, k) in edges and (i, k) in edges]


def third(i, j):  # point 1/3 of the way from ico[i] to ico[j]
    return add(ico[i], mul(sub(ico[j], ico[i]), 1 / 3))


def order(points):
    c = norm(tuple(sum(p[k] for p in points) / len(points) for k in range(3)))
    ref = norm(sub(points[0], mul(c, dot(points[0], c))))
    ref2 = cross(c, ref)
    return sorted(points, key=lambda p: math.atan2(dot(p, ref2), dot(p, ref)))


faces = []  # (is_pentagon, [3d points])
for i in range(12):
    nbrs = [j for j in range(12) if (min(i, j), max(i, j)) in edges]
    faces.append((True, order([third(i, j) for j in nbrs])))
for (i, j, k) in tris:
    faces.append((False, order([third(i, j), third(j, i), third(j, k), third(k, j), third(k, i), third(i, k)])))


# Orientation: a pentagon faces the viewer, then a slight tilt for depth
def rot(axis, deg):
    a = math.radians(deg)
    c, s = math.cos(a), math.sin(a)
    if axis == 'x': return lambda p: (p[0], c*p[1]-s*p[2], s*p[1]+c*p[2])
    if axis == 'y': return lambda p: (c*p[0]+s*p[2], p[1], -s*p[0]+c*p[2])
    return lambda p: (c*p[0]-s*p[1], s*p[0]+c*p[1], p[2])


front = ico[0]
# Rotate ico[0] onto +z
ax = norm(cross(front, (0, 0, 1)))
ang = math.acos(dot(front, (0, 0, 1)))


def to_front(p):  # Rodrigues rotation
    c, s = math.cos(ang), math.sin(ang)
    return add(add(mul(p, c), mul(cross(ax, p), s)), mul(ax, dot(ax, p) * (1 - c)))


TILT_X = float(sys.argv[1]) if len(sys.argv) > 1 else -16
TILT_Y = float(sys.argv[2]) if len(sys.argv) > 2 else 14
SPIN = float(sys.argv[3]) if len(sys.argv) > 3 else 0
spin, tx, ty = rot('z', SPIN), rot('x', TILT_X), rot('y', TILT_Y)


def transform(p):
    return ty(tx(spin(to_front(p))))


faces = [(pent, [transform(p) for p in pts]) for pent, pts in faces]


def slerp_edge(a, b, n=24):
    a, b = norm(a), norm(b)
    return [norm(add(mul(a, 1 - t / n), mul(b, t / n))) for t in range(n)]


def sphere_polygon(pts):
    out = []
    for k in range(len(pts)):
        out += slerp_edge(pts[k], pts[(k + 1) % len(pts)])
    return out


def clip_front(poly):
    """Clip a spherical polygon to the visible hemisphere (z >= 0), following the rim."""
    res = []
    n = len(poly)
    for k in range(n):
        p, q = poly[k], poly[(k + 1) % n]
        pin, qin = p[2] >= 0, q[2] >= 0
        if pin: res.append(('p', p))
        if pin != qin:
            t = p[2] / (p[2] - q[2])
            x = norm((p[0] + (q[0]-p[0])*t, p[1] + (q[1]-p[1])*t, 0))
            res.append(('exit' if pin else 'enter', x))
    if not res: return []
    # Rotate so we start at an inside point, then fill rim arcs between exit -> enter
    out = []
    m = len(res)
    for k in range(m):
        kind, pt = res[k]
        out.append(pt)
        if kind == 'exit':
            nxt = next(res[(k + d) % m][1] for d in range(1, m + 1) if res[(k + d) % m][0] == 'enter')
            a0, a1 = math.atan2(pt[1], pt[0]), math.atan2(nxt[1], nxt[0])
            da = (a1 - a0 + math.pi) % (2 * math.pi) - math.pi  # shorter way round
            steps = max(2, int(abs(da) / 0.03))
            out += [(math.cos(a0 + da * s / steps), math.sin(a0 + da * s / steps), 0) for s in range(1, steps)]
    return out


def project(p, r, cx, cy):
    return (cx + p[0] * r, cy - p[1] * r)


def path(pts2d):
    return 'M' + ' L'.join(f'{x:.1f},{y:.1f}' for x, y in pts2d) + ' Z'


def ball_svg(cx, cy, r):
    pent_paths, seam_paths = [], []
    for pent, pts in faces:
        poly = clip_front(sphere_polygon(pts))
        if len(poly) < 3: continue
        d = path([project(p, r, cx, cy) for p in poly])
        (pent_paths if pent else seam_paths).append(d)
    seam_w = r * 0.022
    return f'''
  <g clip-path="url(#ballClip)">
    <circle cx="{cx}" cy="{cy}" r="{r}" fill="#FFFFFF"/>
    {''.join(f'<path d="{d}" fill="none" stroke="#2B2F33" stroke-width="{seam_w:.1f}" stroke-linejoin="round"/>' for d in seam_paths)}
    {''.join(f'<path d="{d}" fill="#1E2226" stroke="#1E2226" stroke-width="{seam_w:.1f}" stroke-linejoin="round"/>' for d in pent_paths)}
    <circle cx="{cx}" cy="{cy}" r="{r}" fill="url(#shade)"/>
    <ellipse cx="{cx - r*0.34}" cy="{cy - r*0.40}" rx="{r*0.36}" ry="{r*0.22}" fill="url(#gloss)" transform="rotate(-35 {cx - r*0.34} {cy - r*0.40})"/>
  </g>'''


def arrow_arc(cx, cy, R, start, end, w, color):
    """Clockwise arc (screen degrees, 0=right) ending in an arrowhead."""
    a0, a1 = math.radians(start), math.radians(end)
    head_len = w * 1.55
    a1_body = a1 - head_len / R * 0.85  # stop the stroke under the head
    p0 = (cx + R*math.cos(a0), cy + R*math.sin(a0))
    p1 = (cx + R*math.cos(a1_body), cy + R*math.sin(a1_body))
    large = 1 if (a1_body - a0) % (2*math.pi) > math.pi else 0
    tip_a = a1
    tip = (cx + R*math.cos(tip_a), cy + R*math.sin(tip_a))
    # Tangent direction (clockwise) at the base of the head
    base_a = a1 - head_len / R
    base = (cx + R*math.cos(base_a), cy + R*math.sin(base_a))
    nx, ny = math.cos(base_a), math.sin(base_a)  # radial unit
    hw = w * 1.15
    left = (base[0] + nx*hw, base[1] + ny*hw)
    right = (base[0] - nx*hw, base[1] - ny*hw)
    return (f'<path d="M{p0[0]:.1f},{p0[1]:.1f} A{R},{R} 0 {large} 1 {p1[0]:.1f},{p1[1]:.1f}" '
            f'fill="none" stroke="{color}" stroke-width="{w}" stroke-linecap="round"/>'
            f'<path d="M{tip[0]:.1f},{tip[1]:.1f} L{left[0]:.1f},{left[1]:.1f} L{right[0]:.1f},{right[1]:.1f} Z" '
            f'fill="{color}" stroke="{color}" stroke-width="{w*0.25:.1f}" stroke-linejoin="round"/>')


BALL_R = 200
RING_R = 268
RING_W = 30

svg = f'''<svg xmlns="http://www.w3.org/2000/svg" width="{S}" height="{S}" viewBox="0 0 {S} {S}">
  <defs>
    <linearGradient id="bg" x1="0" y1="0" x2="0" y2="1">
      <stop offset="0" stop-color="#43A047"/>
      <stop offset="1" stop-color="#1B5E20"/>
    </linearGradient>
    <radialGradient id="glow" cx="0.5" cy="0.46" r="0.5">
      <stop offset="0" stop-color="#FFFFFF" stop-opacity="0.16"/>
      <stop offset="1" stop-color="#FFFFFF" stop-opacity="0"/>
    </radialGradient>
    <radialGradient id="shade" cx="0.36" cy="0.32" r="0.78">
      <stop offset="0" stop-color="#000000" stop-opacity="0"/>
      <stop offset="0.6" stop-color="#000000" stop-opacity="0.06"/>
      <stop offset="1" stop-color="#0B2A10" stop-opacity="0.42"/>
    </radialGradient>
    <radialGradient id="gloss" cx="0.5" cy="0.5" r="0.5">
      <stop offset="0" stop-color="#FFFFFF" stop-opacity="0.75"/>
      <stop offset="1" stop-color="#FFFFFF" stop-opacity="0"/>
    </radialGradient>
    <filter id="shadow" x="-30%" y="-30%" width="160%" height="160%">
      <feGaussianBlur stdDeviation="14"/>
    </filter>
    <clipPath id="ballClip"><circle cx="{CX}" cy="{CY}" r="{BALL_R}"/></clipPath>
  </defs>
  <rect width="{S}" height="{S}" fill="url(#bg)"/>
  <rect width="{S}" height="{S}" fill="url(#glow)"/>
  <ellipse cx="{CX}" cy="{CY + 22}" rx="{BALL_R}" ry="{BALL_R}" fill="#0B2A10" opacity="0.45" filter="url(#shadow)"/>
  {ball_svg(CX, CY, BALL_R)}
  {arrow_arc(CX, CY, RING_R, 208, 334, RING_W, '#FFFFFF')}
  {arrow_arc(CX, CY, RING_R, 28, 154, RING_W, '#FFFFFF')}
</svg>'''

open('icon.svg', 'w').write(svg)
print('pentagons', sum(1 for f in faces if f[0]), 'hexagons', sum(1 for f in faces if not f[0]))
