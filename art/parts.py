# What art/cast.py and art/angel.py share: shapes, putting them together, and writing them down with the light that reaches each point.
import bpy, sys, math, os, json, struct, random
from mathutils import Vector, Matrix, Euler, bvhtree
ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__))); ARGS = sys.argv[sys.argv.index("--") + 1:] if "--" in sys.argv else []
TAU = math.tau
MAIN, TRIM, DARK, CLOTH, SHELL, SKIN, HAIR, METAL, GLOW, GLOW2, GLASS, WHITE = range(12)
BONES = dict(hip=.66, thigh=.33, shin=.33, wide=.125, chest=.47, shoulder=.31, upper=.26, fore=.28, neck=.035)

# ───── putting parts together
cast = {}; now = None
def begin(name): global now; now = cast[name] = {}
def T(x=0, y=0, z=0, rx=0, ry=0, rz=0, s=1): s = (s, s, s) if isinstance(s, (int, float)) else s; return Matrix.Translation((x, y, z)) @ Euler((rx, ry, rz), "YXZ").to_matrix().to_4x4() @ Matrix.Diagonal((*s, 1))
def put(bone, slot, mesh, at=None, flat=False):
    v, f = mesh; v = [Vector(p) for p in v]
    if at is not None:
        v = [at @ p for p in v]
        if at.determinant() < 0: f = [tuple(reversed(q)) for q in f]
    now.setdefault(bone, []).append((slot, v, f, flat))
def both(bone, slot, mesh, at=None, flat=False):
    """On the left as given, on the right mirrored. bone without its side: 'Up' becomes lUp and rUp; a middle bone gets both halves."""
    at = at or Matrix.Identity(4); m = Matrix.Diagonal((-1, 1, 1, 1)) @ at
    if bone in ("hips", "chest", "head", "crest"): put(bone, slot, mesh, at, flat); put(bone, slot, mesh, m, flat)
    else: put("l" + bone, slot, mesh, at, flat); put("r" + bone, slot, mesh, m, flat)

# ───── shapes
def smooth(rows, sub):
    if sub < 2: return rows
    out = []
    for i in range(len(rows) - 1):
        a, b, c, d = rows[max(i - 1, 0)], rows[i], rows[i + 1], rows[min(i + 2, len(rows) - 1)]
        for k in range(sub):
            t = k / sub; out.append(tuple(.5 * (2 * q + (r - p) * t + (2 * p - 5 * q + 4 * r - s) * t * t + (3 * q - p - 3 * r + s) * t ** 3) for p, q, r, s in zip(a, b, c, d)))
    return out + [rows[-1]]
def loft(rows, n=18, p=2.4, sub=2, a0=0, a1=TAU, wave=None, closed=True):
    """Rings on top of each other: (y, rx, rz[, x, z]). p above 2 makes them squarer; a0..a1 leaves them open (0 is the left, a quarter the front)."""
    rows = [tuple(map(float, (*r, 0, 0)[:5])) for r in rows]; rows = smooth(rows, sub); whole = abs(a1 - a0 - TAU) < 1e-6; m = n if whole else n + 1; v, f = [], []
    for j, (y, rx, rz, cx, cz) in enumerate(rows):
        for i in range(m):
            a = a0 + (a1 - a0) * i / n; c, s = math.cos(a), math.sin(a); k = (abs(c) ** p + abs(s) ** p) ** (-1 / p); w = 1 + (wave(a, j / (len(rows) - 1)) if wave else 0)
            v.append((cx + c * k * max(rx, 1e-4) * w, y, cz + s * k * max(rz, 1e-4) * w))
    up = rows[-1][0] > rows[0][0]
    for j in range(len(rows) - 1):
        for i in range(n):
            q = (j * m + i, (j + 1) * m + i, (j + 1) * m + (i + 1) % m, j * m + (i + 1) % m); f.append(q if up else q[::-1])
    if whole and closed:
        for j, turn in ((0, not up), (len(rows) - 1, up)):
            y, _, _, cx, cz = rows[j]; v.append((cx, y, cz)); c = len(v) - 1
            for i in range(n): q = (c, j * m + i, j * m + (i + 1) % n); f.append(q[::-1] if turn else q)
    return v, f
def pill(y0, y1, r0, r1, flat=1., n=14, p=2.2, ends=1., mid=None):
    """A limb from y0 down (or up) to y1 with round ends."""
    d = 1 if y1 > y0 else -1; rows = []
    for a in (0, .35, .7, 1): rows.append((y0 + d * r0 * ends * (1 - math.cos(a * math.pi / 2)) - 0, r0 * math.sin(a * math.pi / 2) + .001, r0 * flat * math.sin(a * math.pi / 2) + .001))
    if mid: rows.append(((y0 + y1) / 2, mid, mid * flat))
    for a in (1, .7, .35, 0): rows.append((y1 - d * r1 * ends * (1 - math.cos(a * math.pi / 2)), r1 * math.sin(a * math.pi / 2) + .001, r1 * flat * math.sin(a * math.pi / 2) + .001))
    return loft(rows, n, p, 1)
def ball(r, n=16, m=10): r = (r, r, r) if isinstance(r, (int, float)) else r; return loft([(-math.cos(i / m * math.pi) * r[1], math.sin(i / m * math.pi) * r[0], math.sin(i / m * math.pi) * r[2]) for i in range(m + 1)], n, 2, 1)
def dome(r, cut=.5, n=20, m=7, thick=.012):
    """The upper part of a ball, with an inside."""
    r = (r, r, r) if isinstance(r, (int, float)) else r; o = [(math.cos(i / m * math.pi * cut) * r[1], math.sin(i / m * math.pi * cut) * r[0], math.sin(i / m * math.pi * cut) * r[2]) for i in range(m + 1)]
    return loft(o + [(y - thick * .3 if i else y, a - thick, b - thick) for i, (y, a, b) in enumerate(reversed(o))], n, 2, 1, closed=False)
def tube(path, radii, n=8, flat=1., sub=3):
    pts = smooth([(*p, r) for p, r in zip(path, radii if isinstance(radii, (list, tuple)) else [radii] * len(path))], sub); v, f = [], []; last = None
    for j, q in enumerate(pts):
        p = Vector(q[:3]); a, b = Vector(pts[max(j - 1, 0)][:3]), Vector(pts[min(j + 1, len(pts) - 1)][:3]); t = (b - a).normalized()
        x = (last - t * last.dot(t)).normalized() if last else t.cross(Vector((0, 0, 1)) if abs(t.z) < .9 else Vector((1, 0, 0))).normalized(); last = x; y = t.cross(x)
        for i in range(n): a = i / n * TAU; v.append(p + x * math.cos(a) * max(q[3], .0008) + y * math.sin(a) * max(q[3], .0008) * flat)
    for j in range(len(pts) - 1):
        for i in range(n): f.append((j * n + i, j * n + (i + 1) % n, (j + 1) * n + (i + 1) % n, (j + 1) * n + i))
    for j in (0, len(pts) - 1): f.append(tuple(j * n + i for i in range(n))[:: -1 if j == 0 else 1])
    return v, f
def ring(R, r, tall=None, n=24, m=8, flat=1.):
    tall = tall or r; return [(math.cos(a) * (R + math.cos(b) * r), math.sin(b) * tall, math.sin(a) * (R + math.cos(b) * r) * flat) for a in (i / n * TAU for i in range(n)) for b in (j / m * TAU for j in range(m))], [(i * m + j, i * m + (j + 1) % m, ((i + 1) % n) * m + (j + 1) % m, ((i + 1) % n) * m + j) for i in range(n) for j in range(m)]
def slab(w, h, d, r=.012, seg=2):
    """A block with rounded edges, w h d from side to side."""
    me = bpy.data.meshes.new("b"); import bmesh; b = bmesh.new(); bmesh.ops.create_cube(b, size=1); bmesh.ops.scale(b, vec=(w, h, d), verts=b.verts); bmesh.ops.bevel(b, geom=list(b.edges), offset=min(r, w * .49, h * .49, d * .49), segments=seg, affect="EDGES", profile=.5)
    b.verts.ensure_lookup_table(); out = [tuple(v.co) for v in b.verts], [tuple(v.index for v in f.verts) for f in b.faces]; b.free(); bpy.data.meshes.remove(me); return out
def plate(line, thick=.02, bend=0., r=.006, rows=1):
    """A flat shape cut out of a sheet (x, y), its front at z 0; bend rolls it backwards round the y axis with that radius."""
    import bmesh; b = bmesh.new(); vs = [b.verts.new((x, y, 0)) for x, y in line]; f = b.faces.new(vs); f.normal_update()
    if f.normal.z < 0: f.normal_flip()
    if bend: # enough columns to roll it
        xs = [x for x, _ in line]; lo, hi = min(xs), max(xs)
        for i in range(1, 9): bmesh.ops.bisect_plane(b, geom=list(b.verts) + list(b.edges) + list(b.faces), plane_co=(lo + (hi - lo) * i / 9, 0, 0), plane_no=(1, 0, 0))
    g = bmesh.ops.extrude_face_region(b, geom=list(b.faces)); bmesh.ops.translate(b, vec=(0, 0, -thick), verts=[e for e in g["geom"] if isinstance(e, bmesh.types.BMVert)]); bmesh.ops.recalc_face_normals(b, faces=b.faces)
    if r: bmesh.ops.bevel(b, geom=[e for e in b.edges if e.calc_face_angle(0) > .7], offset=r, segments=1, affect="EDGES")
    if bend:
        for v in b.verts: a = v.co.x / bend; R = bend + v.co.z; v.co.x = math.sin(a) * R; v.co.z = math.cos(a) * R - bend
    b.verts.ensure_lookup_table(); out = [tuple(v.co) for v in b.verts], [tuple(v.index for v in f.verts) for f in b.faces]; b.free(); return out
def join(*ms):
    v, f = [], []
    for a, b in ms: k = len(v); v += list(a); f += [tuple(i + k for i in q) for q in b]
    return v, f
def moved(m, at): return [at @ Vector(p) for p in m[0]], m[1]
def star(r, k=.45, n=5): return [(math.sin(i / n * math.pi) * (r if i % 2 == 0 else r * k), math.cos(i / n * math.pi) * (r if i % 2 == 0 else r * k)) for i in range(n * 2)]
def rect(w, h, top=1., low=1.): return [(-w / 2 * low, -h / 2), (w / 2 * low, -h / 2), (w / 2 * top, h / 2), (-w / 2 * top, h / 2)]

META = ("eye", "lip", "screen", "cloth")

# ───── writing it down
def rays(n):
    g = (1 + 5 ** .5) / 2; out = []
    for i in range(n): z = 1 - (i + .5) / n; a = i * TAU / g; r = math.sqrt(1 - z * z); out.append((r * math.cos(a), r * math.sin(a), z))
    return out
RAYS = rays(40); os.makedirs(ROOT + "/public/cast", exist_ok=True)
def save(bones_of):
    for name, who in cast.items():
        where = bones_of(who); av, af = [], []
        for bone, parts in who.items():
            if bone in META or bone.endswith(("Eye", "Lash", "Brow")) or bone == "mouth": continue
            for _, v, f, _ in parts: k = len(av); av += [where[bone] @ p for p in v]; af += [tuple(i + k for i in q) for q in f]
        tree = bvhtree.BVHTree.FromPolygons(av, af); verts, index, ranges = bytearray(), [], {}; count = 0
        for bone, parts in who.items():
            if bone in META: continue
            start = len(index); w = where[bone]; soft = bone.endswith(("Eye", "Lash", "Brow")) or bone == "mouth"
            for slot, v, f, flat in parts:
                # points in one place share a normal; hard edges are kept where faces turn away from each other
                v = [Vector(p) for p in v]; fn = []; at = {}
                for q in f:
                    n = Vector((0, 0, 0))
                    for i in range(1, len(q) - 1): n += (v[q[i]] - v[q[0]]).cross(v[q[i + 1]] - v[q[0]])
                    fn.append(n)
                for k, q in enumerate(f):
                    for i in q: at.setdefault(tuple(round(c, 5) for c in v[i]), []).append(k)
                seen = {}
                for k, q in enumerate(f):
                    if fn[k].length < 1e-10: continue
                    me = fn[k].normalized(); ids = []
                    for i in q:
                        n = me if flat else sum((fn[j] for j in at[tuple(round(c, 5) for c in v[i])] if fn[j].length > 1e-10 and fn[j].normalized().dot(me) > .45), Vector((0, 0, 0))).normalized(); key = (tuple(round(c, 5) for c in v[i]), tuple(round(c, 1) for c in n))
                        if key not in seen:
                            o = w @ v[i]; wn = (w.to_3x3() @ n).normalized(); free = 1.
                            if not soft and slot not in (GLOW, GLOW2):
                                x = wn.orthogonal().normalized(); y = wn.cross(x); s = 0
                                for r in RAYS: hit = tree.ray_cast(o + wn * .004, x * r[0] + y * r[1] + wn * r[2], .22); s += 1 if hit[0] is None else min(1, hit[3] / .22) ** 1.2
                                free = s / len(RAYS)
                            verts += struct.pack("<hhhBBbbbb", *(max(-32767, min(32767, round(c * 32767))) for c in v[i]), slot, round(free * 255), *(round(c * 127) for c in n), 0); seen[key] = count; count += 1
                        ids.append(seen[key])
                    for i in range(1, len(ids) - 1): index += [ids[0], ids[i], ids[i + 1]]
            ranges[bone] = [start, len(index) - start]
        assert count < 65536, name
        head = json.dumps(dict(count=count, parts=ranges, **{k: who[k] for k in META if k in who}), separators=(",", ":")).encode(); head += b" " * (-len(head) % 4)
        with open(f"{ROOT}/public/cast/{name}.bin", "wb") as o: o.write(struct.pack("<I", len(head)) + head + verts + struct.pack(f"<{len(index)}H", *index))
        print("CAST", name, count, "points", len(index) // 3, "triangles", (len(verts) + len(index) * 2) // 1024, "KB")
