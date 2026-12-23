# Renders the companions a member can keep beside their picture, as small transparent pictures.
#   blender -b -P art/buddies.py
import bpy, sys, math, os
from mathutils import Vector
ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
bpy.ops.wm.read_factory_settings(use_empty=True)
S = bpy.context.scene; S.render.engine = "CYCLES"
pr = bpy.context.preferences.addons["cycles"].preferences
try:
    pr.compute_device_type = "OPTIX"; pr.get_devices(); [setattr(d, "use", d.type == "OPTIX") for d in pr.devices]; S.cycles.device = "GPU"
except Exception as e: print(e)
S.cycles.samples = 160; S.cycles.use_denoising = True; S.render.film_transparent = True; S.render.resolution_x = S.render.resolution_y = 320
S.view_settings.view_transform = "Standard"; S.render.image_settings.file_format = "WEBP"; S.render.image_settings.color_mode = "RGBA"; S.render.image_settings.quality = 88
S.world = bpy.data.worlds.new("w"); S.world.use_nodes = True
bg = next(n for n in S.world.node_tree.nodes if n.type == "BACKGROUND"); bg.inputs[0].default_value = (.62, .45, 1, 1); bg.inputs[1].default_value = .55
def hexc(h): return tuple(((int(h[i:i+2], 16) / 255) ** 2.2) for i in (0, 2, 4))
def lamp(at, size, power, color):
    l = bpy.data.lights.new("l", "AREA"); l.size = size; l.energy = power; l.color = color; o = bpy.data.objects.new("l", l); S.collection.objects.link(o); o.location = at; o.rotation_euler = (-Vector(at)).to_track_quat("-Z", "Y").to_euler()
lamp((-3, -4, 5), 2.5, 420, (1, .95, 1)); lamp((4, 2, 1), 3, 380, (1, .35, .85)); lamp((-3.5, 3, -1), 3, 260, (.4, .45, 1))
cam = bpy.data.objects.new("c", bpy.data.cameras.new("c")); S.collection.objects.link(cam); S.camera = cam; cam.location = (0, -9, 1.6); cam.data.lens = 85; cam.rotation_euler = (Vector((0, 0, .02)) - cam.location).to_track_quat("-Z", "Y").to_euler()
def mat(color, rough=.18, emit=0, glow=None):
    m = bpy.data.materials.new("m"); m.use_nodes = True; b = next(n for n in m.node_tree.nodes if n.type == "BSDF_PRINCIPLED")
    b.inputs["Base Color"].default_value = (*hexc(color), 1); b.inputs["Roughness"].default_value = rough; b.inputs["Subsurface Weight"].default_value = .35 if not emit else 0; b.inputs["Subsurface Radius"].default_value = (.5, .25, .5); b.inputs["Coat Weight"].default_value = .8; b.inputs["Coat Roughness"].default_value = .06
    if emit: b.inputs["Emission Color"].default_value = (*hexc(glow or color), 1); b.inputs["Emission Strength"].default_value = emit
    return m
made = []
def keep(o, m): o.data.materials.clear(); o.data.materials.append(m); [setattr(p, "use_smooth", True) for p in getattr(o.data, "polygons", [])]; made.append(o); return o
def ball(at, r, m, sq=(1, 1, 1), rot=(0, 0, 0)):
    bpy.ops.mesh.primitive_uv_sphere_add(segments=48, ring_count=32, radius=r, location=at, rotation=rot); o = bpy.context.object; o.scale = sq; return keep(o, m)
def melt(parts, m, res=.05):
    """Balls that flow into each other: (x, y, z, r)."""
    mb = bpy.data.metaballs.new("mb"); mb.resolution = mb.render_resolution = res; mb.threshold = .32
    for x, y, z, r in parts: e = mb.elements.new(); e.co = (x, y, z); e.radius = r * 1.45
    o = bpy.data.objects.new("mb", mb); S.collection.objects.link(o); mb.materials.append(m); made.append(o); return o
def cone(at, r, h, m, rot=(0, 0, 0)):
    bpy.ops.mesh.primitive_cone_add(vertices=40, radius1=r, radius2=r * .12, depth=h, location=at, rotation=rot); o = bpy.context.object; bv = o.modifiers.new("b", "BEVEL"); bv.width = r * .25; bv.segments = 5; return keep(o, m)
def ring(at, R, r, m, rot): bpy.ops.mesh.primitive_torus_add(major_radius=R, minor_radius=r, major_segments=80, minor_segments=20, location=at, rotation=rot); return keep(bpy.context.object, m)
INK = "1a0630"
def face(z=.1, y=-.95, gap=.3, r=.12, cheeks=True, smile=True):
    k = mat(INK, .05); w = mat("ffffff", .1, 1.2)
    for s in (-1, 1):
        ball((s * gap, y, z), r, k, (.82, .5, 1.15)); ball((s * gap - r * .28, y - r * .5, z + r * .45), r * .3, w)
        if cheeks: ball((s * (gap + .25), y + .1, z - .17), .1, mat("ff6fc4", .5), (1.2, .35, .7))
    if smile:
        c = bpy.data.curves.new("s", "CURVE"); c.dimensions = "3D"; c.bevel_depth = .026; c.bevel_resolution = 4; sp = c.splines.new("POLY"); sp.points.add(10)
        for i in range(11): t = (i / 10 - .5) * 2; sp.points[i].co = (t * .1, y - .035, z - .12 - .06 * (1 - t * t), 1)
        o = bpy.data.objects.new("s", c); S.collection.objects.link(o); c.materials.append(k); made.append(o)
def jelly():
    m = mat("d86bff", .1); melt([(0, 0, .35, .95), (0, 0, .05, .8)], m)
    for i in range(7):
        a = i / 7 * math.tau
        for j in range(6): ball((math.cos(a) * (.55 - j * .03) + math.sin(j * .9 + i) * .08, math.sin(a) * .5, -.35 - j * .15), .12 - j * .014, m)
    face(.3, -.93)
def ghost():
    m = mat("efe4ff", .22); melt([(0, 0, .35, .85), (0, 0, -.1, .82), (-.5, 0, -.62, .34), (0, -.1, -.68, .36), (.5, 0, -.62, .34), (-.85, -.2, -.05, .24), (.85, -.2, .1, .24)], m); face(.32, -.86, .27)
def cat():
    m = mat("7a3dff", .2); ball((0, 0, 0), .98, m, (1.05, .95, .92))
    for s in (-1, 1): cone((s * .55, 0, .86), .34, .62, m, (0, s * .38, 0)); cone((s * .55, -.12, .84), .2, .42, mat("ff8ad8", .4), (0, s * .38, 0))
    for i in range(9): t = i / 8; ball((.8 + .5 * math.sin(t * 2.4), .35, -.55 + t * 1.25), .17 - t * .03, m)
    face(.08, -.93, .32, .13, smile=False); ball((0, -.96, -.06), .055, mat("ff8ad8", .3), (1.3, .6, .8))
def star():
    import bmesh
    m = mat("ffc65c", .16, .25, "ff9a2e"); me = bpy.data.meshes.new("st"); b = bmesh.new(); f, k = [], []
    for i in range(10): r = 1.12 if i % 2 == 0 else .62; a = math.pi / 2 + i * math.pi / 5; f.append(b.verts.new((math.cos(a) * r, -.24, math.sin(a) * r))); k.append(b.verts.new((math.cos(a) * r, .24, math.sin(a) * r)))
    c1, c2 = b.verts.new((0, -.55, 0)), b.verts.new((0, .55, 0))
    for i in range(10): j = (i + 1) % 10; b.faces.new((f[i], f[j], c1)); b.faces.new((k[j], k[i], c2)); b.faces.new((f[j], f[i], k[i], k[j]))
    b.to_mesh(me); b.free(); o = bpy.data.objects.new("st", me); S.collection.objects.link(o); keep(o, m); q = o.modifiers.new("s", "SUBSURF"); q.levels = q.render_levels = 4
    face(.02, -.5, .22, .105)
def moon():
    m = mat("e9dcff", .45); ball((0, 0, 0), .82, m); d = mat("bda4ee", .6)
    for x, z, r in ((-.5, .42, .15), (.48, .5, .1), (.1, .68, .08), (.42, -.5, .14), (-.35, -.58, .09)): y = -math.sqrt(max(0, .82 ** 2 - x * x - z * z)); ball((x * .98, y * .98, z * .98), r, d, (1, .35, 1), (0, 0, 0))
    ring((0, 0, 0), 1.28, .07, mat("ff5fd0", .15, .3), (.32, .3, 0)); face(.04, -.8, .26, .11)
def shroom():
    ball((0, 0, -.5), .58, mat("fbeeff", .35), (1, 1, 1.05)); m = mat("ff3fb4", .14)
    o = ball((0, 0, .2), 1.08, m, (1, 1, .78)); b = o.modifiers.new("c", "BOOLEAN"); bpy.ops.mesh.primitive_cube_add(size=4, location=(0, 0, -2.02 + .02)); q = bpy.context.object; q.hide_render = True; b.object = q; b.operation = "DIFFERENCE"; made.append(q)
    w = mat("fff2ff", .3)
    for a, e, r in ((-1.9, .5, .2), (-1.15, .75, .17), (-1.6, 1.15, .15), (-.6, .4, .15), (-2.6, .75, .16)): ball((math.cos(a) * math.cos(e) * 1.06, math.sin(a) * math.cos(e) * 1.06, .2 + math.sin(e) * .83), r, w, (1, 1, .7))
    face(-.42, -.56, .2, .09)
def dragon():
    m = mat("22d3b0", .16); d = mat("c8fff0", .3); melt([(0, 0, .3, .78), (0, -.35, .12, .5), (0, .05, -.5, .62), (-.42, -.2, -.85, .26), (.42, -.2, -.85, .26), (.6, .4, -.6, .3), (.92, .4, -.35, .22), (1.08, .4, -.08, .16)], m)
    ball((0, -.32, -.52), .42, d, (1, .8, 1.1))
    for s in (-1, 1): cone((s * .36, .1, 1.0), .13, .42, mat("ffd98a", .2), (0, s * .3, 0)); [ball((s * (.62 + i * .16), .3, .0 + i * .17), .22 - i * .035, mat("b06bff", .15), (1.2, .3, .9), (0, -s * .7, 0)) for i in range(4)]
    face(.42, -.72, .3, .12, smile=False)
    for s in (-1, 1): ball((s * .1, -.86, .1), .035, mat(INK, .3))
def comet():
    m = mat("5b7bff", .1, .2, "4a5cff"); ball((-.3, -.1, -.3), .7, m)
    for i in range(9): t = i / 8; ball((-.3 + t * 1.35, .1, -.3 + t * 1.3), .62 * (1 - t) ** .8 + .05, mat(("7a6bff", "b06bff", "ff6fd8")[min(2, i // 3)], .15, .35))
    ball((-.95, 0, .72), .09, mat("ffffff", .2, 3)); ball((.55, 0, -.85), .06, mat("ffffff", .2, 3)); face(-.24, -.78, .24, .11)
for f in (jelly, ghost, cat, star, moon, shroom, dragon, comet):
    if "--" in sys.argv and f.__name__ not in sys.argv: continue
    f(); S.render.filepath = os.path.join(ROOT, "public", "buddies", f.__name__ + ".webp"); bpy.ops.render.render(write_still=True)
    for o in made: bpy.data.objects.remove(o, do_unlink=True)
    made.clear()
