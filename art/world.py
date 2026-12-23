# Builds the world around the Blob, bakes its light and writes public/world/world.bin.
#   blender -b -P art/world.py -- [preview]
# The file (gzip): u32 vertices, u32 indices, f32 scale, then per vertex i16[4] x y z + motion group, u8[4] day light,
# u8[4] night light + how much of the member's own light reaches it, then u16 indices, then lights: f32[6] x y z group size warm. Y is up.
import bpy, sys, math, random, gzip, os, struct
import numpy as np
from mathutils import Vector, noise, Matrix
ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
ARGS = sys.argv[sys.argv.index("--") + 1:] if "--" in sys.argv else []
random.seed(11)
bpy.ops.wm.read_factory_settings(use_empty=True)
S = bpy.context.scene
LAKE = 42

# ---------- materials ----------
MATS = {}
def mat(name, color, emit=None, power=0.0, kind="plain"):
    m = bpy.data.materials.new(name); m.use_nodes = True
    b = next(n for n in m.node_tree.nodes if n.type == "BSDF_PRINCIPLED")
    b.inputs["Base Color"].default_value = (*color, 1); b.inputs["Roughness"].default_value = 0.85
    MATS[name] = (m, b, emit or color, power, kind); return m
def hexc(h): return tuple(((int(h[i:i+2], 16) / 255) ** 2.2) for i in (0, 2, 4))
mat("grass", hexc("8f6be0")); mat("grass2", hexc("b58cf0")); mat("rock", hexc("6a4a9c")); mat("peak", hexc("7d62c4")); mat("snow", hexc("f0e6ff"))
mat("trunk", hexc("5b3a78")); mat("leaf", hexc("e07be8")); mat("leaf2", hexc("a565f2")); mat("leaf3", hexc("ff9fd6")); mat("stem", hexc("efdcff"))
mat("wood", hexc("7a4d8c")); mat("wall", hexc("f3e4ff")); mat("roof", hexc("7a3fd0")); mat("metal", hexc("c9b4e8")); mat("sand", hexc("d9bff5"))
# Lights in the member's own colour / warm lights that stay warm.
mat("cap", hexc("c46cff"), (1, 1, 1), 3.2, "own"); mat("crystal", hexc("c9a0ff"), (1, 1, 1), 4.5, "own"); mat("fall", hexc("e8ccff"), (1, 1, 1), 1.6, "own"); mat("fruit", hexc("ffd0ff"), (1, 1, 1), 9.0, "own")
mat("lamp", hexc("ffd9a0"), (1.0, 0.50, 0.17), 9.0, "warm"); mat("window", hexc("ffd9a0"), (1.0, 0.52, 0.2), 6.0, "warm")

PARTS = []; LIGHTS = []
def shine(at, group, size, warm): LIGHTS.append((at[0], at[2], -at[1], group, size, warm))
def add(name, verts, faces, material, group=0, smooth=True, split=False):
    me = bpy.data.meshes.new(name); me.from_pydata(verts, [], faces)
    mats = material if isinstance(material, list) else [material]
    for m in mats: me.materials.append(MATS[m][0])
    if smooth: me.polygons.foreach_set("use_smooth", [True] * len(me.polygons))
    k = me.attributes.new("kind", "FLOAT", "POINT"); k.data.foreach_set("value", [{"own": 1.0, "warm": 2.0}.get(MATS[mats[0]][4], 0.0)] * len(me.vertices))
    a = me.attributes.new("grp", "FLOAT", "POINT"); a.data.foreach_set("value", [float(group)] * len(me.vertices))
    o = bpy.data.objects.new(name, me); S.collection.objects.link(o); PARTS.append(o)
    if split:
        o.modifiers.new("s", "EDGE_SPLIT").split_angle = math.radians(20)
    return o
def n3(x, y, z=0.0, o=4): return noise.fractal(Vector((x, y, z)), 1.0, 2.0, o)

import bmesh
def ico(sub):
    b = bmesh.new(); bmesh.ops.create_icosphere(b, subdivisions=sub, radius=1); b.verts.ensure_lookup_table()
    r = ([v.co.copy() for v in b.verts], [[v.index for v in f.verts] for f in b.faces]); b.free(); return r
ICO = {i: ico(i) for i in (1, 2, 3, 4)}
def ball(at, r, material, group=0, sub=2, rough=0.0, seed=0.0, squash=(1, 1, 1)):
    vs, fs = ICO[sub]; out = []
    for v in vs:
        k = 1 + rough * n3(v.x * 1.6 + seed, v.y * 1.6, v.z * 1.6 + seed, 2)
        out.append((at[0] + v.x * r * k * squash[0], at[1] + v.y * r * k * squash[1], at[2] + v.z * r * k * squash[2]))
    add("ball", out, fs, material, group)
def tube(points, radii, material, group=0, sides=8, cap=True):
    vs, fs = [], []
    for i, (p, r) in enumerate(zip(points, radii)):
        p = Vector(p); d = (Vector(points[min(i + 1, len(points) - 1)]) - Vector(points[max(i - 1, 0)])).normalized()
        a = d.orthogonal().normalized(); b = d.cross(a)
        for s in range(sides):
            t = s / sides * math.tau; vs.append(p + a * math.cos(t) * r + b * math.sin(t) * r)
    for i in range(len(points) - 1):
        for s in range(sides):
            q = (s + 1) % sides; fs.append((i * sides + s, i * sides + q, (i + 1) * sides + q, (i + 1) * sides + s))
    if cap: fs.append(tuple(range((len(points) - 1) * sides, len(points) * sides)))
    add("tube", vs, fs, material, group)
def lathe(at, profile, material, group=0, sides=20, bend=None):
    vs, fs = [], []
    for r, z in profile:
        for s in range(sides):
            t = s / sides * math.tau; k = 1 + (bend(t, z) if bend else 0)
            vs.append((at[0] + math.cos(t) * r * k, at[1] + math.sin(t) * r * k, at[2] + z))
    for i in range(len(profile) - 1):
        for s in range(sides):
            q = (s + 1) % sides; fs.append((i * sides + s, i * sides + q, (i + 1) * sides + q, (i + 1) * sides + s))
    add("lathe", vs, fs, material, group)
def box(at, size, material, group=0, turn=0.0):
    x, y, z = (n / 2 for n in size); c, s = math.cos(turn), math.sin(turn)
    vs = [(at[0] + a * x * c - b * y * s, at[1] + a * x * s + b * y * c, at[2] + d * z) for a in (-1, 1) for b in (-1, 1) for d in (-1, 1)]
    fs = [(0, 1, 3, 2), (4, 6, 7, 5), (0, 4, 5, 1), (2, 3, 7, 6), (0, 2, 6, 4), (1, 5, 7, 3)]
    fv, ff = [], []
    for f in fs: ff.append(tuple(range(len(fv), len(fv) + 4))); fv += [vs[i] for i in f]
    add("box", fv, ff, material, group, smooth=False)

# ---------- things that stand somewhere ----------
def tree(at, h=5.0, group=0, sub=2, leaf=None, own=0):
    leaf = leaf or random.choice(["leaf", "leaf2", "leaf3"]); lean = Vector((random.uniform(-.12, .12), random.uniform(-.12, .12), 0)) * h
    p = Vector(at); top = p + lean + Vector((0, 0, h * .55))
    tube([p - Vector((0, 0, .4)), p + lean * .3 + Vector((0, 0, h * .25)), top], [h * .075, h * .045, h * .03], "trunk", group, 7)
    for i in range(3):
        a = i * 2.2 + random.random(); d = h * .17 if i else 0
        ball(top + Vector((math.cos(a) * d, math.sin(a) * d, h * (.16 if not i else random.uniform(-.02, .16)))), h * (.27 if not i else random.uniform(.17, .22)), leaf, group, sub, .28, random.random() * 9, (1, 1, .86))
    for i in range(own):
        a = random.random() * math.tau; ball(top + Vector((math.cos(a) * h * .28, math.sin(a) * h * .28, h * random.uniform(-.05, .2))), h * .026, "fruit", group, 1)
def mushroom(at, h=3.0, group=0, lean=None):
    p = Vector(at); lean = lean or Vector((random.uniform(-.2, .2), random.uniform(-.2, .2), 0)) * h; top = p + lean + Vector((0, 0, h))
    tube([p - Vector((0, 0, .3)), p + lean * .25 + Vector((0, 0, h * .5)), top], [h * .10, h * .065, h * .055], "stem", group, 9)
    r = h * random.uniform(.42, .55); shine(top, group, r * 3.4, 0)
    lathe(top, [(r * .12, -r * .10), (r * .7, -r * .16), (r * .98, -r * .13), (r, 0), (r * .92, r * .22), (r * .7, r * .45), (r * .38, r * .62), (r * .02, r * .68)], "cap", group, 18)
def crystal(at, h=2.4, group=0, n=5):
    shine((at[0], at[1], at[2] + h * .4), group, h * 1.7, 0)
    for i in range(n):
        a = random.random() * math.tau; d = random.uniform(0, .5) * h * .5; k = h * random.uniform(.4, 1); r = k * .16
        tip = Vector((math.cos(a) * .35, math.sin(a) * .35, 1)).normalized() if i else Vector((0.05, 0, 1)); b = Vector(at) + Vector((math.cos(a) * d, math.sin(a) * d, -.2))
        x = tip.orthogonal().normalized(); y = tip.cross(x); vs, fs = [], []
        ring = lambda z, w: [b + tip * z + (x * math.cos(s / 6 * math.tau) + y * math.sin(s / 6 * math.tau)) * w for s in range(6)]
        lo, hi, end = ring(0, r * .75), ring(k * .72, r), b + tip * k
        for s in range(6):
            q = (s + 1) % 6; i0 = len(vs); vs += [lo[s], lo[q], hi[q], hi[s]]; fs.append((i0, i0 + 1, i0 + 2, i0 + 3)); i0 = len(vs); vs += [hi[s], hi[q], end]; fs.append((i0, i0 + 1, i0 + 2))
        add("crystal", vs, fs, "crystal", group, smooth=False)
def lantern(at, group, size=.55):
    x, y, z = at; shine((x, y, z + size * .6), group, size * 4.6, 1)
    lathe((x, y, z), [(size * .1, 0), (size * .62, .02), (size * .74, size * .3), (size * .8, size * .95), (size * .62, size * 1.25), (size * .02, size * 1.3)], "lamp", group, 10)
    lathe((x, y, z - .06), [(size * .02, 0), (size * 1.05, .02), (size * 1.1, .12), (size * .7, .14)], "wood", group, 10)
def isle(at, r, group, trees=3, falls=False, seed=0.0, deep=1.25):
    """A piece of land hanging in the air. Returns the height of its ground at an offset."""
    x, y, z = at; sides, prof = 40, []
    edge = lambda t: 1 + .16 * n3(math.cos(t) * 1.3 + seed, math.sin(t) * 1.3, seed, 3)
    top = lambda d, t: r * .10 * (1 - d ** 2) + r * .05 * n3(math.cos(t) * d * 2 + seed, math.sin(t) * d * 2, 3 + seed, 3)
    vs, fs, ms = [], [], []
    rings = [("t", d) for d in (0.02, .25, .5, .72, .88, .97, 1.0)] + [("b", d) for d in (.98, .86, .7, .52, .36, .22, .1, .01)]
    for kind, d in rings:
        for s in range(sides):
            t = s / sides * math.tau
            if kind == "t": rr, zz = r * d * edge(t), top(d, t) - (r * .05 if d == 1.0 else 0)
            else:
                k = 1 - d; jag = .5 + .75 * abs(n3(math.cos(t) * 2.2 + seed, math.sin(t) * 2.2, k * 2.2, 4)); rr = r * d * edge(t) * (1 - .22 * n3(math.cos(t) * 3, math.sin(t) * 3, k * 3 + seed, 3)); zz = -r * .08 - r * deep * (k ** 1.25) * jag
            vs.append((x + math.cos(t) * rr, y + math.sin(t) * rr, z + zz))
    for i in range(len(rings) - 1):
        for s in range(sides):
            q = (s + 1) % sides; fs.append((i * sides + s, i * sides + q, (i + 1) * sides + q, (i + 1) * sides + s)); ms.append(0 if i < 6 else 1)
    o = add("isle", vs, fs, [random.choice(["grass", "grass2"]), "rock"], group); o.data.polygons.foreach_set("material_index", ms)
    ground = lambda d, t: Vector((x + math.cos(t) * r * d * edge(t), y + math.sin(t) * r * d * edge(t), z + top(d, t)))
    for i in range(trees): tree(ground(random.uniform(.2, .75), i * 2.4 + seed), r * random.uniform(.5, .85), group, 3)
    if falls:
        t = falls; a, b = ground(.8, t), ground(1.0, t); out = Vector((math.cos(t), math.sin(t), 0)); side = Vector((-out.y, out.x, 0)); w = r * .11
        pts = [a + Vector((0, 0, .06)), b + Vector((0, 0, .08)), b + out * r * .07 + Vector((0, 0, -r * .2)), b + out * r * .1 + Vector((0, 0, -r * .8)), b + out * r * .11 + Vector((0, 0, -r * 1.7))]
        vv = []; [vv.extend([p - side * w * k, p + side * w * k]) for p, k in zip(pts, (1, 1, .95, .7, .15))]
        add("fall", vv, [(i * 2, i * 2 + 1, i * 2 + 3, i * 2 + 2) for i in range(4)], "fall", group)
    return ground

# ---------- the valley ----------
def shore(t): return LAKE * (1 + .13 * n3(math.cos(t) * 1.1, math.sin(t) * 1.1, 5, 3))
def height(t, d):
    """d: distance beyond the shore."""
    x, y = math.cos(t) * (LAKE + d), math.sin(t) * (LAKE + d)
    h = -1.6 + 2.0 * (1 - math.exp(-max(d + 4, 0) / 4.5))
    h += (1 - math.exp(-max(d, 0) / 26)) * (7 + 9 * n3(x * .022, y * .022, 1, 4)) + .8 * n3(x * .09, y * .09, 7, 3) * min(1, max(d, 0) / 6)
    far = max(0, d - 55) / 75
    ridge = 1 - abs(n3(x * .016 + 4, y * .016, 2, 5)); h += (far ** 1.3) * (16 + 46 * max(0, ridge - .35) ** 1.5 + 10 * abs(n3(x * .05, y * .05, 9, 4)))
    return h
SEG, RINGS = 200, [-9, -5, -2.5, -1, 0, 1, 2.2, 4, 6.5, 10, 14, 19, 25, 32, 40, 49, 58, 67, 76, 85, 94, 103, 112, 122, 134, 150]
vs, fs, ms = [], [], []
for d in RINGS:
    for s in range(SEG):
        t = s / SEG * math.tau; r = shore(t) + d; vs.append((math.cos(t) * r, math.sin(t) * r, height(t, d)))
for i in range(len(RINGS) - 1):
    for s in range(SEG):
        q = (s + 1) % SEG; f = (i * SEG + s, i * SEG + q, (i + 1) * SEG + q, (i + 1) * SEG + s); fs.append(f)
        ms.append(0)
valley = add("valley", vs, fs, "grass", 0)
# The ground is lit in one colour; what grows on it is tinted in afterwards, so the colours run into each other.
def mix(a, b, k): k = min(1, max(0, k)); return tuple(p + (q - p) * k for p, q in zip(a, b))
def ground_tint(x, y, z, d):
    c = mix(hexc("8f6be0"), hexc("b88ff2"), .5 + 1.3 * n3(x * .05, y * .05, 3, 3)); c = mix(hexc("e2c9fa"), c, (d - .2) / 3); c = mix(c, hexc("7458bd"), (d - 38) / 30)
    return mix(c, hexc("f2eaff"), (z - 34) / 10 if d > 55 else 0)
tints = [tuple(q / g for q, g in zip(ground_tint(*vs[i * SEG + j], RINGS[i]), hexc("8f6be0"))) for i in range(len(RINGS)) for j in range(SEG)]
ta = valley.data.attributes.new("tint", "FLOAT_VECTOR", "POINT"); ta.data.foreach_set("vector", [n for t in tints for n in t])
def land(t, d): r = shore(t) + d; return Vector((math.cos(t) * r, math.sin(t) * r, height(t, d)))
deg = math.radians
for i in range(60):   # forest on the slopes
    t = random.random() * math.tau; d = random.uniform(5, 42); tree(land(t, d), random.uniform(4.5, 9.5), 0, 2)
for i in range(26):   # mushrooms along the shore
    t = deg(90 + random.uniform(-150, 150))
    if abs(t - deg(35)) < .3 or abs(t - deg(168)) < .16: continue
    p = land(t, random.uniform(1.5, 8)); k = random.uniform(1.6, 6.5); mushroom(p, k)
    if i % 2: mushroom(p + Vector((k * .5, random.uniform(-1, 1), 0)), k * .5)
for i in range(16): crystal(land(deg(90 + random.uniform(-160, 160)), random.uniform(.5, 14)), random.uniform(2, 5.5))

# ---------- places ----------
# The great tree on its island in the lake (profiles).
g = isle((0, 6, .5), 8, 0, 0, seed=2.0, deep=.35)
tube([(0, 6, .5), (.5, 6.2, 4), (-.3, 6, 8), (.2, 6, 11)], [1.5, .95, .8, .5], "trunk", 0, 12)
for i in range(6):
    a = i / 6 * math.tau; tube([(math.cos(a) * .3, 6 + math.sin(a) * .3, 6.5 + i * .35), (math.cos(a) * 2.4, 6 + math.sin(a) * 2.4, 9.4 + i * .3)], [.42, .18], "trunk", 0, 7)
    tube([(math.cos(a) * 3, 6 + math.sin(a) * 3, .6), (math.cos(a) * 1.2, 6 + math.sin(a) * 1.2, 1.5), (0, 6, 2.6)], [.18, .42, .6], "trunk", 0, 7)
for i in range(11):
    a = i * 2.4; d = 1.2 + 3.0 * math.sqrt(i / 11); ball((math.cos(a) * d, 6 + math.sin(a) * d, 12.6 - d * .5 + (i % 3) * .5), 2.5 - .06 * i, ["leaf", "leaf3", "leaf2"][i % 3], 0, 4, .3, i * 1.7, (1, 1, .82))
for i in range(34):
    a = random.random() * math.tau; d = random.uniform(1.5, 5.6); b = Vector((math.cos(a) * d, 6 + math.sin(a) * d, random.uniform(7.6, 10.6))); ball(b, random.uniform(.1, .2), "fruit", 0, 1); shine(b, 0, 1.0, 0)
for i in range(5): mushroom(g(.75, i * 1.3 + .4), random.uniform(.9, 2))
# The pier (arriving), running out from the near shore.
for i in range(18): box((0 + math.sin(i * .5) * .12, -40 + i * 1.02, .62 + (i % 3) * .02), (3.2, .9, .16), "wood", 0, random.uniform(-.03, .03))
for i in range(5):
    for sx in (-1.7, 1.7):
        y = -39.5 + i * 4.2; tube([(sx, y, -1.5), (sx, y, 1.9)], [.13, .11], "wood", 0, 7); shine((sx, y, 2.25), 0, 2.1, 1); lathe((sx, y, 1.95), [(.05, 0), (.26, .04), (.3, .3), (.24, .52), (.02, .62)], "lamp", 0, 8)
# The observatory (control room) on the eastern hill.
t = deg(35); p = land(t, 13); X, Y, Z = p
lathe((X, Y, Z - 2), [(6.4, 0), (5.6, 2.2), (4.9, 2.6), (4.7, 7.6), (5.2, 7.9), (5.2, 8.4), (4.7, 8.5)], "wall", 0, 28)
lathe((X, Y, Z + 6.5), [(4.7, 0), (4.6, 1.3), (4.0, 2.7), (2.9, 3.9), (1.5, 4.6), (.02, 4.85)], "roof", 0, 28)
to = Vector((-.75, -.25, .85)).normalized(); c = Vector((X, Y, Z + 8.2)); tube([c, c + to * 6.8, c + to * 6.9], [.95, 1.15, 1.25], "metal", 0, 16)
for i in range(7):
    a = t + math.pi + (i - 3) * .5; q = Vector((X + math.cos(a) * 4.86, Y + math.sin(a) * 4.86, Z + 3)); box(q, (.25, 1.0, 1.9), "window", 0, a); shine(q + Vector((math.cos(a) * .4, math.sin(a) * .4, 0)), 0, 2.6, 1)
for i in range(4): tree(land(t + deg(random.uniform(-14, 14)), 13 + random.choice([-6, 9])), 6, 0, 2)
# The camp (settings) on the western shore.
t = deg(168); p = land(t, 6); X, Y, Z = p
lathe((X, Y, Z - .3), [(3.4, 0), (2.4, 1.7), (1.1, 3.6), (.12, 5.0), (.02, 5.6)], "leaf3", 0, 12, lambda a, z: .06 * math.cos(a * 6))
q = p + Vector((5.6, -1.2, -.4)); [tube([q + Vector((math.cos(a) * 1.1, math.sin(a) * 1.1, .0)), q + Vector((-math.cos(a) * .2, -math.sin(a) * .2, 1.0))], [.16, .12], "wood", 0, 6) for a in (0, 1.05, 2.1, 3.14, 4.2, 5.2)]
shine(q + Vector((0, 0, 1)), 0, 6.5, 1); lathe(q + Vector((0, 0, .2)), [(.6, 0), (.72, .4), (.45, 1.1), (.02, 2.0)], "lamp", 0, 10, lambda a, z: .18 * math.sin(a * 3 + z * 3))
for i in range(5): a = deg(200 + i * 40); tube([q + Vector((math.cos(a) * 2.7, math.sin(a) * 2.7, .3)), q + Vector((math.cos(a + .55) * 2.7, math.sin(a + .55) * 2.7, .3))], [.33, .33], "trunk", 0, 8)
# Land in the air.
SKY = [((-25, 22, 15), 6.5, 3, 4.6), ((24, 30, 21), 8, 4, 4.2), ((-9, 46, 28), 9, 4, 4.9), ((40, 4, 26), 5, 2, 0), ((-44, -4, 24), 5.5, 3, 5.4), ((12, 14, 27), 3.2, 1, 0), ((-15, -8, 21), 2.6, 1, 0), ((58, 48, 36), 10, 4, 3.9), ((-60, 52, 38), 11, 4, 5.4), ((18, -14, 17), 2.4, 1, 0)]
for i, (at, r, n, f) in enumerate(SKY):
    g = isle(at, r, i + 1, n, f, seed=i * 3.1 + 1)
    if r > 5: mushroom(g(.55, i * 2.0), r * .34, i + 1); crystal(g(.8, i * 1.4 + 1), r * .3, i + 1, 3)
# Lanterns on the water.
for i in range(30):
    for _ in range(50):
        a, d = random.random() * math.tau, LAKE * math.sqrt(random.uniform(.05, .72)); x, y = math.cos(a) * d, math.sin(a) * d
        if Vector((x, y - 6)).length > 10 and not (abs(x) < 3.5 and y < -20): break
    lantern((x, y, .12), 40 + i, random.uniform(.38, .66))

# ---------- one mesh ----------
dg = bpy.context.evaluated_depsgraph_get()
bpy.ops.object.select_all(action="DESELECT")
for o in PARTS: o.select_set(True)
bpy.context.view_layer.objects.active = valley
bpy.ops.object.join(); me = valley.data
bm = bmesh.new(); bm.from_mesh(me); bmesh.ops.triangulate(bm, faces=bm.faces); bmesh.ops.dissolve_degenerate(bm, dist=1e-4, edges=bm.edges); bmesh.ops.triangulate(bm, faces=[f for f in bm.faces if len(f.verts) > 3])
mi = {}; bmesh.ops.recalc_face_normals(bm, faces=bm.faces); bm.to_mesh(me); bm.free()
print("VERTS", len(me.vertices), "TRIS", len(me.polygons)); assert len(me.vertices) < 65536

# ---------- light ----------
S.render.engine = "CYCLES"
pr = bpy.context.preferences.addons["cycles"].preferences
for kind in ("OPTIX", "CUDA"):
    try:
        pr.compute_device_type = kind; pr.get_devices(); [setattr(d, "use", d.type == kind) for d in pr.devices]; S.cycles.device = "GPU"; break
    except Exception as e: print(kind, e)
S.world = bpy.data.worlds.new("w"); S.world.use_nodes = True
bg = next(n for n in S.world.node_tree.nodes if n.type == "BACKGROUND")
sun = bpy.data.objects.new("sun", bpy.data.lights.new("sun", "SUN")); S.collection.objects.link(sun); sun.data.angle = .06
def light(sky, sky_power, color, power, rot, own, warm):
    bg.inputs[0].default_value = (*sky, 1); bg.inputs[1].default_value = sky_power
    sun.data.color = color; sun.data.energy = power; sun.rotation_euler = rot
    for m, b, emit, p, kind in MATS.values():
        b.inputs["Emission Color"].default_value = (*emit, 1); b.inputs["Emission Strength"].default_value = p * (own if kind == "own" else warm if kind == "warm" else 0)
DAY = ((.80, .66, 1.0), .75, (1, .80, .70), 2.7, (deg(58), 0, deg(-38)), .12, .25)
NIGHT = ((.20, .16, .62), .16, (.60, .62, 1.0), .75, (deg(52), 0, deg(150)), 0, 1.6)
OWN = ((0, 0, 0), 0, (0, 0, 0), 0, (0, 0, 0), 1.7, 0)
S.view_settings.view_transform = "Standard"

if "preview" in ARGS:
    water = bpy.data.meshes.new("water"); water.from_pydata([(-80, -80, 0), (80, -80, 0), (80, 80, 0), (-80, 80, 0)], [], [(0, 1, 2, 3)]); wo = bpy.data.objects.new("water", water); S.collection.objects.link(wo)
    wm = bpy.data.materials.new("water"); wm.use_nodes = True; wb = next(n for n in wm.node_tree.nodes if n.type == "BSDF_PRINCIPLED"); wb.inputs["Roughness"].default_value = .06; wb.inputs["Metallic"].default_value = 1; wb.inputs["Base Color"].default_value = (.4, .3, .7, 1); water.materials.append(wm)
    cam = bpy.data.objects.new("cam", bpy.data.cameras.new("cam")); S.collection.objects.link(cam); S.camera = cam; cam.data.angle = deg(58)
    S.render.resolution_x, S.render.resolution_y = 960, 540; S.cycles.samples = 48; S.cycles.use_denoising = True
    n = list(NIGHT); n[5] = 1.0
    for name, eye, look, set_ in [("pier", (0, -47, 5.5), (0, 6, 9), n), ("high", (-18, -58, 26), (2, 10, 11), n), ("tree", (-9, -12, 5), (0, 6, 8), n), ("obs", (16, 4, 9), (44, 31, 14), n), ("camp", (-26, -2, 5), (-48, 10, 5), n), ("day", (0, -47, 5.5), (0, 6, 9), DAY)]:
        light(*set_); cam.location = eye; cam.rotation_euler = (Vector(look) - Vector(eye)).to_track_quat("-Z", "Y").to_euler()
        S.render.filepath = os.path.join(ARGS[ARGS.index("preview") + 1], name + ".png"); bpy.ops.render.render(write_still=True)
    sys.exit()

def bake(name, setting):
    a = me.color_attributes.get(name) or me.color_attributes.new(name, "FLOAT_COLOR", "POINT"); me.color_attributes.active_color = a
    light(*setting); S.cycles.samples = 700; S.render.bake.target = "VERTEX_COLORS"
    bpy.ops.object.select_all(action="DESELECT"); valley.select_set(True); bpy.context.view_layer.objects.active = valley
    bpy.ops.object.bake(type="COMBINED"); a = me.color_attributes[name]
    out = np.empty(len(me.vertices) * 4, np.float32); a.data.foreach_get("color", out); return out.reshape(-1, 4)[:, :3]
day, night, own = bake("day", DAY), bake("night", NIGHT), bake("own", OWN)
srgb = lambda c: np.where(c <= .0031308, c * 12.92, 1.055 * np.clip(c, .0031308, None) ** (1 / 2.4) - .055)
tone = lambda c: c / (1 + c * .22)
u8 = lambda c: np.clip(np.round(c * 255), 0, 255).astype(np.uint8)
count = len(me.vertices); co = np.empty(count * 3, np.float32); me.vertices.foreach_get("co", co); co = co.reshape(-1, 3)
tint = np.zeros(count * 3, np.float32); me.attributes["tint"].data.foreach_get("vector", tint); tint = tint.reshape(-1, 3); tint[tint.sum(1) == 0] = 1; day, night = day * tint, night * tint
kind = np.empty(count, np.float32); me.attributes["kind"].data.foreach_get("value", kind)
nor = np.empty(count * 3, np.float32); me.vertices.foreach_get("normal", nor); up = nor.reshape(-1, 3)[:, 2]
own = own.mean(1)
# A lamp is not flat white: brightest where it faces down, or in its middle.
own = np.where(kind == 1, .62 - .34 * up, own); night = np.where((kind == 2)[:, None], np.stack([np.full(count, 1.25), .62 - .25 * up, .24 - .16 * up], 1), night)
grp = np.empty(count, np.float32); me.attributes["grp"].data.foreach_get("value", grp)
idx = np.empty(len(me.polygons) * 3, np.int32); me.polygons.foreach_get("vertices", idx)
pos = np.stack([co[:, 0], co[:, 2], -co[:, 1]], 1); scale = float(np.abs(pos).max()) / 32767
p16 = np.zeros((count, 4), np.int16); p16[:, :3] = np.round(pos / scale); p16[:, 3] = np.round(grp)
d8 = np.full((count, 4), 255, np.uint8); d8[:, :3] = u8(srgb(tone(day)))
n8 = np.zeros((count, 4), np.uint8); n8[:, :3] = u8(srgb(tone(night))); n8[:, 3] = u8(srgb(tone(own)))
raw = struct.pack("<IIf", count, len(idx), scale) + np.concatenate([p16.view(np.uint8).reshape(count, 8), d8, n8], 1).tobytes() + idx.astype(np.uint16).tobytes() + (b"\0\0" if len(idx) % 2 else b"") + np.array(LIGHTS, np.float32).tobytes()
path = os.path.join(ROOT, "public", "world", "world.bin")
with open(path, "wb") as f: f.write(gzip.compress(raw, 9, mtime=0))
print("WROTE", path, os.path.getsize(path), "raw", len(raw), "night mean", n8.mean(0), "day mean", d8.mean(0))
