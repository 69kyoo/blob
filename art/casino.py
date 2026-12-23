# Builds the casino's island, bakes its light and writes public/world/casino.bin in the format of world.bin (see art/world.py).
#   blender -b -P art/casino.py -- [preview <dir>]
# The origin is the middle of the floor, which is flat and lies at height 0. src/components/casino/floor.ts knows where everything stands.
# What moves (wheel, reels, cards, dice, people) is drawn by the page, not here.
import os
HERE = os.path.dirname(os.path.abspath(__file__))
exec(open(os.path.join(HERE, "world.py"), encoding="utf8").read().split("# ---------- the valley ----------")[0])
random.seed(5)
R = 18.0
mat("marble", hexc("4a2c86")); mat("marble2", hexc("6a45ad")); mat("tile", hexc("8a63cf")); mat("gold", hexc("ffcf73")); mat("felt", hexc("128a72")); mat("walnut", hexc("6e2f58")); mat("velvet", hexc("c02a8c")); mat("dark", hexc("2a1650")); mat("cream", hexc("fff0dc"))
mat("strip", hexc("e8ccff"), (1, 1, 1), 2.6, "own"); mat("jelly", hexc("f0c8ff"), (1, 1, 1), 3.4, "own"); mat("bulb", hexc("ffe2b0"), (1.0, .55, .2), 14.0, "warm"); mat("sign", hexc("ffd9a0"), (1.0, .5, .17), 1.6, "warm")

def ring(r0, r1, z, material, sides=120, group=0, a0=0.0, a1=math.tau, steps=1):
    vs, fs = [], []
    for k in range(steps + 1):
        r = r0 + (r1 - r0) * k / steps
        for s in range(sides + 1): t = a0 + (a1 - a0) * s / sides; vs.append((math.cos(t) * r, math.sin(t) * r, z))
    for k in range(steps):
        for s in range(sides): i = k * (sides + 1) + s; fs.append((i, i + 1, i + sides + 2, i + sides + 1))
    return add("ring", vs, fs, material, group)
def disc(at, r, material, sides=28, rings=3, group=0):
    vs, fs = [(at[0], at[1], at[2])], []
    for k in range(1, rings + 1):
        for s in range(sides): t = s / sides * math.tau; vs.append((at[0] + math.cos(t) * r * k / rings, at[1] + math.sin(t) * r * k / rings, at[2]))
    for s in range(sides): fs.append((0, 1 + s, 1 + (s + 1) % sides))
    for k in range(rings - 1):
        for s in range(sides): a = 1 + k * sides + s; b = 1 + k * sides + (s + 1) % sides; fs.append((a, a + sides, b + sides, b))
    add("disc", vs, fs, material, group)
def hoop(at, r, thick, material, sides=40, tube_sides=7, upright=None, group=0, squash=1.0):
    pts = [(at[0] + math.cos(t) * r, at[1] + math.sin(t) * r * squash, at[2]) if upright is None else (at[0] + math.cos(t) * r * math.cos(upright), at[1] + math.cos(t) * r * math.sin(upright), at[2] + math.sin(t) * r) for t in (i / sides * math.tau for i in range(sides + 1))]
    tube(pts, [thick] * len(pts), material, group, tube_sides, False)
def lamp(at, size=.16, group=0): ball(at, size, "bulb", group, 1); shine(at, group, size * 11, 1)

# ---------- the ground ----------
# Floor: rings of marble with lit channels between them.
for a, b, m, k in ((0, 4.0, "marble", 5), (4.0, 4.16, "gold", 1), (4.16, 8.2, "marble2", 7), (8.2, 8.32, "strip", 1), (8.32, 12.4, "marble", 7), (12.4, 12.56, "gold", 1), (12.56, R - .9, "marble2", 7), (R - .9, R - .72, "strip", 1), (R - .72, R, "gold", 1)): ring(a, b, 0, m, 132, steps=k)
for i in range(24):  # a star of tiles round the middle
    t = i / 24 * math.tau; r0, r1 = (4.5, 7.8) if i % 2 == 0 else (4.5, 6.2); w = .16 if i % 2 == 0 else .1
    c, s = math.cos(t), math.sin(t); add("ray", [(c * r0 - s * w, s * r0 + c * w, .012), (c * r0 + s * w, s * r0 - c * w, .012), (c * r1, s * r1, .012)], [(0, 1, 2)], "gold", 0, False)
for i in range(36):
    t = (i + .5) / 36 * math.tau; q = Vector((math.cos(t) * 10.4, math.sin(t) * 10.4, .012)); d = Vector((math.cos(t), math.sin(t), 0)); e = Vector((-d.y, d.x, 0)); k = .5 if i % 2 else .3
    add("lozenge", [q + d * k, q + e * k * .55, q - d * k, q - e * k * .55], [(0, 1, 2, 3)], "tile", 0, False)
# Outside the floor a rim of meadow, then rock hanging down.
edge = lambda t: 1 + .07 * n3(math.cos(t) * 1.6 + 4, math.sin(t) * 1.6, 2, 3)
sides, vs, fs, ms = 110, [], [], []
prof = [("t", R - .02), ("t", R + .5), ("t", R + 1.5), ("t", R + 2.6), ("t", R + 3.4)] + [("b", d) for d in (.99, .93, .84, .72, .6, .47, .34, .22, .11, .01)]
def rim(t, r): return Vector((math.cos(t) * r * (edge(t) if r > R + .1 else 1), math.sin(t) * r * (edge(t) if r > R + .1 else 1), -.08 + (.34 * math.sin(min(1, (r - R) / 2.4) * math.pi) + .22 * n3(math.cos(t) * r * .3, math.sin(t) * r * .3, 1, 3) * min(1, r - R)) if r > R else -.05))
for kind, d in prof:
    for s in range(sides):
        t = s / sides * math.tau
        if kind == "t": vs.append(rim(t, d))
        else:
            k = 1 - d; rr = (R + 3.4) * edge(t) * d * (1 - .2 * n3(math.cos(t) * 3, math.sin(t) * 3, k * 3, 3)); vs.append((math.cos(t) * rr, math.sin(t) * rr, -.6 - 15 * k ** 1.2 * (.5 + .75 * abs(n3(math.cos(t) * 2.4, math.sin(t) * 2.4, k * 2.4, 4)))))
for i in range(len(prof) - 1):
    for s in range(sides): q = (s + 1) % sides; fs.append((i * sides + s, i * sides + q, (i + 1) * sides + q, (i + 1) * sides + s)); ms.append(0 if i < 4 else 1)
valley = add("ground", vs, fs, ["grass", "rock"]); valley.data.polygons.foreach_set("material_index", ms)
for t in (deg_ for deg_ in (math.radians(-32), math.radians(118), math.radians(212))):  # water falls off the edge
    a, b = rim(t, R + 1.6), rim(t, R + 3.4); out = Vector((math.cos(t), math.sin(t), 0)); side = Vector((-out.y, out.x, 0)); pts = [a + Vector((0, 0, .06)), b + Vector((0, 0, .06)), b + out * .9 + Vector((0, 0, -3)), b + out * 1.2 + Vector((0, 0, -11)), b + out * 1.3 + Vector((0, 0, -24))]
    vv = []; [vv.extend([p - side * k, p + side * k]) for p, k in zip(pts, (.9, 1.0, .95, .7, .1))]; add("fall", vv, [(i * 2, i * 2 + 1, i * 2 + 3, i * 2 + 2) for i in range(4)], "fall")
for i in range(9): crystal(Vector((math.cos(i * 2.4) * (4 + i), math.sin(i * 2.4) * (4 + i), -7.5 + i * .35)), 1.2, 0, 0)
for i in range(7):  # crystals hang underneath, so the island glows for those who look up at it
    a = i * 2.4; d = 3 + i * 1.7; h = 2.6 + (i % 3); lathe((math.cos(a) * d, math.sin(a) * d, -11 + d * .33), [(.02, -h), (.55, -h * .3), (.42, 1.6)], "crystal", 0, 6); shine((math.cos(a) * d, math.sin(a) * d, -11.8 + d * .33), 0, 7, 0)

# ---------- round the edge ----------
MASTS = []
for i in range(10):
    t = math.radians(90 + 18 + 36 * i)
    if abs(math.sin(t) + 1) < .03: continue  # the way in stays open
    b = rim(t, R + 1.0); h = 7.4 + 1.5 * (i % 3); lean = Vector((-math.cos(t), -math.sin(t), 0)) * 1.2; top = b + lean + Vector((0, 0, h)); MASTS.append((t, top))
    tube([b - Vector((0, 0, .5)), b + Vector((0, 0, h * .3)) - lean * .25, b + lean * .35 + Vector((0, 0, h * .7)), top], [.62, .4, .32, .3], "stem", 0, 12)
    r = 2.7 + .35 * (i % 2); shine(top, 0, r * 3, 0)
    lathe(top, [(.28, -.25), (r * .7, -.42), (r * .97, -.3), (r, 0), (r * .92, r * .22), (r * .7, r * .43), (r * .38, r * .58), (.02, r * .63)], "cap", 0, 26)
    for j in range(6): a = j * 2.4 + i; q = top + Vector((math.cos(a) * r * .62, math.sin(a) * r * .62, r * .5)); ball(q, .24, "cream", 0, 1, squash=(1, 1, .5))
for (t0, a), (t1, b) in zip(MASTS, MASTS[1:] + MASTS[:1]):  # garlands from one to the next
    if (t1 - t0) % math.tau > 1.0 or math.sin((t0 + t1) / 2) < -.98: continue  # nothing hangs in the way of those who arrive
    pts = [a + (b - a) * k + Vector((0, 0, -.5 - 2.1 * math.sin(k * math.pi))) for k in (j / 14 for j in range(15))]
    tube(pts, [.03] * 15, "walnut", 0, 4, False)
    for q in pts[1:-1:2]: lamp(q - Vector((0, 0, .16)), .15)
for i in range(30):
    t = random.random() * math.tau
    if abs(math.sin(t) + 1) < .06: continue
    p = rim(t, R + random.uniform(.9, 2.7)); k = random.random()
    if k < .3: crystal(p, random.uniform(.8, 1.7), 0, 4)
    elif k < .75: mushroom(p, random.uniform(.6, 1.5))
    else: tree(p, random.uniform(2.6, 4), 0, 2)

# ---------- the jellyfish that lights the middle ----------
J = (0, 1, 10.6); g = 39
lathe(J, [(.3, -.35), (1.7, -.5), (2.75, -.62), (3.1, -.35), (3.0, .5), (2.5, 1.4), (1.6, 2.1), (.7, 2.42), (.02, 2.5)], "jelly", g, 40, lambda a, z: .035 * math.cos(a * 12) * (1 if z < .4 else .3)); shine((J[0], J[1], J[2] + .6), g, 13, 0)
hoop((J[0], J[1], J[2] - .45), 2.55, .09, "gold", 48, 6, None, g)
for i in range(12):
    a = i / 12 * math.tau; q = Vector((J[0] + math.cos(a) * 2.6, J[1] + math.sin(a) * 2.6, J[2] - .5)); L = 1.7 if i % 2 else 2.6
    tube([q + Vector((math.sin(j * 1.3 + i) * .12, math.cos(j * 1.1 + i) * .12, -L * j / 6)) for j in range(7)], [.07 - j * .008 for j in range(7)], "jelly", g, 5); lamp(q + Vector((0, 0, -L - .15)), .17, g)
for i in range(5):
    a = i / 5 * math.tau; tube([(J[0] + math.cos(a + j * .5) * (.7 - j * .06), J[1] + math.sin(a + j * .5) * (.7 - j * .06), J[2] - .4 - j * .5) for j in range(7)], [.2, .22, .19, .16, .12, .08, .03], "fall", g, 6)

# ---------- tables ----------
def leg(at, h, r=.5): lathe(at, [(r * 1.6, 0), (r * 1.5, .1), (r * .7, .28), (r * .55, h * .6), (r * 1.2, h)], "walnut", 0, 20); hoop((at[0], at[1], at[2] + .1), r * 1.52, .045, "gold", 24, 5)
def stool(at): lathe(at, [(.3, 0), (.26, .06), (.1, .12), (.09, .46), (.2, .5)], "gold", 0, 14); lathe((at[0], at[1], at[2] + .5), [(.1, -.03), (.36, -.02), (.43, .08), (.38, .2), (.2, .27), (.01, .29)], "velvet", 0, 18)
# Roulette. The bowl in the middle is open: the page puts the wheel in.
X, Y = 0, 1; leg((X, Y, 0), .72, .95)
lathe((X, Y, 0), [(.9, .62), (2.5, .74), (2.86, .8), (2.95, .94), (2.86, 1.06), (2.7, 1.08), (2.62, 1.0)], "walnut", 0, 64); lathe((X, Y, 0), [(2.63, 1.0), (2.2, 1.0), (1.8, 1.0), (1.52, 1.0)], "felt", 0, 64)
lathe((X, Y, 0), [(1.52, 1.0), (1.56, 1.14), (1.48, 1.2), (1.38, 1.14), (1.3, .92), (1.2, .84), (.02, .84)], "walnut", 0, 64); hoop((X, Y, 1.19), 1.48, .035, "gold", 64, 5); hoop((X, Y, .94), 2.95, .05, "strip", 64, 6)
for i in range(8): a = math.radians(22.5 + i * 45); stool((X + math.cos(a) * 3.75, Y + math.sin(a) * 3.75, 0))
# Blackjack: a half moon, open towards the south, where the players sit.
X, Y = -10, 3.5; leg((X, Y - .7, 0), .76, .6)
def half(r0, r1, z0, z1, m, n=36): add("half", [v for s in range(n + 1) for v in ((X + math.cos(math.pi + s / n * math.pi) * r0, Y + math.sin(math.pi + s / n * math.pi) * r0, z0), (X + math.cos(math.pi + s / n * math.pi) * r1, Y + math.sin(math.pi + s / n * math.pi) * r1, z1))], [(s * 2, s * 2 + 1, s * 2 + 3, s * 2 + 2) for s in range(n)], m, 0)
for a, b in ((.02, .8), (.8, 1.6), (1.6, 2.38)): half(a, b, 1.0, 1.0, "felt")
half(2.38, 2.44, 1.0, 1.08, "walnut"); half(2.44, 2.72, 1.08, 1.06, "walnut"); half(2.72, 2.76, 1.06, .84, "walnut"); half(2.76, .5, .84, .72, "walnut"); box((X, Y + .12, .92), (5.5, .26, .3), "walnut")
half(2.3, 2.34, 1.012, 1.012, "gold"); half(1.02, 1.06, 1.012, 1.012, "gold"); pts = [(X + math.cos(math.pi + s / 30 * math.pi) * 2.77, Y + math.sin(math.pi + s / 30 * math.pi) * 2.77, .92) for s in range(31)]; tube(pts, [.05] * 31, "strip", 0, 6)
for i in range(5):
    a = math.radians(180 + 26 + i * 32); hoop((X + math.cos(a) * 1.92, Y + math.sin(a) * 1.92, 1.012), .27, .018, "gold", 24, 4); stool((X + math.cos(a) * 3.45, Y + math.sin(a) * 3.45, 0))
box((X - 2.1, Y - .22, 1.16), (.42, .55, .3), "dark"); box((X - 2.1, Y - .22, 1.33), (.46, .59, .05), "gold")  # the shoe
# The arena for dice.
X, Y = 10, 3.5
lathe((X, Y, 0), [(2.9, 0), (2.82, .26), (2.7, .34), (2.4, .34), (2.3, .3), (2.26, .14)], "marble2", 0, 56); lathe((X, Y, 0), [(2.26, .14), (1.7, .14), (1.1, .14), (.5, .14), (.02, .14)], "felt", 0, 56); hoop((X, Y, .35), 2.55, .05, "strip", 56, 6); hoop((X, Y, .15), 1.5, .022, "gold", 40, 4)
for a in (0, math.pi):  # where the two stand
    q = (X + math.cos(a) * 3.75, Y + math.sin(a) * 3.75, 0); lathe(q, [(.78, 0), (.72, .08), (.02, .08)], "velvet", 0, 26); hoop((q[0], q[1], .08), .74, .035, "gold", 26, 5)
for i in range(4):
    a = math.radians(45 + 90 * i); q = Vector((X + math.cos(a) * 2.75, Y + math.sin(a) * 2.75, .3)); tube([q, q + Vector((0, 0, 1.1))], [.07, .05], "gold", 0, 8); lamp(q + Vector((0, 0, 1.24)), .16)

# ---------- slot machines: an arc along the back ----------
for i in range(5):
    a = math.radians(90 + (2 - i) * 17); c = Vector((math.cos(a) * 14, math.sin(a) * 14, 0)); f = -c.normalized(); s = Vector((-f.y, f.x, 0)); turn = a + math.pi  # the front looks to the middle
    P = lambda out, along, up: c + f * out + s * along + Vector((0, 0, up))
    box(P(0, 0, .5), (1.15, 1.7, 1.0), "walnut", 0, turn); box(P(.02, 0, .06), (1.3, 1.86, .12), "gold", 0, turn); box(P(.42, 0, 1.06), (.6, 1.7, .14), "gold", 0, turn)
    box(P(-.22, 0, 1.85), (.72, 1.7, 1.55), "velvet", 0, turn); box(P(-.05, .79, 1.8), (.48, .12, 1.3), "gold", 0, turn); box(P(-.05, -.79, 1.8), (.48, .12, 1.3), "gold", 0, turn); box(P(-.05, 0, 2.5), (.48, 1.7, .12), "gold", 0, turn); box(P(-.05, 0, 1.18), (.48, 1.7, .12), "gold", 0, turn)
    n = 14; arc = [P(-.22, math.cos(k / n * math.pi) * .85, 2.6 + math.sin(k / n * math.pi) * .62) for k in range(n + 1)]
    add("arch", [q + f * w for q in arc for w in (.36, -.36)] , [(k * 2, k * 2 + 1, k * 2 + 3, k * 2 + 2) for k in range(n)], "velvet"); add("face", [q + f * .36 for q in arc], [tuple(range(n + 1))], "sign", 0, False); add("back", [q - f * .36 for q in arc], [tuple(range(n + 1))], "velvet", 0, False)
    tube([q + f * .37 for q in arc], [.05] * (n + 1), "gold", 0, 6)
    for k in range(1, n, 2): lamp(arc[k] + f * .4, .075)
    crystal(P(-.2, 0, 3.15), .8, 0, 3); stool(P(1.5, 0, 0)); tube([P(.05, .86, 1.35), P(.05, 1.0, 1.35)], [.09, .09], "gold", 0, 10)

# ---------- shop: a mushroom house ----------
X, Y = 11.4, -8.4; to = math.atan2(-Y, -X); d = Vector((math.cos(to), math.sin(to), 0)); s = Vector((-d.y, d.x, 0)); c = Vector((X, Y, 0))
lathe((X, Y, 0), [(1.9, 0), (1.7, .5), (1.5, 1.6), (1.45, 2.7)], "wall", 0, 32); lathe((X, Y, 2.55), [(.3, -.1), (2.5, -.3), (3.05, -.1), (3.1, .25), (2.8, 1.05), (2.1, 1.8), (1.1, 2.3), (.02, 2.45)], "velvet", 0, 40); hoop((X, Y, 2.5), 2.95, .06, "strip", 48, 6)
for i in range(9): a = i * 2.4; k = .5 + .42 * ((i * 5) % 7) / 6; ball((X + math.cos(a) * 2.75 * k, Y + math.sin(a) * 2.75 * k, 2.6 + 2.4 * math.sqrt(1 - (k * .93) ** 2)), .3, "cream", 0, 2, squash=(1, 1, .5))
q = c + d * 2.35; box(q + Vector((0, 0, .5)), (.7, 3.0, 1.0), "walnut", 0, to); box(q + Vector((0, 0, 1.03)), (.86, 3.2, .08), "gold", 0, to)
w = c + d * 1.52 + Vector((0, 0, 1.75)); box(w, (.16, 1.9, 1.15), "window", 0, to); shine(w + d * .5, 0, 4.2, 1)
for k in (-1.75, 1.75): p = c + d * 2.35 + s * k; tube([p, p + Vector((0, 0, 2.3))], [.09, .07], "gold", 0, 8); lamp(p + Vector((0, 0, 2.42)), .17)
for k in (-1.05, 0, 1.05): lathe(q + s * k + Vector((0, 0, 1.07)), [(.24, 0), (.2, .04), (.07, .1), (.07, .26), (.2, .3), (.02, .3)], "gold", 0, 16)  # stands for hats

# ---------- fountain ----------
X, Y = -11.4, -8.4
lathe((X, Y, 0), [(2.15, 0), (2.2, .4), (2.05, .56), (1.85, .5), (1.8, .3)], "marble2", 0, 48); disc((X, Y, .4), 1.82, "fall", 40, 3); lathe((X, Y, .3), [(.5, 0), (.28, .5), (.24, 1.1), (.4, 1.2)], "gold", 0, 20)
lathe((X, Y, 1.45), [(.2, 0), (.95, .12), (1.15, .3), (1.05, .34), (.02, .3)], "gold", 0, 36); lathe((X, Y, 1.4), [(1.12, .36), (1.3, .1), (1.42, -.5), (1.46, -1.0)], "fall", 0, 36, lambda a, z: .03 * math.sin(a * 9)); lathe((X, Y, 1.74), [(.16, 0), (.12, .7), (.24, .78)], "gold", 0, 14)
lathe((X, Y, 2.5), [(.12, 0), (.5, .08), (.6, .2), (.02, .18)], "gold", 0, 24); lathe((X, Y, 2.5), [(.58, .22), (.7, 0), (.74, -.74)], "fall", 0, 28); shine((X, Y, 1.6), 0, 7, 0); shine((X, Y, .7), 0, 6, 1); hoop((X, Y, .42), 2.24, .045, "strip", 48, 5)
for i in range(40): a = random.random() * math.tau; r = 1.7 * math.sqrt(random.random()); lathe((X + math.cos(a) * r, Y + math.sin(a) * r, .39), [(.02, .03), (.11, .03), (.12, 0)], "gold", 0, 9)

# ---------- the way home ----------
P0 = Vector((0, -16.6, 2.1)); hoop(P0, 2.1, .24, "marble2", 44, 9, 0.0); hoop(P0, 1.84, .06, "strip", 44, 6, 0.0); shine(P0, 0, 10, 0)
for i in range(9): a = math.radians(10 + i * 20); q = P0 + Vector((math.cos(a) * 2.35, 0, math.sin(a) * 2.35)); lathe(q, [(.14, -.12), (.17, .02), (.02, .34)], "crystal", 0, 6)
for k in (-2.3, 2.3): lathe((k, -16.6, 0), [(.75, 0), (.66, .22), (.46, .3), (.42, .85), (.02, .9)], "marble2", 0, 20); lamp((k, -16.6, 1.1), .2)

# ---------- one mesh, light, file: as in world.py ----------
for o in PARTS:
    if o.data.attributes.get("tint") is None: a = o.data.attributes.new("tint", "FLOAT_VECTOR", "POINT"); a.data.foreach_set("vector", [1.0] * len(o.data.vertices) * 3)
tail = open(os.path.join(HERE, "world.py"), encoding="utf8").read().split("# ---------- one mesh ----------")[1]
tail = tail.replace('"world.bin"', '"casino.bin"').replace("deg(", "math.radians(")
# It is brighter here at night than in the valley, and warmer.
tail = tail.replace('S.view_settings.view_transform = "Standard"', 'NIGHT = ((.24, .18, .62), .34, (.70, .62, 1.0), .9, (math.radians(40), 0, math.radians(150)), 0, 2.1); OWN = ((0, 0, 0), 0, (0, 0, 0), 0, (0, 0, 0), 1.3, 0); S.view_settings.view_transform = "Standard"')
i = tail.index('for name, eye, look, set_ in ['); j = tail.index("]:", i)
tail = tail[:i] + 'for name, eye, look, set_ in [("floor", (0, -21, 9), (0, 2, 1.5), n), ("low", (-4, -12, 3), (2, 6, 2.4), n), ("slots", (0, 5, 4), (0, 14, 1.8), n), ("shop", (4, -4, 4), (11, -8.4, 1.8), n), ("below", (30, -46, -26), (0, 0, 0), n), ("day", (6, -22, 11), (0, 2, 1), DAY)' + tail[j:]
exec(tail)
