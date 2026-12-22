# Baut vereinfachte 3D-Modelle der KZ-Gedenkstätte Dachau nach freien Fotos (siehe ../QUELLEN.md).
# Aufruf (ohne Blender-Fenster):
#   blender.exe -b --factory-startup --python bau_modelle.py              -> alle Modelle
#   blender.exe -b --factory-startup --python bau_modelle.py -- kapelle   -> nur ein Modell
# Ergebnis im Ordner darüber: <id>.glb (für den 3D-Betrachter) und <id>.jpg (Vorschau).
# Konvention: Vorderseite zeigt nach -Y, Boden-Objekte heißen "Boden ..." (darauf kann man im Betrachter gehen).
import bpy, bmesh, math, os, random, sys
import numpy as np
from mathutils import Vector

OUT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
rng = np.random.default_rng(3)

# ======================================================================
# Texturen (als Bilder erzeugt und in die GLB-Datei gepackt)
# ======================================================================
def _img(name, n, fn):
    if name in bpy.data.images:
        return bpy.data.images[name]
    px = np.ones((n, n, 4), dtype=np.float32)
    rgb = fn(n)
    px[..., :3] = np.clip(rgb, 0, 1)
    img = bpy.data.images.new(name, n, n)
    img.pixels.foreach_set(px.ravel())
    img.pack()
    return img

def noise(n, s):
    return rng.normal(0, s, (n, n))

def col(v, r, g, b):
    return np.stack([v * r, v * g, v * b], -1)

TEX = {
    'putz':      lambda n: col(0.80 + noise(n, .018), 1, .985, .94),
    'putzgrau':  lambda n: col(0.62 + noise(n, .02), 1, .99, .96),
    'kies':      lambda n: col(0.60 + noise(n, .09), 1, .97, .91),
    'gras':      lambda n: col(0.40 + noise(n, .06), .62, 1, .34),
    'beton':     lambda n: col(0.55 + noise(n, .03) - ((np.mgrid[0:n, 0:n][0] % 32) < 1) * .05, 1, .99, .95),
    'platten':   lambda n: col(0.50 + noise(n, .03) - (((np.mgrid[0:n, 0:n][0] % 64) < 2) | ((np.mgrid[0:n, 0:n][1] % 96) < 2)) * .12, .95, .98, 1),
    'ziegelrot': lambda n: col(0.42 + noise(n, .03) - (((np.mgrid[0:n, 0:n][0] % 16) < 2)) * .15, 1, .34, .22),
    'ziegeldkl': lambda n: col(0.20 + noise(n, .02) - (((np.mgrid[0:n, 0:n][0] % 16) < 2)) * .06, 1, .78, .68),
    'blechgrau': lambda n: col(0.36 + noise(n, .015) - ((np.mgrid[0:n, 0:n][1] % 24) < 2) * .06, 1, 1, 1.03),
    'holzdkl':   lambda n: col(0.20 + noise(n, .015) - ((np.mgrid[0:n, 0:n][1] % 16) < 1) * .08, 1, .62, .38),
    'holzhell':  lambda n: col(0.55 + noise(n, .03) - ((np.mgrid[0:n, 0:n][1] % 32) < 1) * .15, 1, .72, .45),
    'rundholz':  lambda n: col(0.50 + 0.18 * np.sin(np.mgrid[0:n, 0:n][0] / 32 * np.pi) ** 0.5 * 0 + noise(n, .03)
                               - (np.abs(np.sin(np.mgrid[0:n, 0:n][0] / 32 * np.pi)) < .25) * .22, 1, .66, .34),
    'schindel':  lambda n: col(0.24 + noise(n, .03) - ((np.mgrid[0:n, 0:n][0] % 16) < 2) * .08, 1, .72, .55),
    'backstein': None,   # siehe unten
    'feldstein': None,
    'basalt':    None,
    'pflaster':  None,
}

def _steine(n, base, colors, rx, ry, rows):
    """Ungleich runde Steine (Feldstein, Pflaster, Basalt)."""
    img = np.zeros((n, n, 3)) + base
    yy, xx = np.mgrid[0:n, 0:n]
    step = n / rows
    for r in range(rows + 1):
        x = -rng.uniform(0, step)
        while x < n + step:
            w = rng.uniform(.7, 1.3) * step * rx
            cy, cx = r * step + rng.uniform(-step * .15, step * .15), x + w / 2
            c = colors[rng.integers(len(colors))] * rng.uniform(.85, 1.12)
            m = ((xx - cx) / (w / 2)) ** 2 + ((yy - cy) / (step * ry / 2)) ** 2 < 1
            img[m] = c
            x += w + step * .08
    return img

def _backstein(n):
    yy, xx = np.mgrid[0:n, 0:n]
    row = (yy // 16) % 2
    fuge = ((yy % 16) < 2) | (((xx + row * 16) % 32) < 2)
    v = 0.40 + noise(n, .035) + rng.normal(0, .04, (n // 16 + 1, n // 32 + 2))[yy // 16, (xx + row * 16) // 32]
    rgb = col(v, 1, .45, .30)
    rgb[fuge] = [0.55, 0.52, 0.48]
    return rgb

TEX['backstein'] = _backstein
TEX['feldstein'] = lambda n: _steine(n, np.array([.32, .30, .28]), [np.array(c) for c in ([.72, .70, .66], [.62, .60, .56], [.78, .75, .70], [.55, .52, .48])], 1.1, .8, 10)
TEX['basalt'] = lambda n: _steine(n, np.array([.10, .10, .10]), [np.array(c) for c in ([.24, .24, .25], [.30, .30, .31], [.20, .20, .21])], 1.6, .9, 8)
TEX['pflaster'] = lambda n: _steine(n, np.array([.25, .24, .22]), [np.array(c) for c in ([.55, .53, .50], [.48, .46, .44], [.60, .58, .55])], .9, .9, 12)

MATS = {}
def mat(name, rgb=None, tex=None, rough=.85, metal=0.0, alpha=None):
    key = name
    if key in MATS:
        return MATS[key]
    m = bpy.data.materials.new(name)
    m.use_nodes = True
    nt = m.node_tree
    bsdf = next(n for n in nt.nodes if n.type == "BSDF_PRINCIPLED")
    bsdf.inputs["Roughness"].default_value = rough
    bsdf.inputs["Metallic"].default_value = metal
    if tex:
        t = nt.nodes.new("ShaderNodeTexImage")
        t.image = _img(tex, 256 if tex not in ('kies', 'gras') else 512, TEX[tex])
        nt.links.new(t.outputs["Color"], bsdf.inputs["Base Color"])
    else:
        bsdf.inputs["Base Color"].default_value = (*rgb, 1)
    MATS[key] = m
    return m

def M(key):
    """Häufige Materialien."""
    tbl = {
        'putz': dict(tex='putz'), 'putzgrau': dict(tex='putzgrau'), 'kies': dict(tex='kies', rough=1), 'gras': dict(tex='gras', rough=1),
        'beton': dict(tex='beton'), 'platten': dict(tex='platten'), 'ziegelrot': dict(tex='ziegelrot'), 'ziegeldkl': dict(tex='ziegeldkl'),
        'blechgrau': dict(tex='blechgrau', rough=.6), 'holzdkl': dict(tex='holzdkl'), 'holzhell': dict(tex='holzhell'),
        'rundholz': dict(tex='rundholz'), 'schindel': dict(tex='schindel'), 'backstein': dict(tex='backstein'),
        'feldstein': dict(tex='feldstein'), 'basalt': dict(tex='basalt'), 'pflaster': dict(tex='pflaster', rough=1),
        'rahmen': dict(rgb=(.92, .91, .87), rough=.5), 'glas': dict(rgb=(.04, .05, .07), rough=.08, metal=.3),
        'eisen': dict(rgb=(.035, .035, .035), rough=.45, metal=.8), 'bronze': dict(rgb=(.09, .07, .05), rough=.5, metal=.7),
        'tuer': dict(rgb=(.25, .17, .10)), 'tuergruen': dict(rgb=(.18, .27, .20)), 'sockel': dict(rgb=(.52, .50, .47)),
        'granit': dict(rgb=(.58, .57, .55), rough=.7), 'stamm': dict(rgb=(.22, .16, .11)), 'birke': dict(rgb=(.85, .84, .80)),
        'laub1': dict(rgb=(.13, .27, .06)), 'laub2': dict(rgb=(.18, .33, .08)), 'laub3': dict(rgb=(.11, .23, .05)),
        'birkenlaub': dict(rgb=(.30, .45, .12)), 'gold': dict(rgb=(.80, .60, .18), rough=.3, metal=1), 'stahl': dict(rgb=(.40, .42, .44), rough=.4, metal=.8),
        'ikone': dict(rgb=(.10, .22, .55)), 'drahtgrau': dict(rgb=(.25, .25, .25), rough=.5, metal=.6),
    }
    return mat(key, **tbl[key])

# ======================================================================
# Bau-Helfer
# ======================================================================
def link(o):
    bpy.context.scene.collection.objects.link(o)
    return o

def uv_box(o, f):
    """UVs nach Weltmaßen: eine Texturkachel = f Meter."""
    me = o.data
    bm = bmesh.new(); bm.from_mesh(me)
    uv = bm.loops.layers.uv.verify()
    mw = o.matrix_world
    for face in bm.faces:
        n = face.normal
        ax = max(range(3), key=lambda i: abs(n[i]))
        a, b = [(1, 2), (0, 2), (0, 1)][ax]
        for lp in face.loops:
            co = mw @ lp.vert.co
            lp[uv].uv = (co[a] / f, co[b] / f)
    bm.to_mesh(me); bm.free()

def new_obj(name, bm, material, uvf=None):
    me = bpy.data.meshes.new(name); bm.to_mesh(me); bm.free()
    o = link(bpy.data.objects.new(name, me))
    me.materials.append(material)
    if uvf: uv_box(o, uvf)
    return o

def quader(name, size, loc, material, uvf=1.0, rz=0.0, rx=0.0):
    bm = bmesh.new()
    bmesh.ops.create_cube(bm, size=1)
    bmesh.ops.scale(bm, vec=size, verts=bm.verts)
    bmesh.ops.rotate(bm, cent=(0, 0, 0), matrix=__import__('mathutils').Euler((rx, 0, rz)).to_matrix(), verts=bm.verts)
    bmesh.ops.translate(bm, vec=loc, verts=bm.verts)
    return new_obj(name, bm, material, uvf)

def prisma(name, profil, y0, y1, material, uvf=1.0, achse='y'):
    """Polygon profil [(a, z), ...] entlang einer Achse extrudiert (achse='y': a=x, achse='x': a=y)."""
    bm = bmesh.new()
    def P(a, z, t):
        return (a, t, z) if achse == 'y' else (t, a, z)
    v0 = [bm.verts.new(P(a, z, y0)) for a, z in profil]
    v1 = [bm.verts.new(P(a, z, y1)) for a, z in profil]
    bm.faces.new(v0); bm.faces.new(list(reversed(v1)))
    k = len(profil)
    for i in range(k):
        j = (i + 1) % k
        bm.faces.new([v0[i], v0[j], v1[j], v1[i]])
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    return new_obj(name, bm, material, uvf)

def bogen_profil(w, h, stich, seg=16):
    """Öffnung: Rechteck w x h mit Stichbogen (stich = Bogenhöhe; stich = w/2 -> Rundbogen)."""
    pts = [(-w / 2, -0.05), (w / 2, -0.05), (w / 2, h)]
    if stich > 0.01:
        R = (w * w / 4 + stich * stich) / (2 * stich)
        cz = h + stich - R
        a0 = math.asin((w / 2) / R)
        for i in range(1, seg):
            a = a0 - 2 * a0 * i / seg
            pts.append((R * math.sin(a), cz + R * math.cos(a)))
    pts.append((-w / 2, h))
    return pts

def minus(obj, cutter):
    mod = obj.modifiers.new("cut", "BOOLEAN")
    mod.operation = "DIFFERENCE"; mod.object = cutter; mod.solver = 'EXACT'
    bpy.context.view_layer.objects.active = obj
    bpy.ops.object.modifier_apply(modifier=mod.name)
    bpy.data.objects.remove(cutter, do_unlink=True)

def oeffnung(obj, x, y, w, h, stich, tiefe=3.0, z0=0.0, achse='y'):
    """Schneidet eine Tür/Tor-Öffnung in obj (Wandebene senkrecht zu achse)."""
    prof = [(a + (x if achse == 'y' else y), z + z0) for a, z in bogen_profil(w, h, stich)]
    if achse == 'y':
        c = prisma("cut", prof, y - tiefe / 2, y + tiefe / 2, M('putz'))
    else:
        c = prisma("cut", prof, x - tiefe / 2, x + tiefe / 2, M('putz'), achse='x')
    minus(obj, c)
    uv_box(obj, 2.0)

def zylinder(name, r, h, loc, material, verts=24, r2=None, uvf=1.0):
    bm = bmesh.new()
    bmesh.ops.create_cone(bm, cap_ends=True, segments=verts, radius1=r, radius2=r if r2 is None else r2, depth=h)
    bmesh.ops.translate(bm, vec=(loc[0], loc[1], loc[2] + h / 2), verts=bm.verts)
    return new_obj(name, bm, material, uvf)

def kugel(name, r, loc, material, scale=(1, 1, 1), sub=2):
    bm = bmesh.new()
    bmesh.ops.create_icosphere(bm, subdivisions=sub, radius=r)
    bmesh.ops.scale(bm, vec=scale, verts=bm.verts)
    bmesh.ops.translate(bm, vec=loc, verts=bm.verts)
    return new_obj(name, bm, material)

def rohr(name, punkte, r, material):
    """Dünnes Rohr/Stab entlang einer Punktliste (Eisen, Bronze, Draht)."""
    cu = bpy.data.curves.new(name, 'CURVE'); cu.dimensions = '3D'
    sp = cu.splines.new('POLY'); sp.points.add(len(punkte) - 1)
    for p, q in zip(sp.points, punkte):
        p.co = (*q, 1)
    cu.bevel_depth = r; cu.bevel_resolution = 1; cu.use_fill_caps = True
    o = link(bpy.data.objects.new(name, cu))
    bpy.context.view_layer.objects.active = o
    o.select_set(True)
    bpy.ops.object.convert(target='MESH')
    o.data.materials.clear(); o.data.materials.append(material)
    o.select_set(False)
    return o

def walmdach(name, w, d, h, first, loc, material, uvf=1.2):
    """Walmdach (first = Firstlänge entlang x; 0 = Zeltdach)."""
    bm = bmesh.new(); x, y, z = loc
    v = [bm.verts.new(p) for p in [(x - w / 2, y - d / 2, z), (x + w / 2, y - d / 2, z), (x + w / 2, y + d / 2, z), (x - w / 2, y + d / 2, z),
                                   (x - first / 2, y, z + h), (x + first / 2, y, z + h)]]
    for f in [(0, 1, 5, 4), (2, 3, 4, 5), (1, 2, 5), (3, 0, 4), (0, 3, 2, 1)]:
        bm.faces.new([v[i] for i in f])
    bmesh.ops.remove_doubles(bm, verts=bm.verts, dist=0.001)
    return new_obj(name, bm, material, uvf)

def satteldach(name, laenge, breite, h, loc, material, achse='x', dicke=0.25, uvf=1.2):
    """Satteldach als zwei Platten, First entlang achse."""
    x, y, z = loc
    prof = [(-breite / 2, 0), (0, h), (breite / 2, 0), (breite / 2, -dicke), (0, h - dicke * 1.4), (-breite / 2, -dicke)]
    if achse == 'x':
        o = prisma(name, [(a + y, zz + z) for a, zz in prof], x - laenge / 2, x + laenge / 2, material, uvf, achse='x')
    else:
        o = prisma(name, [(a + x, zz + z) for a, zz in prof], y - laenge / 2, y + laenge / 2, material, uvf)
    return o

def giebel(name, breite, h, x, y0, y1, z, material, achse='x'):
    """Dreieckige Giebelwand (füllt das Dach unten aus)."""
    if achse == 'x':
        return prisma(name, [(-breite / 2 + y0, z), (breite / 2 + y0, z), (y0, z + h)], x - y1 / 2, x + y1 / 2, material, 2.0, achse='x')
    return prisma(name, [(-breite / 2 + x, z), (breite / 2 + x, z), (x, z + h)], y0, y1, material, 2.0)

def bogenwand(name, r, dicke, h, von, bis, loc, material, seg=40, uvf=1.5):
    """Runde Wand (Zylinderschale) von Winkel von bis bis (Grad, 0 = +x, 90 = +y)."""
    bm = bmesh.new(); x, y, z = loc
    n = max(2, int(seg * abs(bis - von) / 360) + 1)
    outer, inner = [], []
    for i in range(n + 1):
        a = math.radians(von + (bis - von) * i / n)
        for lst, rr in ((outer, r), (inner, r - dicke)):
            lst.append((bm.verts.new((x + rr * math.cos(a), y + rr * math.sin(a), z)),
                        bm.verts.new((x + rr * math.cos(a), y + rr * math.sin(a), z + h))))
    for i in range(n):
        o0, o1, i0, i1 = outer[i], outer[i + 1], inner[i], inner[i + 1]
        bm.faces.new([o0[0], o1[0], o1[1], o0[1]])
        bm.faces.new([i1[0], i0[0], i0[1], i1[1]])
        bm.faces.new([o0[1], o1[1], i1[1], i0[1]])
        bm.faces.new([i0[0], i1[0], o1[0], o0[0]])
    for e in (0, n):
        o_, i_ = outer[e], inner[e]
        bm.faces.new([o_[0], o_[1], i_[1], i_[0]])
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    me = bpy.data.meshes.new(name); bm.to_mesh(me); bm.free()
    o = link(bpy.data.objects.new(name, me)); me.materials.append(material)
    # UV zylindrisch: Umfang x Höhe
    bm = bmesh.new(); bm.from_mesh(me); uv = bm.loops.layers.uv.verify()
    for f in bm.faces:
        for lp in f.loops:
            co = lp.vert.co
            ang = math.atan2(co.y - y, co.x - x)
            lp[uv].uv = (ang * r / uvf, (co.z - z) / uvf) if abs(f.normal.z) < .5 else (co.x / uvf, co.y / uvf)
    bm.to_mesh(me); bm.free()
    return o

def text(name, s, loc, size, material, rot=(math.radians(90), 0, 0), extrude=0.02):
    bpy.ops.object.text_add(location=loc, rotation=rot)
    o = bpy.context.object
    o.data.body = s; o.data.align_x = 'CENTER'; o.data.align_y = 'CENTER'
    o.data.size = size; o.data.extrude = extrude
    o.data.materials.append(material)
    bpy.ops.object.convert(target='MESH')
    o.name = name
    return o

def boden(name, w, d, loc, material, uvf=3.0, z=0.0):
    bm = bmesh.new()
    x, y = loc
    v = [bm.verts.new((x + a * w / 2, y + b * d / 2, z)) for a, b in ((-1, -1), (1, -1), (1, 1), (-1, 1))]
    bm.faces.new(v)
    return new_obj("Boden " + name, bm, material, uvf)

def rampe(name, x0, x1, y0, y1, z0, z1, material, uvf=1.5):
    """Schräge Bodenfläche: bei y0 Höhe z0, bei y1 Höhe z1."""
    bm = bmesh.new()
    v = [bm.verts.new(p) for p in ((x0, y0, z0), (x1, y0, z0), (x1, y1, z1), (x0, y1, z1))]
    bm.faces.new(v)
    return new_obj("Boden " + name, bm, material, uvf)

def stufen(name, x0, x1, y0, y1, z0, z1, n, material):
    """Treppe von (y0, z0) nach (y1, z1) mit n Stufen (begehbar)."""
    objs = []
    for i in range(n):
        za = z0 + (z1 - z0) * (i + 1) / n
        ya, yb = y0 + (y1 - y0) * i / n, y0 + (y1 - y0) * (i + 1) / n
        lo = min(z0, z1) - 0.05
        objs.append(quader(f"Boden {name}", (x1 - x0, abs(yb - ya), za - lo), ((x0 + x1) / 2, (ya + yb) / 2, (za + lo) / 2), material))
    return objs

def fenster(x, y, z, w=1.2, h=1.5, s=-1, sprossen=(2, 2), achse='y', rahmen=None, bank=True):
    """Fenster mit Rahmen und Sprossen auf einer Wand. s = Richtung der Wandaußenseite (-1: Blick nach -y)."""
    R = rahmen or M('rahmen')
    def Q(n, sz, dx, dz, dy):
        if achse == 'y':
            return quader(n, (sz[0], sz[1], sz[2]), (x + dx, y + s * dy, z + dz), R if n != 'Glas' else M('glas'))
        return quader(n, (sz[1], sz[0], sz[2]), (x + s * dy, y + dx, z + dz), R if n != 'Glas' else M('glas'))
    Q('Glas', (w, .08, h), 0, 0, .01)
    for dx in (-w / 2, w / 2):
        Q('Rahmen', (.09, .12, h + .09), dx, 0, .04)
    for dz in (-h / 2, h / 2):
        Q('Rahmen', (w + .09, .12, .09), 0, dz, .04)
    cols, rows = sprossen
    for i in range(1, cols):
        Q('Rahmen', (.05, .1, h), -w / 2 + w * i / cols, 0, .05)
    for i in range(1, rows):
        Q('Rahmen', (w, .1, .05), 0, -h / 2 + h * i / rows, .05)
    if bank:
        Q('Rahmen', (w + .25, .22, .07), 0, -h / 2 - .05, .1)

def laubbaum(x, y, s=1.0):
    zylinder("Stamm", .3 * s, 5 * s, (x, y, 0), M('stamm'), verts=8)
    for dx, dy, dz, r in ((0, 0, 6.6, 3.2), (1.5, .8, 5.8, 2.4), (-1.4, -.9, 7.4, 2.3), (.3, -1.3, 8.2, 2.0)):
        kugel("Krone", r * s, (x + dx * s, y + dy * s, dz * s), M(random.choice(('laub1', 'laub2', 'laub3'))), (1, 1, .85))

def birke(x, y, s=1.0):
    zylinder("Birkenstamm", .16 * s, 9 * s, (x, y, 0), M('birke'), verts=8, r2=.08 * s)
    for dz, r in ((6.5, 1.8), (8.2, 1.5), (9.6, 1.0)):
        kugel("Birkenkrone", r * s, (x + random.uniform(-.5, .5) * s, y + random.uniform(-.5, .5) * s, dz * s), M('birkenlaub'), (1, 1, 1.2), 1)

def pappel(x, y, s=1.0):
    zylinder("Stamm", .3 * s, 6 * s, (x, y, 0), M('stamm'), verts=8)
    kugel("Krone", 1.0, (x, y, 12 * s), M('laub2'), (2.2 * s, 2.2 * s, 8 * s))

def wald(xs, ys, n, art=laubbaum, frei=lambda x, y: True, s=(0.9, 1.3)):
    k = 0; tries = 0
    while k < n and tries < n * 30:
        tries += 1
        x, y = random.uniform(*xs), random.uniform(*ys)
        if frei(x, y):
            art(x, y, random.uniform(*s)); k += 1

def grund(kies=None, gras=220):
    """Wiese überall (leicht abgesenkt), optional Kiesflächen [(w, d, x, y), ...]."""
    boden("Wiese", gras, gras, (0, 0), M('gras'), 4.0, z=-0.03)
    for i, (w, d, x, y) in enumerate(kies or []):
        boden(f"Kies {i}", w, d, (x, y), M('kies'), 3.0)

def lagermauer(x0, x1, y, h=3.0):
    """Betonmauer mit Pfeilern und oben schräg nach innen geneigten Pfosten (wie am Lagerrand)."""
    L = x1 - x0
    quader("Lagermauer", (L, .25, h), ((x0 + x1) / 2, y, h / 2), M('beton'), 2.0)
    x = x0
    while x <= x1 + .01:
        quader("Mauerpfeiler", (.35, .4, h + .1), (x, y, (h + .1) / 2), M('beton'), 2.0)
        x += 4

def zaun(x0, x1, y, h=3.2):
    """Betonpfosten mit gebogener Spitze und Stacheldraht."""
    x = x0
    while x <= x1 + .01:
        rohr("Zaunpfosten", [(x, y, 0), (x, y, h), (x, y + .5, h + .45)], .09, M('beton'))
        x += 3.5
    for z in (.4, .9, 1.4, 1.9, 2.4, 2.9):
        rohr("Draht", [(x0, y, z), (x1, y, z)], .012, M('drahtgrau'))

# ======================================================================
# Die Modelle
# ======================================================================
def m_jourhaus():
    B, T, H = 32.0, 11.0, 7.6
    haus = quader("Jourhaus", (B, T, H), (0, 0, H / 2), M('putz'), 2.0)
    oeffnung(haus, 0, 0, 4.4, 2.9, 0.7, tiefe=T + 2)
    quader("Sockel", (B + .1, T + .1, .45), (0, 0, .22), M('sockel'))
    quader("Boden Durchfahrt", (4.4, T, .06), (0, 0, .03), M('platten'))
    # Torrahmen aus Granit mit Stichbogen (Vorder- und Rückseite)
    for s in (-1, 1):
        rahmen = quader("Torrahmen", (6.0, .3, 4.5), (0, s * (T / 2 + .1), 2.25), M('granit'))
        oeffnung(rahmen, 0, s * (T / 2 + .1), 4.4, 2.9, 0.7, tiefe=1)
    quader("Gurtgesims", (B + .1, T + .1, .12), (0, 0, 3.95), M('rahmen'))
    quader("Traufgesims", (B + .6, T + .6, .32), (0, 0, H - .1), M('rahmen'))
    walmdach("Dach", B + 1.6, T + 1.6, 3.6, B - T, (0, 0, H + .05), M('ziegelrot'))
    for x in (-9, 9):
        quader("Schornstein", (.7, .7, 2.4), (x, 2.2, H + 3.2), M('putz'))
    # Wachaufbau aus dunklen Brettern
    quader("Wachaufbau", (6.2, 5.0, 3.4), (0, 0, H + 2.0 + 1.7), M('holzdkl'), 2.0)
    quader("Fensterband", (6.3, 5.1, .9), (0, 0, H + 4.6), M('glas'))
    for x in (-2.3, -.8, .8, 2.3):
        for y in (-2.56, 2.56):
            quader("Pfosten", (.14, .05, .9), (x, y, H + 4.6), M('holzdkl'))
    walmdach("Turmdach", 7.2, 6.0, 1.0, 1.2, (0, 0, H + 5.4), M('blechgrau'))
    # Fenster (Vorder- und Rückseite): unten 3 je Seite, oben 7
    for s in (-1, 1):
        y = s * T / 2
        for x in (-12, -8, -4.6, 4.6, 8, 12):
            fenster(x, y, 2.0, 1.9, 1.45, s, (3, 2))
        for x in (-12, -8, -4, 0, 4, 8, 12):
            fenster(x, y, 5.6, 1.9 if x else 1.2, 1.45, s, (3, 2) if x else (2, 2))
    # Eisentor mit Inschrift in der Durchfahrt
    yt = -T / 2 + .6
    for i in range(15):
        x = -2.1 + i * 4.2 / 14
        quader("Torstab", (.045, .045, 2.6), (x, yt, 1.3), M('eisen'))
    for z in (.12, 1.2, 2.05, 2.6):
        quader("Torriegel", (4.3, .06, .07), (0, yt, z), M('eisen'))
    text("Inschrift", "ARBEIT MACHT FREI", (0, yt - .04, 2.33), .3, M('eisen'))
    # Umgebung
    grund([(70, 46, 0, -T / 2 - 23), (4.4, 30, 0, T / 2 + 15), (70, 26, 0, T / 2 + 30)])
    lagermauer(B / 2 + .5, B / 2 + 40, 2, 3.0)
    lagermauer(-B / 2 - 40, -B / 2 - .5, 2, 3.0)
    random.seed(1)
    wald((-60, 60), (-70, -8), 26, birke, lambda x, y: abs(x) > 26)
    wald((-60, 60), (-70, -8), 10, laubbaum, lambda x, y: abs(x) > 30)
    return dict(kamera=((-13, -34, 2.2), (0, 0, 5)))

def m_wachturm():
    S, H = 3.8, 8.2
    turm = quader("Turm", (S, S, H), (0, 0, H / 2), M('putz'), 2.0)
    oeffnung(turm, 0, -S / 2, 1.0, 2.1, 0, tiefe=.6)
    quader("Tuer", (1.0, .06, 2.1), (0, -S / 2 + .2, 1.05), M('putzgrau'))
    fenster(0, -S / 2, 4.6, 1.0, 1.15, -1, (2, 3))
    fenster(-S / 2, 0, 4.6, 1.0, 1.15, -1, (2, 3), achse='x')
    quader("Kanzel", (4.8, 4.8, .25), (0, 0, H + .12), M('beton'))
    quader("Kanzel Bruestung", (4.7, 4.7, 1.0), (0, 0, H + .75), M('putz'), 2.0)
    quader("Fensterband", (4.6, 4.6, 1.0), (0, 0, H + 1.75), M('glas'))
    for a in (-1.6, -.55, .55, 1.6):
        for s in (-1, 1):
            quader("Pfosten", (.1, .05, 1.0), (a, s * 2.32, H + 1.75), M('holzdkl'))
            quader("Pfosten", (.05, .1, 1.0), (s * 2.32, a, H + 1.75), M('holzdkl'))
    quader("Kanzel oben", (4.8, 4.8, .25), (0, 0, H + 2.38), M('putz'))
    walmdach("Dach", 6.2, 6.2, 2.0, 0, (0, 0, H + 2.5), M('ziegeldkl'))
    # Lagergrenze: Mauer hinten, Zaun, Graben, neutrale Zone (Wiese), Weg
    lagermauer(-45, -3, 2.6); lagermauer(3, 45, 2.6)
    zaun(-45, 45, -5.5)
    prisma("Graben", [(-8.5, -.02), (-9.2, -1.4), (-10.8, -1.4), (-11.5, -.02)], -45, 45, M('beton'), 1.5, achse='x')
    grund([(90, 6, 0, -15.5)])
    random.seed(2)
    wald((-60, 60), (8, 40), 40, laubbaum)
    return dict(kamera=((-10, -22, 2.0), (0, 0, 5.5)))

def m_krematorium():
    L, W, H = 38.0, 11.0, 3.6
    haus = quader("Baracke X", (L, W, H), (0, 0, H / 2), M('backstein'), 1.6)
    for x in (-11, 2, 13):
        oeffnung(haus, x, -W / 2, 1.3, 2.3, 0, tiefe=.8)
        quader("Tuer", (1.3, .06, 2.3), (x, -W / 2 + .15, 1.15), M('tuergruen'))
        stufen("Stufe", x - 1, x + 1, -W / 2 - 1.2, -W / 2, 0, .3, 2, M('beton'))
    for x in (-16, -13.5, -8.5, -6, -3.5, -1, 5, 7.5, 10, 16):
        fenster(x, -W / 2, 1.9, 1.3, 1.35, -1, (2, 3), rahmen=M('rahmen'), bank=False)
    for x in (-15, -10, -5, 0, 5, 10, 15):
        fenster(x, W / 2, 1.9, 1.3, 1.35, 1, (2, 3), bank=False)
    satteldach("Dach", L + 1.2, W + 1.6, 4.0, (0, 0, H), M('ziegeldkl'))
    for s in (-1, 1):
        giebel("Giebel", W, 3.9, s * L / 2 - s * .1, 0, .2, H, M('backstein'), achse='x')
    # zwei Lüftungsgauben und der hohe Schornstein
    for x in (-6, 0):
        quader("Gaube", (1.8, 1.4, 1.2), (x, -1.6, H + 2.5), M('holzdkl'))
        satteldach("Gaubendach", 2.0, 2.0, .7, (x, -1.6, H + 3.1), M('ziegeldkl'), achse='y')
    quader("Schornstein", (1.9, 1.9, 15), (14, 3.5, 7.5), M('backstein'), 1.6)
    quader("Schornsteinkopf", (2.1, 2.1, .3), (14, 3.5, 15.1), M('beton'))
    grund([(80, 40, 0, -14)])
    random.seed(3)
    wald((-60, 60), (10, 50), 30, laubbaum)
    wald((-60, 60), (-50, -36), 14, laubbaum)
    return dict(kamera=((-22, -26, 2.0), (2, 0, 3)))

def m_baracke():
    L, W, H, d = 50.0, 10.0, 3.0, .2
    WAND = M('putzgrau')
    # hohle Baracke: vier Wände, Fußboden, Decke
    vorne = quader("Wand vorne", (L, d, H), (0, -W / 2, H / 2), WAND, 2.0)
    hinten = quader("Wand hinten", (L, d, H), (0, W / 2, H / 2), WAND, 2.0)
    for s in (-1, 1):
        quader("Wand Giebelseite", (d, W, H), (s * L / 2, 0, H / 2), WAND, 2.0)
        giebel("Giebel", W, 1.9, s * (L / 2), 0, d, H, WAND, achse='x')
    quader("Boden Dielen", (L - d, W - d, .1), (0, 0, .05), M('holzhell'), 2.0)
    quader("Decke", (L, W, .08), (0, 0, H + .04), M('holzhell'), 2.0)
    for x in (-14, 14):
        oeffnung(vorne, x, -W / 2, 1.5, 2.3, 0, tiefe=.6, z0=.1)
        stufen("Stufe", x - 1.2, x + 1.2, -W / 2 - 1.0, -W / 2 - .1, 0, .12, 1, M('beton'))
    satteldach("Dach", L + 1.0, W + 1.4, 1.9, (0, 0, H), M('blechgrau'))
    # Fenster mit weißen Rahmen auf beiden Seiten (Holzleisten wie auf dem Foto)
    for s in (-1, 1):
        for x in range(-22, 23, 3):
            if s < 0 and abs(abs(x) - 14) < 1.6:
                continue
            fenster(x, s * W / 2, 1.9, 1.25, 1.2, s, (2, 3), bank=False)
    for x in range(-24, 25, 6):
        for s in (-1, 1):
            quader("Lisene", (.12, .06, H), (x + 1.5, s * (W / 2 + .1), H / 2), M('holzhell'))
    # dreistöckige Holzpritschen im Schlafraum (links)
    for x in range(-23, -3, 2):
        if abs(x + 14) < 1.5:
            continue
        for y0 in (-4.6, 1.4):
            for z in (.45, 1.25, 2.05):
                quader("Pritsche", (1.9, 3.1, .08), (x + .5, y0 + 1.6, z), M('holzhell'))
                quader("Pritschenbrett", (1.9, .05, .3), (x + .5, y0 + (3.15 if y0 < 0 else .05), z + .15), M('holzhell'))
            for dx in (-.45, 1.45):
                for dy in (.05, 3.15):
                    quader("Pfosten", (.09, .09, 2.5), (x + dx, y0 + dy, 1.25), M('holzhell'))
    # Tagesraum (rechts): Tische und Bänke, Spinde
    for x in range(-1, 22, 5):
        quader("Tisch", (3.0, .9, .06), (x + 2, 0, .78), M('holzhell'))
        for dy in (-.75, .75):
            quader("Bank", (3.0, .3, .05), (x + 2, dy, .45), M('holzhell'))
        quader("Spind", (3.0, .5, 1.9), (x + 2, W / 2 - .5, .95), M('holzdkl'))
    grund([(80, 30, 0, -18), (80, 20, 0, 15)])
    random.seed(4)
    for x in (-30, -22, 22, 30):
        pappel(x, -9)
    return dict(kamera=((-30, -22, 2.0), (-4, 0, 1.5)))

def m_mahnmal():
    # abgesenkter Platz mit Rampe, Betonmauer mit 1933–1945, Bronzeskulptur, dahinter das Wirtschaftsgebäude
    T = -1.6
    rampe("Rampe", -5, 5, -30, -16, 0, T, M('platten'))
    boden("Platz", 24, 15, (0, -8.5), M('platten'), 1.5, z=T)
    for s in (-1, 1):
        prisma("Rampenwand", [(s * 5.0, T - .1), (s * 5.6, T - .1), (s * 5.6, .45), (s * 5.0, .45)], -30, -16, M('beton'), 2.0)
        quader("Platzwand", (.6, 15, 2.1), (s * 12.3, -8.5, T + 1.0), M('beton'), 2.0)
        quader("Platzwand vorn", (6.7, .6, 2.1), (s * 8.65, -16.3, T + 1.0), M('beton'), 2.0)
    quader("Mauer", (26, 1.0, 4.4), (0, -.5, T + 2.2), M('beton'), 2.0)
    text("Jahre", "1933-1945", (0, -1.04, 1.0), .55, M('bronze'))
    # Skulptur: verschlungene, ausgemergelte Körper wie Stacheldraht (vereinfacht)
    random.seed(9)
    for i in range(90):
        x = random.uniform(-8.5, 8.5)
        z = random.uniform(3.2, 7.2)
        a = random.uniform(0, math.pi)
        l = random.uniform(1.2, 3.4)
        p0 = (x - math.cos(a) * l / 2, -.5 + random.uniform(-.15, .15), z - math.sin(a) * l / 2)
        pm = (x + random.uniform(-.4, .4), -.5, z + random.uniform(-.4, .4))
        p1 = (x + math.cos(a) * l / 2, -.5 + random.uniform(-.15, .15), z + math.sin(a) * l / 2)
        rohr("Skulptur", [p0, pm, p1], random.uniform(.09, .2), M('bronze'))
    for i in range(34):
        x = random.uniform(-7.5, 7.5); z = random.uniform(3.6, 6.4)
        kugel("Skulptur Kopf", .28, (x, -.5, z), M('bronze'), (1, .7, 1), 1)
    for x in (-6.5, -2.5, 2.5, 6.5):
        rohr("Skulptur Pfosten", [(x, -.5, 2.8), (x, -.5, 6.2), (x + .3, -.5, 6.9)], .1, M('bronze'))
    for x in (-10, 10, -12.5, 12.5):
        rohr("Betonpfosten", [(x, -.5, 2.8), (x, -.5, 6.0), (x * .93, -1.0, 6.5)], .14, M('beton'))
    # Wirtschaftsgebäude (heute Museum) dahinter
    WB = quader("Wirtschaftsgebaeude", (110, 12, 7), (0, 16, 3.5), M('putz'), 2.0)
    satteldach("Dach Wirtschaftsgebaeude", 111, 14, 3.6, (0, 16, 7), M('ziegeldkl'))
    for x in range(-52, 53, 4):
        fenster(x, 10, 2.1, 1.3, 1.6, -1, (2, 3))
        fenster(x, 10, 5.3, 1.3, 1.3, -1, (2, 2))
    quader("Dachreiter", (2.4, 2.4, 2.0), (0, 16, 11.0), M('holzdkl'))
    walmdach("Dachreiter Dach", 3.0, 3.0, 1.0, 0, (0, 16, 12.0), M('blechgrau'))
    # Kies rundherum, mit Aussparung für Rampe und Platz
    boden("Kies vorne", 120, 40, (0, -50), M('kies'), 3.0)
    for s in (-1, 1):
        boden("Kies Rampe", 54.4, 14, (s * 32.8, -23), M('kies'), 3.0)
        boden("Kies Platz", 47.4, 16, (s * 36.3, -8), M('kies'), 3.0)
    boden("Kies hinten", 120, 10, (0, 5), M('kies'), 3.0)
    boden("Wiese", 300, 300, (0, 0), M('gras'), 4.0, z=-3.2)
    random.seed(5)
    for x in (-40, -48, 40, 48):
        pappel(x, -40)
    return dict(kamera=((-9, -27, 2.4), (0, 0, 3.5)))

def m_juedisch():
    T = -2.2
    rampe("Rampe", -3, 3, -26, -13, 0, T, M('platten'))
    boden("Vorplatz", 6, 5.5, (0, -10.25), M('platten'), 1.5, z=T)
    for s in (-1, 1):
        prisma("Rampenwand", [(s * 3.0, T - .1), (s * 3.6, T - .1), (s * 3.6, .55), (s * 3.0, .55)], -26, -7.5, M('basalt'), 1.2)
        # Geländer: Pfosten und gewellte Stäbe wie Stacheldraht
        for y in range(-26, -7, 2):
            rohr("Gelaender", [(s * 3.3, y, .55), (s * 3.3, y, 1.5)], .03, M('eisen'))
        for z in (1.0, 1.45):
            pts = [(s * 3.3 + .12 * math.sin(i * 1.7), -26 + i * .5, z + .06 * math.cos(i * 2.3)) for i in range(38)]
            rohr("Gelaender", pts, .022, M('eisen'))
    # Gebäude: Front als Spitzbogen-Kuppe, das Dach fällt nach hinten bis zum Boden ab
    n = 14
    front = [(-4.2, T)] + [(-4.2 + 8.4 * (0.5 - 0.5 * math.cos(math.pi * i / n)), 2.6 + 4.6 * math.sin(math.pi * i / n) ** .6) for i in range(n + 1)] + [(4.2, T)]
    front[1] = (-4.2, 2.6); front[-2] = (4.2, 2.6)
    bm = bmesh.new()
    yf, yb = -7.5, 7.0
    vf = [bm.verts.new((x, yf, z)) for x, z in front]
    vb = [bm.verts.new((x * 1.0, yb, T + (z - T) * 0.12)) for x, z in front]
    bm.faces.new(vf); bm.faces.new(list(reversed(vb)))
    for i in range(len(front)):
        j = (i + 1) % len(front)
        bm.faces.new([vf[i], vf[j], vb[j], vb[i]])
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    bau = new_obj("Gedenkbau", bm, M('basalt'), 1.0)
    oeffnung(bau, 0, yf, 3.4, 2.6, 0.6, tiefe=6, z0=T)
    quader("Innenraum Rueckwand", (3.6, .3, 4.0), (0, yf + 3.1, T + 2.0), M('basalt'))
    boden("Innenraum", 3.4, 3.0, (0, yf + 1.5), M('platten'), 1.5, z=T + .01)
    quader("Gesims", (8.8, .5, .5), (0, yf - .1, 2.6), M('granit'))
    # Gittertor mit Davidstern
    yt = yf - .05
    for i in range(11):
        x = -1.6 + i * .32
        quader("Torstab", (.04, .04, 2.6), (x, yt, T + 1.3), M('eisen'))
    for z in (T + .1, T + 1.3, T + 2.6):
        quader("Torriegel", (3.4, .05, .06), (0, yt, z), M('eisen'))
    for k in (0, 1):
        pts = [(0.55 * math.sin(a), yt - .03, T + 1.3 + 0.55 * math.cos(a) * (1 if k else -1)) for a in (0, 2.094, 4.189, 0)]
        rohr("Davidstern", pts, .035, M('eisen'))
    # Menora auf dem First
    zt = 7.1
    rohr("Menora", [(0, yf + .3, zt), (0, yf + .3, zt + 1.1)], .07, M('bronze'))
    for r in (.25, .5, .75):
        pts = [(r * math.cos(math.pi * i / 12), yf + .3, zt + 1.1 + r * (1 - math.sin(math.pi * i / 12)) * .9) for i in range(13)]
        rohr("Menora", pts, .045, M('bronze'))
    # Kies ringsum mit Aussparung für Rampe und Bau
    boden("Kies vorne", 80, 30, (0, -41), M('kies'), 3.0)
    for s in (-1, 1):
        boden("Kies Seite", 36.4, 36, (s * 21.8, -8), M('kies'), 3.0)
    boden("Kies hinten", 80, 20, (0, 20), M('kies'), 3.0)
    boden("Wiese", 300, 300, (0, 0), M('gras'), 4.0, z=-3.2)
    lagermauer(-40, 40, 26, 3.0)
    random.seed(6)
    wald((-70, 70), (30, 60), 30, laubbaum)
    return dict(kamera=((-6, -30, 2.2), (0, -6, 1.5)))

def m_kapelle():
    R, H = 5.0, 14.0
    bogenwand("Kapelle", R, .9, H, -62, 242, (0, 0, 0), M('feldstein'), seg=56, uvf=1.4)
    # Holzdecke als flacher Kegel und Altar im Innern
    zylinder("Holzdecke", R - .85, 1.8, (0, 0, 9.0), M('holzdkl'), verts=40, r2=.6)
    boden("Innen", 8.2, 8.2, (0, 0), M('pflaster'), 1.0, z=.02)
    for i, r in enumerate((2.2, 1.7, 1.2)):
        zylinder("Boden Altarstufe", r, .18 * (i + 1), (0, 1.6, 0), M('granit'), verts=32)
    quader("Altar", (1.6, .9, 1.0), (0, 1.6, .54 + .5), M('granit'))
    quader("Kreuz", (.12, .08, 3.5), (0, 3.7, 5.0), M('holzdkl'))
    quader("Kreuz", (2.2, .08, .12), (0, 3.7, 5.9), M('holzdkl'))
    # Dornenkrone aus Eisen über dem Eingang
    random.seed(7)
    for i in range(26):
        a = math.radians(-62 - 56 * i / 25)
        x, y = (R - .4) * math.cos(a), (R - .4) * math.sin(a)
        p0 = (x, y, H - .1)
        p1 = (x + random.uniform(-1, 1), y + random.uniform(-1, .4), H + random.uniform(.6, 2.2))
        rohr("Dornenkrone", [p0, p1], .05, M('eisen'))
    pts = [((R - .4) * math.cos(math.radians(a)), (R - .4) * math.sin(math.radians(a)), H + .3) for a in range(-62, -119, -4)]
    rohr("Dornenkrone", pts, .12, M('eisen'))
    # Glockenstuhl aus Stahl, Weg, Wiese, Bäume
    gx, gy = -12, -9
    for dx in (-1.3, 1.3):
        for dy in (-1.3, 1.3):
            rohr("Glockenstuhl", [(gx + dx, gy + dy, 0), (gx + dx * .7, gy + dy * .7, 7)], .08, M('stahl'))
    quader("Glockenstuhl Dach", (2.6, 2.6, .15), (gx, gy, 7.1), M('stahl'))
    zylinder("Glocke", .7, 1.0, (gx, gy, 5.2), M('bronze'), verts=20, r2=.35)
    grund()
    boden("Weg", 3.6, 30, (0, -19), M('platten'), 1.5)
    boden("Kies Platz", 60, 16, (0, -40), M('kies'), 3.0)
    random.seed(8)
    wald((-45, 45), (-30, 30), 22, laubbaum, lambda x, y: math.hypot(x, y) > 11 and abs(x) > 4 and math.hypot(x - gx, y - gy) > 4)
    return dict(kamera=((-4, -24, 2.0), (0, 0, 6)))

def m_versoehnung():
    T = -2.6
    # abgesenkter Hof mit Treppe, Betonwände mit schrägen Kanten
    stufen("Treppe", -6, 6, -24, -16, 0, T, 9, M('beton'))
    boden("Hof", 22, 16, (0, -8), M('platten'), 1.5, z=T)
    boden("Eingang", 2.6, 1.2, (0, .5), M('platten'), 1.5, z=T)
    for s in (-1, 1):
        prisma("Hofwand", [(s * 11, T), (s * 11.6, T), (s * 11.6, .6), (s * 11, .6)], -16, 0, M('beton'), 2.0)
        prisma("Treppenwange", [(s * 6, T), (s * 6.5, T), (s * 6.5, .5), (s * 6, .5)], -24, -16, M('beton'), 2.0)
        quader("Hofwand vorn", (5.0, .5, 3.2), (s * 8.75, -16, T + 1.6), M('beton'), 2.0)
    # Kirche: zwei hohe Wandscheiben mit schrägen Oberkanten, dazwischen der dunkle Eingang
    prisma("Kirche links", [(-11.6, T), (-1.2, T), (-1.2, 5.5), (-6, 3.0), (-11.6, 2.2)], 0, 11, M('beton'), 2.0)
    prisma("Kirche rechts", [(1.2, T), (11.6, T), (11.6, 2.6), (6, 4.2), (1.2, 4.8)], 0, 9, M('beton'), 2.0)
    quader("Turmblock", (3.4, 3.4, 8.6), (-3.0, 1.7, T + 4.3), M('beton'), 2.0)
    quader("Eingang", (2.4, .2, 4.0), (0, 1.0, T + 2.0), M('glas'))
    quader("Dach", (24, 12, .4), (0, 5.5, 2.3), M('beton'), 2.0)
    prisma("Flache Wand", [(11.6, -.1), (40, -.1), (40, 1.0), (11.6, 1.6)], 1, 10, M('beton'), 2.0)
    boden("Wiese", 300, 300, (0, 0), M('gras'), 4.0, z=-3.2)
    boden("Kies vorne", 100, 30, (0, -39), M('kies'), 3.0)
    for s in (-1, 1):
        boden("Kies Treppe", 43.5, 8, (s * 28.25, -20), M('kies'), 3.0)
        boden("Kies Hof", 38.4, 16, (s * 30.8, -8), M('kies'), 3.0)
    boden("Kies hinten", 100, 22, (0, 11), M('kies'), 3.0)
    random.seed(10)
    wald((-80, 80), (30, 60), 34, laubbaum)
    return dict(kamera=((-14, -30, 3.5), (0, 0, 0)))

def m_karmel():
    # Eingang durch den ehemaligen Wachturm in der Lagermauer
    S, H = 4.0, 8.0
    turm = quader("Torturm", (S, S, H), (0, -24, H / 2), M('putz'), 2.0)
    oeffnung(turm, 0, -24, 1.8, 2.5, 0, tiefe=S + 1)
    quader("Kanzel", (5.0, 5.0, 2.4), (0, -24, H + 1.2), M('glas'))
    walmdach("Turmdach", 6.4, 6.4, 1.8, 0, (0, -24, H + 2.4), M('blechgrau'))
    em = zylinder("Emblem", .9, .1, (0, 0, -.05), M('tuer'), verts=32)
    em.rotation_euler = (math.radians(90), 0, 0); em.location = (0, -26.06, 4.6)
    lagermauer(-40, -2.2, -24, 3.0); lagermauer(2.2, 40, -24, 3.0)
    # Hof mit Pflaster und Bäumen, Kirche mit steilem Dach, niedrige Flügel
    boden("Hof", 24, 22, (0, -11), M('pflaster'), 1.0, z=.01)
    quader("Kirche unten", (14, 18, 3.2), (0, 9, 1.6), M('putz'), 2.0)
    satteldach("Kirchendach", 20, 18, 9.5, (0, 9.5, .4), M('blechgrau'), achse='y', dicke=.35)
    giebel("Giebelglas", 13.6, 6.2, 0, -.05, .1, 3.2, M('glas'), achse='y')
    quader("Tuer", (2.6, .1, 2.6), (0, -.06, 1.3), M('holzdkl'))
    rohr("Kreuz", [(0, -.6, 9.5), (0, -.6, 11.2)], .09, M('gold'))
    rohr("Kreuz", [(-.55, -.6, 10.7), (.55, -.6, 10.7)], .09, M('gold'))
    zylinder("Brunnen", .6, .9, (0, -4, 0), M('granit'), verts=20)
    for s in (-1, 1):
        quader("Fluegel", (5, 24, 3.0), (s * 14.5, -10, 1.5), M('putz'), 2.0)
        prisma("Fluegeldach", [(s * 11.6, 3.0), (s * 17.4, 3.0), (s * 17.4, 3.4), (s * 11.6, 3.9)], -22.4, 2.4, M('blechgrau'), 1.2)
        for y in range(-20, 1, 4):
            fenster(s * 12, y, 1.8, 1.6, 1.0, -s, (3, 1), achse='x', bank=False)
    for x, y in ((-6, -16), (6, -16), (-6, -8), (6, -8)):
        laubbaum(x, y, .8)
    grund([(90, 30, 0, -42)])
    random.seed(11)
    wald((-70, 70), (22, 60), 34, laubbaum)
    return dict(kamera=((-3, -21, 1.8), (0, 4, 4)))

def m_orthodox():
    R, H, P = 3.0, 4.0, 1.0      # Radius, Wandhöhe, Sockelhöhe
    zylinder("Sockel", R + .7, P, (0, 0, 0), M('beton'), verts=8)
    zylinder("Boden Podest", R + .7, P + .01, (0, 0, 0), M('beton'), verts=8)
    k = zylinder("Blockhaus", R, H, (0, 0, P), M('rundholz'), verts=8, uvf=1.0)
    stufen("Treppe", -1.4, 1.4, -6.4, -R - .5, 0, P, 6, M('beton'))
    for s in (-1, 1):
        rohr("Handlauf", [(s * 1.5, -6.4, .9), (s * 1.5, -R - .4, P + .9)], .035, M('stahl'))
    # Eingang mit Kokoschnik-Bogen und Ikone
    quader("Tuer", (1.2, .1, 2.1), (0, -R * math.cos(math.pi / 8) - .03, P + 1.05), M('holzdkl'))
    prisma("Kokoschnik", [(-1.4, P + 2.2), (1.4, P + 2.2), (1.0, P + 3.0), (0, P + 4.0), (-1.0, P + 3.0)], -R - .35, -R + .2, M('holzhell'), 1.0)
    quader("Ikone", (1.1, .05, 1.0), (0, -R - .38, P + 2.75), M('ikone'))
    for s in (-1, 1):
        fenster(s * R * .93, 0, P + 2.0, .6, .7, s, (2, 2), achse='x', bank=False)
    # Zeltdach, Tambour, Zwiebel, Kreuz
    zylinder("Zeltdach", R + .8, 5.2, (0, 0, P + H), M('schindel'), verts=8, r2=.45)
    zylinder("Tambour", .45, .9, (0, 0, P + H + 5.1), M('schindel'), verts=12)
    kugel("Zwiebel", .6, (0, 0, P + H + 6.4), M('schindel'), (1, 1, 1.15))
    zylinder("Zwiebelspitze", .3, .6, (0, 0, P + H + 6.9), M('schindel'), verts=12, r2=.02)
    zt = P + H + 7.4
    rohr("Kreuz", [(0, 0, zt), (0, 0, zt + 1.4)], .04, M('gold'))
    for z, w in ((zt + 1.2, .25), (zt + .95, .4)):
        rohr("Kreuz", [(-w, 0, z), (w, 0, z)], .035, M('gold'))
    rohr("Kreuz", [(-.22, 0, zt + .35), (.22, 0, zt + .55)], .035, M('gold'))
    grund()
    boden("Weg", 3, 34, (0, -23), M('kies'), 3.0)
    boden("Weg Rund", 12, 10, (0, -9), M('kies'), 3.0)
    random.seed(12)
    wald((-30, 30), (-40, 30), 34, birke, lambda x, y: math.hypot(x, y) > 6.5 and abs(x) > 2.5)
    wald((-60, 60), (10, 60), 20, laubbaum)
    return dict(kamera=((-4, -16, 1.8), (0, 0, 5)))

MODELLE = {
    'jourhaus': m_jourhaus, 'wachturm': m_wachturm, 'krematorium': m_krematorium, 'baracke': m_baracke,
    'mahnmal': m_mahnmal, 'juedisch': m_juedisch, 'kapelle': m_kapelle, 'versoehnung': m_versoehnung,
    'karmel': m_karmel, 'orthodox': m_orthodox,
}

# ======================================================================
# Szene leeren, bauen, zusammenfassen, exportieren, Vorschau rendern
# ======================================================================
def leeren():
    for o in list(bpy.data.objects):
        bpy.data.objects.remove(o, do_unlink=True)
    for coll in (bpy.data.meshes, bpy.data.curves, bpy.data.cameras, bpy.data.lights):
        for b in list(coll):
            if b.users == 0:
                coll.remove(b)

def zusammenfassen():
    """Gleiche Materialien zu einem Objekt verbinden (Boden getrennt), damit es im Browser schnell läuft."""
    gruppen = {}
    for o in list(bpy.context.scene.objects):
        if o.type != 'MESH' or not o.data.materials:
            continue
        ist_boden = o.name.startswith('Boden')
        gruppen.setdefault((o.data.materials[0].name, ist_boden), []).append(o)
    for (mname, ist_boden), objs in gruppen.items():
        bpy.ops.object.select_all(action='DESELECT')
        for o in objs:
            o.select_set(True)
        bpy.context.view_layer.objects.active = objs[0]
        if len(objs) > 1:
            bpy.ops.object.join()
        bpy.context.object.name = ('Boden ' if ist_boden else '') + mname

def licht_kamera(kpos, kziel):
    sc = bpy.context.scene
    bpy.ops.object.light_add(type='SUN', location=(10, -20, 30))
    sun = bpy.context.object; sun.data.energy = 4.5
    sun.rotation_euler = (math.radians(48), 0, math.radians(-35))
    if not sc.world:
        sc.world = bpy.data.worlds.new("Himmel")
    sc.world.use_nodes = True
    bg = next(n for n in sc.world.node_tree.nodes if n.type == 'BACKGROUND')
    bg.inputs['Color'].default_value = (.32, .52, .9, 1); bg.inputs['Strength'].default_value = 1.1
    bpy.ops.object.camera_add(location=kpos)
    cam = bpy.context.object; cam.data.lens = 20
    d = Vector(kziel) - Vector(kpos)
    cam.rotation_euler = d.to_track_quat('-Z', 'Y').to_euler()
    sc.camera = cam
    engines = [i.identifier for i in bpy.types.RenderSettings.bl_rna.properties['engine'].enum_items]
    for e in ('BLENDER_EEVEE_NEXT', 'BLENDER_EEVEE', 'CYCLES'):
        if e in engines:
            sc.render.engine = e
            break
    sc.view_settings.view_transform = 'Standard'
    sc.render.resolution_x, sc.render.resolution_y = 960, 540
    sc.render.image_settings.file_format = 'JPEG'
    sc.render.image_settings.quality = 82

def bauen(mid):
    leeren()
    random.seed(0)
    info = MODELLE[mid]()
    zusammenfassen()
    bpy.ops.object.select_all(action='DESELECT')
    for o in bpy.context.scene.objects:
        o.select_set(o.type == 'MESH')
    bpy.ops.export_scene.gltf(filepath=os.path.join(OUT, mid + '.glb'), export_format='GLB', use_selection=True, export_apply=True)
    licht_kamera(*info['kamera'])
    bpy.context.scene.render.filepath = os.path.join(OUT, mid + '.jpg')
    bpy.ops.render.render(write_still=True)
    print('FERTIG', mid, len(bpy.context.scene.objects), 'Objekte')

bpy.ops.wm.read_factory_settings(use_empty=True)
wahl = sys.argv[sys.argv.index('--') + 1:] if '--' in sys.argv else list(MODELLE)
for mid in wahl:
    bauen(mid)
