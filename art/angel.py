# Models the angel over the casino: an eye in an almond of gold, wheels full of eyes, six wings and two spires.
#   blender -b -P art/angel.py
# Every part is at most one long and hangs from its own middle; src/components/casino/angel.ts sizes them, puts them together and moves them.
import sys, os; sys.dont_write_bytecode = True; sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from parts import *
random.seed(7); begin("angel"); D = math.radians
R = .42 # the ball of the eye

# ───── the eye: a ball with an iris of fine rays, and a slit that can narrow
def cap(r0, r1, n, a=0., b=TAU, lift=.006):
    v = [(math.cos(a + (b - a) * i / n) * r, math.sin(a + (b - a) * i / n) * r, math.sqrt(R * R - r * r) + lift) for r in (r0, (r0 + r1) / 2, r1) for i in range(n + 1)]; m = n + 1
    return v, [(j * m + i, (j + 1) * m + i, (j + 1) * m + i + 1, j * m + i + 1)[::-1] for j in range(2) for i in range(n)]
put("ball", WHITE, ball(R, 40, 26))
for i in range(9): # veins of light, from the back towards the iris
    a = i / 9 * TAU + random.random() * .4; w = lambda k: a + math.sin(k * 7 + i) * .13; put("ball", HAIR, tube([(math.cos(w(k)) * r, math.sin(w(k)) * r, math.sqrt(max(0, R * R - r * r)) + .001) for k, r in ((0, .40), (.3, .37), (.6, .33), (1, .285))], [.006, .005, .004, .001], 5, 1, 3))
put("ball", DARK, cap(.222, .243, 48, lift=.007))
for i in range(64):
    a = i / 64 * TAU; b = a + TAU / 64; inner = .12 + .02 * (i * 7 % 5) / 4; put("ball", HAIR if i % 2 else MAIN, cap(inner, .223, 1, a, b)); put("ball", GLOW, cap(.03, inner, 1, a, b))
for i in range(32): a = i / 32 * TAU; r0, r1 = .135, .2 - .02 * (i % 2); put("ball", GLOW, tube([(math.cos(a) * r0, math.sin(a) * r0, math.sqrt(R * R - r0 * r0) + .008), (math.cos(a) * r1, math.sin(a) * r1, math.sqrt(R * R - r1 * r1) + .008)], [.0045, .001], 4, 1, 1))
def almond(w, h, n=24, p=1.5): return [(math.cos(a) * w, math.copysign(abs(math.sin(a)) ** p, math.sin(a)) * h, 0) for a in (i / n * TAU for i in range(n))]
v = [(x, y, math.sqrt(R * R - y * y) + .021) for x, y, _ in almond(.036, .19, 32)]; put("slit", GLASS, ([(0, 0, R + .023)] + v, [(0, i + 1, (i + 1) % len(v) + 1) for i in range(len(v))]))

# ───── the lids: shells that turn about the corners of the eye, folded, with spikes for lashes
def lid(up, span):
    n, m = 30, 16; v, f = [], []; folds = lambda k: .478 + .016 * math.exp(-((k - .17) / .05) ** 2) + .020 * math.exp(-((k - .38) / .07) ** 2) + .014 * math.exp(-((k - .62) / .07) ** 2)
    for j in range(m + 1):
        for i in range(n + 1): q = (i / n - .5) * math.pi; k = j / m; r = folds(k); a = k * D(span); v.append((math.sin(q) * r * 1.03, math.cos(q) * r * math.sin(a) * up, math.cos(q) * r * math.cos(a)))
    for j in range(m):
        for i in range(n): q = (j * (n + 1) + i, j * (n + 1) + i + 1, (j + 1) * (n + 1) + i + 1, (j + 1) * (n + 1) + i); f.append(q if up > 0 else q[::-1])
    return v, f
for name, up, span, lashes, long in (("upper", 1, 128, 15, .2), ("lower", -1, 118, 11, .12)):
    put(name, MAIN, lid(up, span)); rim = [(math.sin(q) * .492 * 1.03, 0, math.cos(q) * .492) for q in (D(x) for x in range(-88, 89, 8))]
    put(name, METAL, tube(rim, [.012] + [.024] * (len(rim) - 2) + [.012], 8, 1, 2))
    for i in range(lashes):
        q = D(-66 + 132 * i / (lashes - 1)); c = math.cos(q * .9); l = long * (.45 + .55 * c) * (1.15 if i % 2 == 0 else .8); x, z = math.sin(q), math.cos(q); p = Vector((x * .5, up * .012, z * .5)); d = Vector((x * .75, up * .55, z * .5))
        put(name, METAL, tube([p, p + d * l * .5 + Vector((0, up * l * .12, 0)), p + d * l * .8 + Vector((0, up * l * .5, 0))], [.016, .011, .001], 6, 1, 3))
    for i in range(9): q = D(-56 + 112 * i / 8); a = D(48); r = .497; put(name, GLOW2, ball(.012, 8, 5), T(math.sin(q) * r * 1.03, math.cos(q) * r * math.sin(a) * up, math.cos(q) * r * math.cos(a)))

# ───── the almond of gold the eye sits in, with horns at its corners and a crown
W, H = .74, .54; side = lambda k, up: ((k * 2 - 1) * W, up * (math.sin(k * math.pi) ** .82) * H, -.02 + .12 * math.sin(k * math.pi))
for up in (1, -1):
    line = [side(k / 16, up) for k in range(17)]; put("frame", METAL, tube(line, [.008] + [.022 + .02 * math.sin(k / 16 * math.pi) for k in range(1, 16)] + [.008], 9, 1, 2))
    put("frame", MAIN, tube([(x * .93, y * .9, z + .02) for x, y, z in line[1:-1]], .012, 6, 1, 2))
    for i in range(1, 16):
        x, y, z = side(i / 16, up); a = math.atan2(y / H, x / W); big = i % 2 == 0; l = (.17 if big else .08) * (1.25 if i == 8 else 1) * (1 if up > 0 else .8)
        put("frame", METAL, tube([(x, y, z), (x + math.cos(a) * l * .5, y + math.sin(a) * l * .6, z - .015), (x + math.cos(a) * l * .8, y + math.sin(a) * l * 1.15, z - .05)], [.024 if big else .014, .015 if big else .009, .001], 7, 1, 3))
        if big: put("frame", GLOW, ball((.017, .017, .012), 10, 6), T(x, y, z + .035))
for s in (-1, 1):
    for dy, l in ((0, .26), (.055, .17), (-.055, .17)): put("frame", METAL, tube([(s * (W - .06), dy * .4, 0), (s * (W + l * .45), dy * 1.4, -.01), (s * (W + l), dy * 3.2 + (.02 if dy == 0 else 0), -.05)], [.03, .018, .001], 7, 1, 3))
    put("frame", GLOW2, ball((.024, .036, .02), 10, 7), T(s * (W - .015), 0, .03))

# ───── the wheels: a hammered band with a sunken face, full of eyes
def band(R_, h, t, n=96):
    line = [(R_ + t, -h), (R_ + t, -h * .74), (R_ + t * .35, -h * .68), (R_ + t * .35, h * .68), (R_ + t, h * .74), (R_ + t, h), (R_ - t, h), (R_ - t, h * .6), (R_ - t * .6, h * .5), (R_ - t * .6, -h * .5), (R_ - t, -h * .6), (R_ - t, -h)]; slots = {2: TRIM, 8: TRIM}
    for k in range(len(line)):
        (r0, y0), (r1, y1) = line[k], line[(k + 1) % len(line)]; v, f = [], []
        for i in range(n): a = i / n * TAU; v += [(math.cos(a) * r0, y0, math.sin(a) * r0), (math.cos(a) * r1, y1, math.sin(a) * r1)]
        for i in range(n): j = (i + 1) % n; f.append((i * 2, i * 2 + 1, j * 2 + 1, j * 2))
        yield slots.get(k, METAL), (v, f)
RW, HW, TW = .92, .078, .024
for slot, m in band(RW, HW, TW): put("wheel", slot, m)
N = 14; on = lambda a, y, r=RW + TW * .5: (math.cos(a) * r, y, math.sin(a) * r)
for i in range(N):
    a = i / N * TAU; at = T(0, 0, 0, 0, math.pi / 2 - a) @ T(0, 0, RW + TW * .45)
    put("wheel", WHITE, ball((.066, .036, .016), 14, 8), at); put("wheel", METAL, tube([(math.cos(b) * .078, math.copysign(abs(math.sin(b)) ** 1.25, math.sin(b)) * .044, .006) for b in (k / 20 * TAU for k in range(21))], .0075, 5, 1, 1), at)
    put("wheel", HAIR, ball((.03, .031, .012), 14, 7), at @ T(0, 0, .009)); put("wheel", GLOW, ball((.02, .021, .012), 12, 6), at @ T(0, 0, .012)); put("wheel", GLASS, ball((.0055, .022, .012), 8, 6), at @ T(0, 0, .0155))
    b0, b1 = a + .1 , a + TAU / N - .1; k = (b1 - b0) / 2
    for j in range(2): # a lattice between one eye and the next
        for y0 in (-1, 1): put("wheel", METAL, tube([on(b0 + k * (j + q), y0 * (q * 2 - 1) * HW * .62) for q in (0, .5, 1)], .0055, 4, 1, 1))
    for j in range(3): put("wheel", GLOW2 if j == 1 else METAL, ball(.0095, 8, 5), T(*on(b0 + k * j, 0, RW + TW * .7)))
    put("wheel", METAL, ball(.013, 8, 5), T(*on(a + TAU / N / 2, HW * 1.06, RW))); put("wheel", METAL, ball(.013, 8, 5), T(*on(a + TAU / N / 2, -HW * 1.06, RW)))
# and a slim one with rays, like the edge of the sun
put("hoop", METAL, ring(.86, .016, .024, 96, 8)); put("hoop", MAIN, ring(.822, .007, .01, 96, 6))
for i in range(48): a = i / 48 * TAU; l = (.115, .04, .07, .04)[i % 4]; put("hoop", METAL, tube([(math.cos(a) * r, 0, math.sin(a) * r) for r in (.865, .875 + l * .5, .875 + l)], [.013, .008, .0008], 5, 1, 1))
for i in range(24): a = (i + .5) / 24 * TAU; put("hoop", GLOW, ball(.011, 8, 5), T(math.cos(a) * .84, 0, math.sin(a) * .84))

# ───── feathers
def feather(slot, bone, x, y, a, long, wide, z=0., curl=.12, sweep=.1, shaft=None, roll=.16, rows=9):
    """From (x, y) towards the angle a; it leans over the next one, bends back at its tip and ends in a point."""
    v, f = [], []; at = T(x, y, z, 0, 0, a - math.pi / 2)
    def mid(t): return Vector((-sweep * long * t * t, long * t * (1 - .08 * t), -curl * long * t * t))
    for j in range(rows + 1):
        t = (j / rows) ** .9; w = wide * min(1, .28 + t * 3.2) * (max(0., 1 - max(0., (t - .5) / .5) ** 2.3) ** .75); c = mid(t)
        for u in (-1, -.5, 0, .5, 1): v.append(c + Vector((u * w * (.82 if u < 0 else 1) + (0 if t < .3 else -.0), -abs(u) * w * .55, -abs(u) * w * .22 + u * w * roll)))
    for j in range(rows):
        for i in range(4): f.append((j * 5 + i, j * 5 + i + 1, j * 5 + i + 6, j * 5 + i + 5))
    put(bone, slot, (v, f), at)
    if shaft: put(bone, shaft, tube([mid(t) + Vector((0, 0, .004)) for t in (0, .35, .65, .93)], [.0065, .005, .0035, .0008], 4, 1, 1), at)
mixed = lambda a, b, k: a + (b - a) * k; wob = lambda s: 1 + (random.random() - .5) * s
arm = lambda k: (.46 * k ** .95, .50 * k - .10 * k * k + .03 * math.sin(k * math.pi)) # from the shoulder to the wrist
def row(bone, n, where, a0, a1, l0, l1, wide, slot, z, curl=.12, shaft=None, ease=1.):
    for i in range(n): k = i / (n - 1); x, y = where(k); feather(slot, bone, x, y, D(mixed(a0, a1, k ** ease) + (random.random() - .5) * 3), mixed(l0, l1, k) * wob(.1), wide, z - i * .0011, curl * wob(.4), .1, shaft)
# the inner half of the great wing
row("inner", 17, lambda k: arm(k), -30, 27, .44, .72, .052, SHELL, 0, .14, MAIN)
row("inner", 17, lambda k: (arm(k)[0] - .01, arm(k)[1] + .005), -24, 34, .30, .47, .046, SHELL, .022, .12)
row("inner", 16, lambda k: (arm(k)[0] - .015, arm(k)[1] + .012), -14, 46, .18, .29, .038, WHITE, .040, .1)
row("inner", 18, lambda k: (arm(k)[0] - .02, arm(k)[1] + .02), 0, 60, .10, .15, .028, WHITE, .054, .08)
put("inner", WHITE, tube([(*arm(k), .02) for k in (0, .2, .4, .6, .8, 1)], [.044, .04, .036, .032, .029, .026], 10, .8, 3))
# small ones lie along the arm like scales, up to its front edge
for r_ in range(4):
    for i in range(20): k = (i + .5 * (r_ % 2)) / 20; x, y = arm(k); q = D(47 - 16 * k); o = -.030 + r_ * .021; feather(WHITE if r_ % 2 else SHELL, "inner", x - math.sin(q) * o, y + math.cos(q) * o, q + D(-26 + r_ * 13), .085, .024, .062 - abs(r_ - 1.4) * .008 - i * .0004, .25, .05, None, .1, 5)
for i in (0, 6): k = (i + .3) / 6.6; x, y = arm(k); put("inner", METAL, ring(.064 - .012 * k, .008, .014, 20, 6), T(x, y, .03) @ Euler((0, 0, D(-48 + 14 * k))).to_matrix().to_4x4())
# its hand: the long ones
hand = lambda k: (.03 + .09 * (1 - k), .02 + .10 * k)
row("outer", 15, hand, 6, 88, .66, .90, .056, SHELL, .002, .12, MAIN, .92)
row("outer", 14, hand, 16, 90, .44, .58, .05, SHELL, .024, .1)
row("outer", 12, hand, 28, 94, .27, .36, .042, WHITE, .042, .08)
row("outer", 11, hand, 40, 98, .15, .2, .032, WHITE, .056, .07)
put("outer", METAL, ball((.05, .05, .03), 14, 8), T(.01, .02, .05)); put("outer", GLOW, ball((.022, .03, .02), 12, 7), T(.01, .02, .07))
for i in range(5): a = D(60 + i * 30); put("outer", METAL, tube([(.01 + math.cos(a) * .04, .02 + math.sin(a) * .04, .05), (.01 + math.cos(a) * .11, .02 + math.sin(a) * .11, .055)], [.012, .001], 5, 1, 1))
# the lower ones: a fan
fan = lambda k: (.02 + .10 * (1 - k), -.02 - .05 * k)
row("fan", 17, fan, 8, -84, .92, .56, .05, CLOTH, 0, .14, MAIN)
row("fan", 16, fan, 4, -82, .62, .38, .046, SHELL, .022, .12)
row("fan", 14, fan, 0, -80, .38, .25, .04, SHELL, .040, .1)
row("fan", 12, fan, -4, -78, .2, .14, .032, WHITE, .054, .08)
put("fan", METAL, ball((.05, .05, .03), 14, 8), T(.05, -.03, .055)); put("fan", GLOW2, ball((.024, .024, .018), 12, 7), T(.05, -.03, .078))

# ───── a spire, like the hilt and the blade of a sword
put("spire", METAL, loft([(0, .001, .001), (.02, .035, .035), (.05, .042, .042), (.075, .02, .02), (.11, .017, .017), (.14, .034, .034), (.17, .036, .036), (.2, .018, .018), (.3, .016, .016), (.32, .03, .03), (.35, .03, .03), (.37, .015, .015), (.44, .02, .02), (.62, .012, .012), (1, .0008, .0008)], 8, 2, 2))
for y, l in ((.155, .13), (.335, .085), (.44, .05)):
    for s in (-1, 1):
        for k in (0, 1): d = (s, 0) if k == 0 else (0, s); put("spire", METAL, tube([(0, y, 0), (d[0] * l * .6, y + .004, d[1] * l * .6), (d[0] * l, y + .03, d[1] * l)], [.013, .009, .001], 6, 1, 2))
put("spire", GLOW, ball((.024, .034, .024), 12, 8), T(0, .25, 0)); put("spire", MAIN, ring(.034, .005, .006, 16, 6), T(0, .25, 0))

save(lambda who: {bone: T(i * 6) for i, bone in enumerate(who)}) # far apart, so that no part takes another's light
