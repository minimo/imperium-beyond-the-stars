# 戦闘機の操縦席を Blender で作る。段階ごとに実行し、途中の状態は cockpit.blend に残る。
#   Blender -b --factory-startup -P art/cockpit/cockpit.py -- model    造形・UV・組み立て → cockpit.blend
#   Blender -b art/cockpit/cockpit.blend -P art/cockpit/cockpit.py -- surface  高ポリゴンから低ポリゴンへ Base Color / Normal / ORM / マスクを焼く
#   Blender -b art/cockpit/cockpit.blend -P art/cockpit/cockpit.py -- light    光の系統ごとの明るさを焼く
#   Blender -b art/cockpit/cockpit.blend -P art/cockpit/cockpit.py -- env      光の帯と画面が金属に映るときの、全周の絵を焼く
#   Blender -b art/cockpit/cockpit.blend -P art/cockpit/cockpit.py -- labels   パネルの文字の画像を描く
#   Blender -b art/cockpit/cockpit.blend -P art/cockpit/cockpit.py -- export   形を cockpit.glb に書き出す
#   Blender -b art/cockpit/cockpit.blend -P art/cockpit/cockpit.py -- look 名前 試行数 横 縦 画角   光の配置を確かめる下見
# 画像と glb は src/assets/cockpit/ に出て、npm run build で battle/index.html に埋め込まれる。形を変えたら surface・light・env・labels・export をすべてやり直す。
#
# 決まり: 1 単位 = 1 m。原点 = 操縦士の目。この中の座標は実行時と同じ (x=左 y=上 z=前) で書き、メッシュにするとき Blender の座標 (前 = -Y、上 = +Z) へ回す。
#         glTF の +Z 前・+Y 上に書き出すと、元の座標に戻る。
# 名前: 部品 CKP_<部品>_LO / _HI、組み立てた物 CKP_Body_LOD0 / LOD1・CKP_Controls_LOD0 / LOD1、骨組み CKP_Rig、材質 M_<名>、画像 T_CKP_<種類>
import bpy, bmesh, json, math, os, sys, tempfile, time
import numpy as np
from mathutils import Matrix, Vector
HERE = os.path.dirname(os.path.abspath(__file__)); OUT = os.path.normpath(os.path.join(HERE, '../../src/assets/cockpit')); BLEND = os.path.join(HERE, 'cockpit.blend'); TMP = os.environ.get('CKP_TMP', os.path.join(tempfile.gettempdir(), 'ckp-bake'))
G = Matrix(((1, 0, 0, 0), (0, 0, -1, 0), (0, 1, 0, 0), (0, 0, 0, 1))); GI = G.inverted()
RX, RY, Y0, FORE, AFT = 0.47, 0.53, -0.17, 0.5, -0.45           # 天蓋の枠 (cockpit.js と同じ値)
SW, SH, TILT, PY, PZ = 0.21, 0.148, 0.454, -0.32, 0.68            # 画面の幅と高さ、計器盤の傾きと中心 (cockpit.js と同じ値)
MFD_X = (0.262, 0.0, -0.262); V = Vector
T = Matrix.Translation; MIR = Matrix.Diagonal((-1, 1, 1, 1))
PANEL = T((0, PY, PZ)) @ Matrix.Rotation(TILT, 4, 'X')            # 計器盤の面。x=左 y=面の上 z=奥

# ---- 材質 -------------------------------------------------------------------
# 手続き的な模様を組み、surface の段階で画像に焼く。mask: 赤=光る文字 緑=光の帯 青=国の色を塗る所
SPEC = {  #        色                      粗さ  金属  凹凸        強さ   摩耗  mask
 'Paint':   ((0.090, 0.098, 0.102), 0.50, 0.0, 'cast', 0.10, 1.0, (0, 0, 0)), 'Frame':  ((0.125, 0.132, 0.138), 0.46, 0.0, 'cast', 0.08, 1.2, (0, 0, 0)),
 'Black':   ((0.020, 0.021, 0.023), 0.55, 0.0, 'crinkle', 0.22, 0.8, (0, 0, 0)), 'Anod':   ((0.060, 0.062, 0.068), 0.36, 0.75, 'milled', 0.10, 0.9, (0, 0, 0)),
 'Alu':     ((0.56, 0.57, 0.59), 0.33, 1.0, 'milled', 0.16, 0.0, (0, 0, 0)), 'Metal':  ((0.42, 0.42, 0.43), 0.28, 1.0, 'brushed', 0.08, 0.0, (0, 0, 0)),
 'Brass':   ((0.62, 0.42, 0.20), 0.30, 1.0, 'brushed', 0.08, 0.0, (0, 0, 0)), 'Copper': ((0.60, 0.30, 0.17), 0.34, 1.0, 'brushed', 0.08, 0.0, (0, 0, 0)), 'Braid':  ((0.40, 0.39, 0.38), 0.42, 1.0, 'braid', 0.80, 0.0, (0, 0, 0)),
 'Mirror':  ((0.86, 0.87, 0.88), 0.03, 1.0, None, 0, 0, (0, 0, 0)), 'Tread':  ((0.30, 0.30, 0.31), 0.42, 0.9, 'tread', 0.9, 0.0, (0, 0, 0)),
 'Leather': ((0.105, 0.056, 0.030), 0.50, 0.0, 'leather', 0.35, 0.0, (0, 0, 0)), 'Suede':  ((0.026, 0.022, 0.019), 0.70, 0.0, 'leather', 0.35, 0.0, (0, 0, 0)), 'Fabric': ((0.065, 0.066, 0.055), 0.92, 0.0, 'fabric', 0.40, 0.0, (0, 0, 0)),
 'Rubber':  ((0.014, 0.014, 0.015), 0.70, 0.0, 'cast', 0.10, 0.0, (0, 0, 0)), 'Wire':   ((0.36, 0.085, 0.012), 0.45, 0.0, None, 0, 0, (0, 0, 0)), 'Key':    ((0.034, 0.035, 0.038), 0.46, 0.0, 'cast', 0.06, 0.6, (0, 0, 0)),
 'Hazard':  ((0.62, 0.40, 0.02), 0.45, 0.0, 'cast', 0.05, 0.9, (0, 0, 0)), 'Red':    ((0.36, 0.018, 0.010), 0.40, 0.0, 'cast', 0.05, 0.6, (0, 0, 0)), 'White':  ((0.55, 0.54, 0.50), 0.5, 0.0, None, 0, 0.3, (0, 0, 0)),
 'Legend':  ((0.55, 0.52, 0.45), 0.6, 0.0, None, 0, 0, (1, 0, 0)), 'Strip':  ((0.70, 0.72, 0.75), 0.5, 0.0, None, 0, 0, (0, 1, 0)), 'Trim':   ((0.40, 0.40, 0.40), 0.45, 0.0, 'cast', 0.04, 0.8, (0, 0, 1)),
 'Thread':  ((0.21, 0.13, 0.065), 0.8, 0.0, None, 0, 0, (0, 0, 0)), 'Lens':   ((0.008, 0.014, 0.020), 0.06, 0.0, None, 0, 0, (0, 0, 0)),
}
def materials():
    R = {}
    for name, (col, ro, me, bump, bs, wear, mask) in SPEC.items():
        m = bpy.data.materials.new('M_' + name); m.use_nodes = True; t = m.node_tree; N = t.nodes; L = t.links; N.clear()
        new = lambda k, **p: (lambda n: [setattr(n, a, b) for a, b in p.items()] and n or n)(N.new('ShaderNode' + k)); val = lambda v: (lambda n: (setattr(n.outputs[0], 'default_value', v), n.outputs[0])[1])(N.new('ShaderNodeValue'))
        def math_(op, a, b=0.0, clamp=False):
            n = new('Math', operation=op, use_clamp=clamp); [L.new(x, n.inputs[i]) if hasattr(x, 'links') else setattr(n.inputs[i], 'default_value', x) for i, x in enumerate((a, b))]; return n.outputs[0]
        def mix(f, a, b):
            n = new('Mix', data_type='RGBA'); L.new(f, n.inputs[0]) if hasattr(f, 'links') else setattr(n.inputs[0], 'default_value', f)
            for i, x in ((6, a), (7, b)): L.new(x, n.inputs[i]) if hasattr(x, 'links') else setattr(n.inputs[i], 'default_value', (*x, 1))
            return n.outputs[2]
        co = new('TexCoord').outputs['Object']; geo = new('NewGeometry')
        def noise(scale, detail=4, stretch=None):
            c = co
            if stretch: mp = new('Mapping'); mp.inputs['Scale'].default_value = stretch; L.new(co, mp.inputs[0]); c = mp.outputs[0]
            n = new('TexNoise'); n.inputs['Scale'].default_value = scale; n.inputs['Detail'].default_value = detail; L.new(c, n.inputs['Vector']); return n.outputs[0]
        n1 = noise(7, 6); n2 = noise(70, 5); k = lambda f: tuple(c * f for c in col); bc = mix(n1, k(0.72), k(1.28)); r = math_('ADD', ro - 0.14, math_('MULTIPLY', math_('ADD', n1, n2), 0.14)); metal = val(me)
        if wear: # 角の塗装が剥げて地金が出る。角の丸みと面の向きの差から求める
            bv = new('Bevel', samples=6); bv.inputs['Radius'].default_value = 0.0035; d = new('VectorMath', operation='DOT_PRODUCT'); L.new(bv.outputs[0], d.inputs[0]); L.new(geo.outputs['Normal'], d.inputs[1])
            e = math_('MULTIPLY', math_('SUBTRACT', 1.0, d.outputs['Value']), 9 * wear, True); e = math_('MULTIPLY', e, math_('MULTIPLY', math_('SUBTRACT', math_('ADD', math_('MULTIPLY', n2, 0.7), math_('MULTIPLY', n1, 0.6)), 0.56), 7, True), True)
            bc = mix(e, bc, (0.36, 0.365, 0.375)); metal = math_('MAXIMUM', metal, math_('MULTIPLY', e, 0.9)); r = math_('SUBTRACT', r, math_('MULTIPLY', e, 0.12))
        if name == 'Hazard': # 黄と黒の縞
            q = new('SeparateXYZ'); L.new(co, q.inputs[0]); fr = math_('FRACT', math_('MULTIPLY', math_('ADD', math_('ADD', q.outputs[0], q.outputs[1]), q.outputs[2]), 48.0)); bc = mix(math_('GREATER_THAN', fr, 0.5), bc, (0.014, 0.014, 0.014))
        if name not in ('Legend', 'Strip', 'Lens', 'Thread', 'Mirror'): # 引っかき傷。向きの違う細い線を重ねる
            sc = None
            for st in ((3, 60, 60), (60, 4, 60), (45, 45, 5)):
                mp = new('Mapping'); mp.inputs['Scale'].default_value = st; mp.inputs['Rotation'].default_value = (st[0] * 0.013, st[1] * 0.007, st[2] * 0.011); L.new(co, mp.inputs[0]); vo = new('TexVoronoi', feature='DISTANCE_TO_EDGE'); L.new(mp.outputs[0], vo.inputs['Vector']); vo.inputs['Scale'].default_value = 1.3; ln = math_('MULTIPLY', math_('SUBTRACT', 0.018, vo.outputs['Distance']), 60, True); sc = math_('MAXIMUM', sc, ln) if sc else ln
            sc = math_('MULTIPLY', sc, math_('MULTIPLY', math_('SUBTRACT', noise(16, 3), 0.55), 6, True), True); bc = mix(math_('MULTIPLY', sc, 0.10 if me > 0.5 else 0.30), bc, (0.30, 0.30, 0.30)); r = math_('ADD', r, math_('MULTIPLY', sc, 0.16 if me > 0.5 else -0.10))
            # 隅と継ぎ目に溜まった汚れ
            oc = new('AmbientOcclusion', samples=6); oc.inputs['Distance'].default_value = 0.011; di = math_('MULTIPLY', math_('SUBTRACT', 0.86, oc.outputs[1]), 1.7, True); di = math_('MULTIPLY', di, math_('ADD', 0.45, n2), True); bc = mix(math_('MULTIPLY', di, 0.18 if name in ('Leather', 'Suede', 'Fabric') else 0.72), bc, (0.020, 0.016, 0.012)); r = math_('ADD', r, math_('MULTIPLY', di, 0.22)); metal = math_('MULTIPLY', metal, math_('SUBTRACT', 1.0, math_('MULTIPLY', di, 0.6)))
            # 指の触れた跡と油の曇り
            r = math_('ADD', r, math_('MULTIPLY', math_('SUBTRACT', noise(34, 5), 0.5), 0.26)); r = math_('MAXIMUM', r, 0.12)
        if name not in ('Legend', 'Strip', 'Lens', 'Thread', 'Mirror'): # 上を向く面と隅の埃
            s = new('SeparateXYZ'); L.new(geo.outputs['Normal'], s.inputs[0]); du = math_('MULTIPLY', math_('MULTIPLY', math_('SUBTRACT', s.outputs[2], 0.55), 1.6, True), math_('MULTIPLY', math_('SUBTRACT', n1, 0.42), 1.5, True), True); bc = mix(math_('MULTIPLY', du, 0.22), bc, (0.17, 0.155, 0.135)); r = math_('ADD', r, math_('MULTIPLY', du, 0.12))
        nrm = None
        if bump:
            if bump == 'leather': vo = new('TexVoronoi', feature='SMOOTH_F1'); vo.inputs['Scale'].default_value = 190; vo.inputs['Smoothness'].default_value = 0.35; L.new(co, vo.inputs['Vector']); h = math_('ADD', vo.outputs['Distance'], math_('MULTIPLY', noise(420, 2), 0.3)); dist = 0.0014
            elif bump == 'fabric':
                s = new('SeparateXYZ'); L.new(co, s.inputs[0]); w = lambda a, b: math_('SINE', math_('MULTIPLY', math_('ADD', a, b), 1000)); h = math_('MULTIPLY', w(s.outputs[0], s.outputs[1]), w(s.outputs[2], math_('MULTIPLY', s.outputs[0], -1.0))); dist = 0.0007
            elif bump == 'braid':
                s = new('SeparateXYZ'); L.new(co, s.inputs[0]); w = lambda a, b: math_('SINE', math_('MULTIPLY', math_('ADD', a, b), 620)); h = math_('MULTIPLY', w(math_('ADD', s.outputs[0], s.outputs[1]), s.outputs[2]), w(math_('ADD', s.outputs[0], s.outputs[2]), math_('MULTIPLY', s.outputs[1], -1.0))); dist = 0.0016
            elif bump == 'tread':
                s = new('SeparateXYZ'); L.new(co, s.inputs[0]); w = lambda a, b: math_('SINE', math_('MULTIPLY', math_('ADD', a, b), 150)); h = math_('POWER', math_('ABSOLUTE', math_('MULTIPLY', w(s.outputs[0], s.outputs[1]), w(s.outputs[0], math_('MULTIPLY', s.outputs[1], -1.0)))), 2.5); dist = 0.0022
            elif bump == 'milled': wv = new('TexWave', wave_type='BANDS', bands_direction='DIAGONAL'); wv.inputs['Scale'].default_value = 210; wv.inputs['Distortion'].default_value = 1.2; L.new(co, wv.inputs['Vector']); h = math_('ADD', math_('MULTIPLY', wv.outputs['Fac'], 0.6), noise(260, 3)); dist = 0.0003
            elif bump == 'crinkle': h = noise(1500, 2); dist = 0.0007
            elif bump == 'brushed': h = noise(90, 3, (30, 1.2, 1.2)); dist = 0.0003
            else: h = noise(420, 3); dist = 0.0005
            bn = new('Bump'); bn.inputs['Strength'].default_value = bs; bn.inputs['Distance'].default_value = dist; L.new(h, bn.inputs['Height']); nrm = bn.outputs[0]
        b = new('BsdfPrincipled', name='BSDF'); L.new(bc, b.inputs['Base Color']); L.new(r, b.inputs['Roughness']); L.new(metal, b.inputs['Metallic']); nrm and L.new(nrm, b.inputs['Normal'])
        o = new('OutputMaterial', name='OUT'); L.new(b.outputs[0], o.inputs[0]); em = new('Emission', name='EMI'); cb = new('CombineColor', name='ORM'); L.new(math_('MULTIPLY', r, 1.0, True), cb.inputs[1]); L.new(metal, cb.inputs[2]); mk = new('RGB', name='MASK'); mk.outputs[0].default_value = (*mask, 1); rb = new('NodeReroute' if False else 'Mix', name='BC', data_type='RGBA'); rb.inputs[0].default_value = 0; L.new(bc, rb.inputs[6]); ao = new('AmbientOcclusion', name='AO', samples=8); ao.inputs['Distance'].default_value = 0.06; tex = new('TexImage', name='BAKE'); m.diffuse_color = (*[min(1, c * 4) for c in col], 1); R[name] = m
    return R
def route(kind): # 焼く内容を出力につなぐ。None で通常の材質へ戻す
    for m in bpy.data.materials:
        if m.name.startswith('M_') and m.node_tree and 'EMI' in m.node_tree.nodes:
            N = m.node_tree.nodes; L = m.node_tree.links
            if kind: L.new({'BC': N['BC'].outputs[2], 'ORM': N['ORM'].outputs[0], 'MASK': N['MASK'].outputs[0], 'AO': N['AO'].outputs[1]}[kind], N['EMI'].inputs[0]); L.new(N['EMI'].outputs[0], N['OUT'].inputs[0])
            else: L.new(N['BSDF'].outputs[0], N['OUT'].inputs[0])

# ---- 形を作る道具 -------------------------------------------------------------
HI = False # 高ポリゴンを作っているか
class B:
    def __init__(s): s.bm = bmesh.new(); s.mats = []; s.labels = []; s.X = Matrix(); s.w = s.bm.verts.layers.float.new('stick'); s.w2 = s.bm.verts.layers.float.new('throttle')
    def mi(s, m):
        if m not in s.mats: s.mats.append(m)
        return s.mats.index(m)
    def add(s, vs, fs, m, b=0, seg=3, wt=None, out=None):
        vv = [s.bm.verts.new(s.X @ V(p)) for p in vs]; k = s.mi(m); ff = []
        for f in fs:
            try: q = s.bm.faces.new([vv[i] for i in f]); q.material_index = k; q.smooth = True; ff.append(q)
            except ValueError: pass
        if wt: # (層, 値) か、点ごとの値
            ly, val = wt; ly = s.w if ly == 'stick' else s.w2
            for v, p in zip(vv, vs): v[ly] = val(p) if callable(val) else val
        bmesh.ops.recalc_face_normals(s.bm, faces=ff) if ff else None
        if out: # 開いた面は表がどちらか決まらないので、向きを指定する
            [f.normal_update() for f in ff]; d = s.X.to_3x3() @ V(out)
            if sum(f.normal.dot(d) * f.calc_area() for f in ff) < 0: bmesh.ops.reverse_faces(s.bm, faces=ff)
        if b and (HI or b >= 0.0024):
            ed = [e for e in {e for f in ff for e in f.edges} if len(e.link_faces) == 2 and e.calc_face_angle(0) > 0.5]; bmesh.ops.bevel(s.bm, geom=ed, offset=b, offset_type='OFFSET', segments=seg if HI else 1, profile=0.5, affect='EDGES', clamp_overlap=True, material=-1)
        return s
    def hexa(s, T_, B_, m, b=0, **k): return s.add([*T_, *B_], [(0, 1, 2, 3), (7, 6, 5, 4), *[(i, i + 4, (i + 1) % 4 + 4, (i + 1) % 4) for i in range(4)]], m, b, **k)
    def box(s, c, d, m, b=0, tx=1, tz=1, **k):
        x, y, z = c; a, h, e = d[0] / 2, d[1] / 2, d[2] / 2; q = lambda i, j, yy, u=1, w=1: (x + i * a * u, yy, z + j * e * w)
        return s.hexa([q(-1, -1, y + h, tx, tz), q(1, -1, y + h, tx, tz), q(1, 1, y + h, tx, tz), q(-1, 1, y + h, tx, tz)], [q(-1, -1, y - h), q(1, -1, y - h), q(1, 1, y - h), q(-1, 1, y - h)], m, b, **k)
    def loft(s, rings, m, cap=True, closed=True, b=0, **k): # rings: 断面の点列の並び
        n = len(rings[0]); vs = [p for r in rings for p in r]; fs = [(i * n + j, i * n + (j + 1) % n, (i + 1) * n + (j + 1) % n, (i + 1) * n + j) for i in range(len(rings) - 1) for j in range(n if closed else n - 1)]
        if cap: fs += [tuple(range(n))[::-1], tuple((len(rings) - 1) * n + j for j in range(n))]
        return s.add(vs, fs, m, b, **k)
    def cyl(s, a, c, r0, r1, m, seg=16, b=0, rings=1, **k): # a から c への円柱
        a, c = V(a), V(c); d = (c - a).normalized(); u = d.orthogonal().normalized(); w = d.cross(u); return s.loft([[tuple(a.lerp(c, i / rings) + (u * math.cos(t) + w * math.sin(t)) * (r0 + (r1 - r0) * i / rings)) for t in [j / seg * math.tau for j in range(seg)]] for i in range(rings + 1)], m, b=b, **k)
    def tube(s, path, r, m, seg=8, **k):
        P = [V(p) for p in path]; R = []; u = None
        for i, p in enumerate(P):
            d = (P[min(i + 1, len(P) - 1)] - P[max(i - 1, 0)]).normalized(); u = (u - d * u.dot(d)).normalized() if u else d.orthogonal().normalized(); w = d.cross(u); q = r(i / (len(P) - 1)) if callable(r) else r; R.append([tuple(p + (u * math.cos(t) + w * math.sin(t)) * q) for t in [j / seg * math.tau for j in range(seg)]])
        return s.loft(R, m, **k)
    def hose(s, path, r, m, seg=8, pitch=0.009): # 蛇腹の管。山と谷は高ポリゴンだけに作り、焼き付ける
        if not HI: return s.tube(path, r, m, seg)
        P = [V(p) for p in path]; L_ = [0]; [L_.append(L_[-1] + (P[i + 1] - P[i]).length) for i in range(len(P) - 1)]; n = int(L_[-1] / pitch * 6); Q = []; i = 0
        for k in range(n + 1):
            d = L_[-1] * k / n
            while i < len(P) - 2 and L_[i + 1] < d: i += 1
            Q.append(P[i].lerp(P[i + 1], (d - L_[i]) / max(1e-9, L_[i + 1] - L_[i])))
        return s.tube(Q, lambda u: r * (1.02 - 0.13 * abs(math.sin(u * L_[-1] / pitch * math.pi)) ** 3), m, 16)
    def rev(s, c, prof, m, seg=20, **k): # y 軸回りの回転体。prof: (半径, 高さ)
        x, y, z = c; return s.loft([[(x + r * math.cos(t), y + h, z + r * math.sin(t)) for t in [j / seg * math.tau for j in range(seg)]] for r, h in prof], m, **k)
    def sheet(s, f, nu, nv, m, back=0.0, **k): # 点を返す関数から面を張る。back: 裏へ付ける厚み
        n = nu + 1; vs = [f(i / nu, j / nv) for j in range(nv + 1) for i in range(n)]; fs = [(j * n + i, j * n + i + 1, (j + 1) * n + i + 1, (j + 1) * n + i) for j in range(nv) for i in range(nu)]; return s.add(vs, fs, m, **k)
    def at(s, M): s.X = M; return s
    def text(s, t, M, size): # M: 文字の置き場所 (x=右 y=上 z=手前)。細かい文字は T_CKP_LABEL の一区画を貼った小さな板にする
        if not HI: s.labels.append((t, s.X @ M, size))
        return s
    def bolt(s, p, n, r=0.0042): # 皿ねじ。高ポリゴンだけ
        if not HI: return s
        p, n = V(p), V(n).normalized(); s.cyl(p - n * 0.001, p + n * 0.0011, r, r * 0.86, 'Metal', 14, 0.0003); u = n.orthogonal().normalized(); w = n.cross(u)
        for a, c in ((u, w), (w, u)): q = p + n * 0.00125; s.add([tuple(q + a * i * r * 0.55 + c * j * r * 0.11) for i, j in ((-1, -1), (1, -1), (1, 1), (-1, 1))], [(0, 1, 2, 3)], 'Rubber')
        return s
    def stitch(s, path, n, m='Thread', l=0.0055, gap=0.0035, r=0.0008): # 縫い目。高ポリゴンだけ
        if not HI: return s
        P = [V(p) for p in path]; L_ = [0]; [L_.append(L_[-1] + (P[i + 1] - P[i]).length) for i in range(len(P) - 1)]
        def on(d): i = next((i for i in range(len(P) - 1) if L_[i + 1] >= d), len(P) - 2); return P[i].lerp(P[i + 1], (d - L_[i]) / max(1e-9, L_[i + 1] - L_[i]))
        d = gap; n = V(n)
        while d + l < L_[-1]: a, c = on(d), on(d + l); s.tube([a - n * r * 0.6, a.lerp(c, 0.2) + n * r * 0.6, a.lerp(c, 0.8) + n * r * 0.6, c - n * r * 0.6], r, m, 5); d += l + gap
        return s
    def mesh(s, name):
        me = bpy.data.meshes.new(name); s.bm.normal_update()
        if not HI:
            for e in s.bm.edges: e.smooth = len(e.link_faces) == 2 and e.calc_face_angle(0) < 0.87
        s.bm.transform(G); s.bm.to_mesh(me); s.bm.free(); [me.materials.append(bpy.data.materials['M_' + m]) for m in s.mats]; return me

# ---- 文字 -------------------------------------------------------------------
LW, LH, LC, LE = 1024, 512, 4, 22 # 画像の幅と高さ、列の数、1 文字の大きさ (画素)
WORDS = [] # 使う文字列。並びが区画の番号
def cell(t):
    if t not in WORDS: WORDS.append(t)
    i = WORDS.index(t); w, h = 1 / LC, 32 / LH; return (i % LC) * w, 1 - (i // LC + 1) * h, w, h
def label_mesh(items):
    vs, uv = [], []
    for t, M, size in items:
        x, y, w, h = cell(t); a, b = LW / LC / LE * size / 2, 32 / LE * size / 2
        for i, j in ((-1, -1), (1, -1), (1, 1), (-1, 1)): vs.append(G @ (M @ V((i * a, j * b, 0.0003)))); uv.append((x + w * (i + 1) / 2, y + h * (j + 1) / 2))
    me = bpy.data.meshes.new('CKP_Labels'); me.from_pydata(vs, [], [(i, i + 1, i + 2, i + 3) for i in range(0, len(vs), 4)]); l = me.uv_layers.new(name='UV0'); [setattr(d, 'uv', uv[i]) for i, d in enumerate(l.data)]; return me

# ---- 部品 -------------------------------------------------------------------
def ell(t, o=0.0, z=0.0, k=1.0): # 天蓋の楕円の上の点。o: 外側へのずれ
    n = V((math.cos(t) / RX, math.sin(t) / RY, 0)).normalized(); return (RX * k * math.cos(t) + n.x * o, Y0 + RY * k * math.sin(t) + n.y * o, z)
def bow(b, z, prof, m, n): b.loft([[ell(i / n * math.pi / 2, o, z + d) for o, d in prof] for i in range(n + 1)], m, cap=False, b=0.0012, seg=2)
def bow_fore(b):
    n = 40 if HI else 15; bow(b, FORE, [(0, -0.013), (0, 0.013), (0.009, 0.025), (0.03, 0.025), (0.037, 0.017), (0.037, -0.017), (0.03, -0.025), (0.009, -0.025)], 'Frame', n); bow(b, FORE, [(-0.0045, 0.011), (-0.0045, 0.02), (0.006, 0.029), (0.012, 0.022)], 'Rubber', n)
    for i in range(7): t = 0.16 + i * 0.215; b.bolt(ell(t, 0.0195, FORE - 0.025), (0, 0, -1))
    b.tube([ell(0.78 + 0.34 * u, 0.012 - 0.052 * min(1, 5 * u, 5 * (1 - u)), FORE - 0.026 - 0.004 * math.sin(u * math.pi)) for u in [i / 12 for i in range(13)]], lambda u: 0.0075 if 0.2 < u < 0.8 else 0.0058, 'Rubber', 12 if HI else 8) # つかまる取っ手
    for t in (0.78, 1.12): b.box(ell(t, 0.014, FORE - 0.028), (0.02, 0.02, 0.008), 'Metal', 0.002)
    n = 26 if HI else 12; b.tube([ell(0.05 + 1.5 * i / n, 0.030, FORE - 0.030) for i in range(n + 1)], 0.0048, 'Rubber', 10 if HI else 6); b.tube([ell(0.05 + 0.66 * i / n, 0.0205, FORE - 0.029) for i in range(n + 1)], 0.0032, 'Copper', 8 if HI else 5) # 枠に沿う電線と細管
    for t in (0.1, 0.3, 0.5, 0.7, 1.24, 1.44): c, e = V(ell(t, 0.038, FORE - 0.031)), V(ell(t, 0.015, FORE - 0.031)); w = V((-math.sin(t), math.cos(t), 0)) * 0.006; d = V((0, 0, -0.005)); u = V((0, 0, 0.006)); b.hexa([tuple(p) for p in (c - w + d, c + w + d, e + w + d, e - w + d)], [tuple(p) for p in (c - w + u, c + w + u, e + w + u, e - w + u)], 'Alu', 0.0012)
def bow_aft(b):
    bow(b, AFT, [(0, -0.03), (0, 0.03), (0.012, 0.042), (0.045, 0.042), (0.045, -0.042), (0.012, -0.042)], 'Frame', 32 if HI else 12); [b.bolt(ell(0.12 + i * 0.24, 0.028, AFT + 0.042), (0, 0, 1), 0.0055) for i in range(6)]
    top = Y0 + RY; b.loft([[(0.1 + x, top - 0.016 + y - 0.004, z) for x, y in ((-0.012, 0), (-0.009, -0.012), (0.009, -0.012), (0.012, 0), (0.012, 0.012), (-0.012, 0.012))] for z in (AFT, 0.0, FORE)], 'Frame', b=0.0012); b.box((0.1, top - 0.034, 0.02), (0.012, 0.004, 0.36), 'Strip'); [b.bolt((0.1, top - 0.032, z), (0, -1, 0), 0.0035) for z in (-0.36, -0.26, 0.28, 0.4)]
def strut(b):
    q = lambda t: [tuple(V(a).lerp(V(c), t)) for a, c in (((0.352, 0.176, 0.496), (0.436, -0.19, 0.95)), ((0.378, 0.150, 0.496), (0.466, -0.19, 0.93)), ((0.396, 0.166, 0.508), (0.484, -0.19, 0.95)), ((0.368, 0.196, 0.508), (0.452, -0.19, 0.975)))]; b.loft([q(i / 4) for i in range(5)], 'Frame', b=0.0035); [b.bolt(V(q(t)[0]).lerp(V(q(t)[1]), 0.5), (-0.35, 0.05, -1), 0.0035) for t in (0.08, 0.5, 0.92)]
SILL = [(0.4135, -0.206), (0.4135, -0.190), (0.4185, -0.1765), (0.4290, -0.1680), (0.4440, -0.1655), (0.5500, -0.1655), (0.5500, -0.2240), (0.4400, -0.2240), (0.4400, -0.2110), (0.4190, -0.2110)]
def sill(b):
    Z = [-0.8, -0.45, -0.1, 0.2, 0.5, 0.8, 1.02]; b.loft([[(x, y, z) for x, y in SILL] for z in Z], 'Paint', b=0.0014, seg=3); b.box((0.4295, -0.2125, 0.1), (0.017, 0.002, 1.64), 'Strip') # 縁の下に隠した光の帯
    b.loft([[(0.448 + x, -0.1655 + y, z) for x, y in ((-0.006, 0), (-0.005, 0.004), (0.005, 0.004), (0.006, 0))] for z in (-0.78, 1.0)], 'Rubber'); b.box((0.482, -0.1645, 0.1), (0.004, 0.0024, 1.5), 'Trim')
    for i in range(10): b.bolt((0.468, -0.1655, -0.7 + i * 0.17), (0, 1, 0))
    if HI: [b.box((0.5, -0.1655, z), (0.1, 0.0012, 0.0016), 'Rubber') for z in (-0.4, 0.02, 0.38, 0.7)]
    b.box((0.4465, -0.1625, 0.1), (0.012, 0.006, 1.62), 'Alu', 0.001) # 天蓋が滑る軌条
    if HI: [b.cyl((0.4465, -0.1597, -0.68 + i * 0.024), (0.4465, -0.1592, -0.68 + i * 0.024), 0.0032, 0.0032, 'Rubber', 12) for i in range(66)]
    b.tube([(0.409, -0.196, 0.262), (0.398, -0.203, 0.270), (0.394, -0.206, 0.29), (0.394, -0.206, 0.35), (0.398, -0.203, 0.370), (0.409, -0.196, 0.378)], 0.0056, 'Hazard', 12 if HI else 8); [b.box((0.4125, -0.196, z), (0.010, 0.018, 0.020), 'Alu', 0.0025) for z in (0.262, 0.378)] # 天蓋の投棄把手
    b.text('CANOPY  JETTISON', T((0.4128, -0.1985, 0.468)) @ Matrix.Rotation(-math.pi / 2, 4, 'Y'), 0.0062)
def quilt(u, v, w, h, d, p=0.045): # 菱形の綿入れ
    a, c = (u * w + v * h) / p, (u * w - v * h) / p; e = lambda x: abs(math.sin(x * math.pi)) ** 0.42; edge = min(1, 9 * min(u, 1 - u) * w / h, 9 * min(v, 1 - v)) ** 0.5; return d * edge * (0.45 + 0.55 * min(e(a), e(c)))
def latch(b): # 天蓋の掛け金。縁の上に並べる
    b.box((0, 0.003, 0), (0.044, 0.006, 0.070), 'Alu', 0.0015); [b.box((x, 0.014, 0), (0.007, 0.022, 0.042), 'Alu', 0.0024, 1, 0.6) for x in (-0.013, 0.013)]; b.cyl((-0.019, 0.017, 0.004), (0.019, 0.017, 0.004), 0.0042, 0.0042, 'Metal', 16 if HI else 8, 0.0006); b.cyl((-0.0085, 0.017, 0.004), (0.0085, 0.017, 0.004), 0.0082, 0.0082, 'Brass', 20 if HI else 10, 0.0008); b.hexa([(0.006, 0.030, -0.030), (-0.006, 0.030, -0.030), (-0.006, 0.026, -0.006), (0.006, 0.026, -0.006)], [(0.006, 0.006, -0.026), (-0.006, 0.006, -0.026), (-0.006, 0.012, -0.004), (0.006, 0.012, -0.004)], 'Red', 0.0024)
    [b.bolt((x, 0.0062, z), (0, 1, 0), 0.0036) for x in (-0.016, 0.016) for z in (-0.029, 0.029)]
def wall(b):
    b.box((0.4745, -0.62, 0.1), (0.045, 0.82, 1.8), 'Paint', 0.003); y0, y1, z0, z1 = -0.386, -0.240, -0.66, 0.02; w, h = z1 - z0, y1 - y0 # 肘の後ろだけ革張り
    ez = (lambda t: t) if HI else (lambda t: 0.5 - 0.5 * math.cos(t * math.pi)); b.sheet(lambda u, v: (lambda u, v: (0.4505 - (quilt(u, v, w, h, 0.013) if HI else 0.013 * min(1, 9 * min(u, 1 - u) * w / h, 9 * min(v, 1 - v)) ** 0.5 * 0.86), y0 + h * v, z0 + w * u))(ez(u), ez(v)), 200 if HI else 14, 60 if HI else 8, 'Leather', out=(-1, 0, 0)); [b.box((0.4495, y, z0 + w / 2), (0.007, 0.006, w), 'Alu', 0.0015) for y in (y0 - 0.004, y1 + 0.004)]; [b.box((0.4495, (y0 + y1) / 2, z), (0.007, h + 0.014, 0.006), 'Alu', 0.0015) for z in (z0, z1)]
    # 前寄りは骨組みと配管がむき出し
    for z in (0.075, 0.215, 0.355, 0.495, 0.635):
        b.box((0.4465, -0.312, z), (0.011, 0.150, 0.004), 'Frame', 0.001); b.box((0.4405, -0.312, z), (0.003, 0.150, 0.020), 'Frame', 0.001); b.box((0.4335, -0.262, z), (0.017, 0.026, 0.012), 'Alu', 0.0028); b.box((0.4335, -0.318, z), (0.017, 0.044, 0.010), 'Alu', 0.0028); [b.bolt((0.4247, y, z), (-1, 0, 0), 0.0034) for y in (-0.262, -0.303, -0.333)]
    P = lambda y, a, k, o=0.0: [(0.4345 - a * abs(math.sin((0.04 + i * 0.0233 - 0.075) / 0.14 * math.pi)), y - k * math.sin((0.04 + i * 0.0233 - 0.075) / 0.14 * math.pi) ** 2, 0.04 + i * 0.0233 + o) for i in range(37)]; g = 12 if HI else 7; Q = P; P = lambda *k: (lambda q: [(0.470, q[0][1], 0.022), (0.452, q[0][1], 0.024), (0.440, q[0][1], 0.029)] + q)(Q(*k))
    for y, r in ((-0.256, 0.0135), (-0.2735, 0.0070), (-0.304, 0.0120), (-0.328, 0.0145)): b.cyl((0.453, y, 0.0235), (0.4445, y, 0.0265), r, r * 0.86, 'Alu', 6 if r > 0.01 else 8, 0.001) # 壁を貫く口金
    b.hose(P(-0.256, 0.002, 0.004), 0.0088, 'Metal', g); b.tube(P(-0.2735, 0.0, 0.0), 0.0036, 'Copper', g); b.tube(P(-0.304, 0.003, 0.007), 0.0070, 'Rubber', g)
    if HI: [b.tube([(x + 0.0062 * math.cos(k * 1.05 + i * 0.35), y + 0.0062 * math.sin(k * 1.05 + i * 0.35), z) for i, (x, y, z) in enumerate(P(-0.328, 0.002, 0.004))], 0.0034, ('Wire', 'Rubber', 'White', 'Rubber', 'Wire', 'Rubber')[k], 7) for k in range(6)]
    else: b.tube(P(-0.328, 0.002, 0.004), 0.0090, 'Rubber', g)
    for i in range(6): z = 0.115 + i * 0.14; b.rev((0, 0, 0), [(0, 0), (0, 0)], 'Rubber', 3) if False else b.box((0.4325, -0.332, z), (0.022, 0.0225, 0.0045), 'White', 0.0012)
    for z in (0.145, 0.425): b.cyl((0.4335, -0.2585, z - 0.016), (0.4335, -0.2585, z + 0.016), 0.0118, 0.0118, 'Brass', 6, 0.0012); b.cyl((0.4335, -0.2585, z + 0.016), (0.4335, -0.2585, z + 0.030), 0.0100, 0.0100, 'Metal', 16 if HI else 9, 0.0012) # 継手
    b.box((0.430, -0.362, 0.285), (0.040, 0.034, 0.110), 'Anod', 0.003); [b.cyl((0.411, -0.360, z), (0.399, -0.360, z), 0.0105, 0.0095, 'Alu', 20 if HI else 10, 0.0008) for z in (0.255, 0.285, 0.315)]; [b.cyl((0.400, -0.360, z), (0.394, -0.360, z), 0.0070, 0.0062, 'Rubber', 14 if HI else 8) for z in (0.255, 0.285, 0.315)]
    if HI: [b.box((0.4515, y, 0.1), (0.0012, 0.0016, 1.78), 'Rubber') for y in (-0.52, -0.74)]; [b.bolt((0.452, y, -0.6 + 0.1 * i), (-1, 0, 0)) for i in range(16) for y in (-0.44, -0.6)]
def console(b): # 肘の高さの台。両側の取り付け軌条に MOD_ の部品を並べる
    b.hexa([(0.262, -0.402, -0.34), (0.445, -0.388, -0.34), (0.445, -0.388, 0.6), (0.284, -0.402, 0.6)], [(0.254, -0.97, -0.34), (0.445, -0.97, -0.34), (0.445, -0.97, 0.66), (0.276, -0.97, 0.66)], 'Paint', 0.007); b.box((0.2655, -0.43, 0.1), (0.004, 0.006, 0.84), 'Trim', 0.001)
    for x in (0.279, 0.425): b.box((x, -0.3935, 0.12), (0.010, 0.0065, 0.90), 'Alu', 0.001); [b.cyl((x, -0.3905, -0.32 + i * 0.027), (x, -0.3899, -0.32 + i * 0.027), 0.0030, 0.0030, 'Rubber', 10) for i in range(33)] if HI else None
    if HI: [b.box((0.352, -0.3948, z), (0.140, 0.0016, 0.0016), 'Rubber') for z in (0.558, 0.448, 0.338, 0.045, -0.085, -0.195)]
    for z in (-0.2, 0.2, 0.5): b.box((0.262, -0.60, z), (0.010, 0.22, 0.20), 'Frame', 0.003); [b.bolt((0.2565, -0.60 + i * 0.095, z + j * 0.085), (-1, 0, 0), 0.0046) for i in (-1, 1) for j in (-1, 1)] # 側面の点検板
HOOD = [(0.690, -0.2335), (0.674, -0.2325), (0.660, -0.2275), (0.655, -0.2195), (0.6585, -0.2110), (0.672, -0.2040), (0.700, -0.2010), (0.760, -0.2000), (0.820, -0.2020), (0.880, -0.2060), (0.940, -0.2130), (0.985, -0.2220), (1.040, -0.2700)]
def hood_at(u, v):
    x = (u * 2 - 1) * 0.462; k = (x / 0.462) ** 2; q = min(1, max(0, v)) * (len(HOOD) - 1); i = min(len(HOOD) - 2, int(q)); t = q - i; z, y = [HOOD[i][j] + (HOOD[i + 1][j] - HOOD[i][j]) * t for j in (0, 1)]; return (x, y - 0.004 * k * k, z - 0.05 * k * (1 - min(1, max(0, (z - 0.655) / 0.35))))
def hood(b): # 計器盤の覆い。革張りで、手前の縁に縫い目
    b.sheet(hood_at, 96 if HI else 22, 48 if HI else 12, 'Suede', out=(0, 1, 0))
    for v in (5.25, 5.75): b.stitch([V(hood_at(i / 60, v / 12)) for i in range(61)], (0, 1, -0.3))
    for x in (0.26, 0.74): b.stitch([V(hood_at(x, 5.6 / 12 + (11 - 5.6) / 12 * i / 20)) for i in range(21)], (0, 1, 0))
    n = 24 if HI else 12; b.loft([[tuple(V(hood_at(i / n * 0.9 + 0.05, 0)) + V(p)) for p in ((0, -0.0005, 0.004), (0, -0.0035, 0.006), (0, -0.0035, 0.013), (0, -0.0005, 0.015))] for i in range(n + 1)], 'Strip') # 縁の裏の、計器盤を上から洗う光
def dash(b): # 計器台。奥まった壁の前に、投影器 (HoloBay) を 3 つ並べる。PANEL の座標
    b.at(PANEL); b.box((0, 0.012, 0.105), (0.92, 0.31, 0.03), 'Black', 0.003); b.box((0, -0.166, 0.045), (0.90, 0.128, 0.09), 'Paint', 0.0045); b.box((0, -0.31, 0.05), (0.90, 0.17, 0.05), 'Paint', 0.004); b.box((0, -0.234, 0.012), (0.88, 0.006, 0.010), 'Trim', 0.001)
    for x in (-0.387, -0.131, 0.131, 0.387): # 仕切りの桁。肉抜き穴は焼き付ける
        b.box((x, 0.006, 0.046), (0.004, 0.216, 0.088), 'Frame', 0.001); b.box((x, 0.006, 0.003), (0.017, 0.216, 0.004), 'Alu', 0.0012)
        for i in range(5): b.bolt((x, 0.094 - i * 0.044, 0.001), (0, 0, -1), 0.0038)
        if HI:
            for s in (-1, 1):
                for i in range(4): y = 0.082 - i * 0.05; b.cyl((x + s * 0.002, y, 0.048), (x + s * 0.0042, y, 0.048), 0.0185, 0.0165, 'Frame', 28, 0.0008); b.cyl((x + s * 0.0042, y, 0.048), (x + s * 0.0044, y, 0.048), 0.0140, 0.0140, 'Rubber', 28)
    for s in (-1, 1):
        b.box((s * 0.4215, 0, 0.004), (0.046, 0.186, 0.012), 'Key', 0.0026); [b.bolt((s * 0.4215 + i * 0.018, j * 0.087, -0.0022), (0, 0, -1), 0.0030) for i in (-1, 1) for j in (-1, 1)]
        for i in range(4): x, y = s * 0.4215, 0.060 - i * 0.040; b.cyl((x, y, -0.002), (x, y, -0.007), 0.0092, 0.0080, 'Alu', 24 if HI else 12, 0.0008); b.cyl((x, y, -0.007), (x, y, -0.010), 0.0056, 0.0050, 'Metal', 6); b.cyl((x, y, -0.008), (x, y + 0.006, -0.025), 0.0026, 0.0040, 'Metal', 16 if HI else 8, 0.0006); b.text(('ECM', 'NAV', 'IFF', 'LGT')[i] if s > 0 else ('ARM', 'RDR', 'GYR', 'CAB')[i], T((x, y - 0.0165, -0.0024)) @ Matrix.Rotation(math.pi, 4, 'Y'), 0.0062)
    [b.bolt((x, y, -0.0002), (0, 0, -1), 0.005) for x in (-0.44, -0.225, -0.075, 0.075, 0.225, 0.44) for y in (-0.110, -0.222)]
def holobay(b): # 投影器。鏡筒の上に像が立つ。原点は像の中心、鏡筒は y = -0.102 の棚に載る
    n = 48 if HI else 20; y = -0.102; b.box((0, y - 0.001, 0.040), (0.236, 0.006, 0.082), 'Anod', 0.0014); b.box((0, y - 0.003, -0.003), (0.236, 0.013, 0.010), 'Alu', 0.0022); [b.bolt((x, y - 0.003, -0.008), (0, 0, -1), 0.0030) for x in (-0.108, -0.054, 0.054, 0.108)]
    b.text('HOLO  PROJECTOR', T((-0.078, y - 0.003, -0.0082)) @ Matrix.Rotation(math.pi, 4, 'Y'), 0.0046); b.text('28 V  DC', T((0.080, y - 0.003, -0.0082)) @ Matrix.Rotation(math.pi, 4, 'Y'), 0.0046)
    if HI: [b.box((-0.045 + i * 0.0045, y - 0.0015, -0.0081), (0.0006, 0.004 if i % 5 else 0.0065, 0.0004), 'Legend') for i in range(21)]
    b.rev((0, y, 0.036), [(0.043, 0.001), (0.043, 0.005), (0.039, 0.0065)], 'Alu', n); b.loft([[((r + (0.0007 if HI and j % 2 else 0)) * math.cos(t), y + h, 0.036 + (r + (0.0007 if HI and j % 2 else 0)) * math.sin(t)) for j, t in enumerate([j / n * math.tau for j in range(n)])] for r, h in ((0.0365, 0.006), (0.0365, 0.013))], 'Rubber'); b.rev((0, y, 0.036), [(0.0350, 0.013), (0.0350, 0.018), (0.0325, 0.0205), (0.0290, 0.0205), (0.0262, 0.0165), (0.0262, 0.012)], 'Alu', n, cap=False)
    b.rev((0, y, 0.036), [(0.0265, 0.0150), (0.0200, 0.0182), (0.0110, 0.0198), (0.0030, 0.0202)], 'Lens', n); [b.bolt((0.0395 * math.cos(t), y + 0.0058, 0.036 + 0.0395 * math.sin(t)), (0, 1, 0), 0.0022) for t in [i / 8 * math.tau + 0.2 for i in range(8)]]
    for t in (0.5, 2.64, 4.71): c, q = math.cos(t), math.sin(t); e = lambda r, h, w: (c * r - q * w, y + h, 0.036 + q * r + c * w); b.hexa([e(0.030, 0.0265, -0.004), e(0.030, 0.0265, 0.004), e(0.047, 0.019, 0.005), e(0.047, 0.019, -0.005)], [e(0.0325, 0.0205, -0.004), e(0.0325, 0.0205, 0.004), e(0.047, 0.004, 0.005), e(0.047, 0.004, -0.005)], 'Alu', 0.0012) # 鏡筒を押さえる爪
    for s in (-1, 1): # 電源と放熱
        b.box((s * 0.084, y + 0.0125, 0.040), (0.046, 0.022, 0.062), 'Anod', 0.0024); [b.box((s * 0.084, y + 0.0270, 0.015 + i * 0.0085), (0.042, 0.0085, 0.0028), 'Anod', 0.0006) for i in range(7)]; b.cyl((s * 0.060, y + 0.012, 0.028), (s * 0.048, y + 0.010, 0.031), 0.0050, 0.0044, 'Brass', 14 if HI else 8, 0.0005); b.box((s * 0.084, y + 0.011, 0.0085), (0.026, 0.009, 0.0025), 'Key', 0.0006)
        if HI: [b.box((s * 0.084 + (i - 1.5) * 0.0058, y + 0.011, 0.0070), (0.0032, 0.0040, 0.0006), 'Legend' if i != 1 else 'Rubber') for i in range(4)]
        for k, (r, m_) in enumerate(((0.0036, 'Rubber'), (0.0026, 'Wire'), (0.0042, 'Braid'))): (lambda p, r, m_, g: b.hose(p, r, 'Metal', g, 0.0045) if m_ == 'Braid' else b.tube(p, r, m_, g))([(s * (0.092 - k * 0.010), y + 0.014, 0.070), (s * (0.094 - k * 0.011), y + 0.030, 0.080 - k * 0.002), (s * (0.099 - k * 0.013), y + 0.070, 0.083 - r), (s * (0.103 - k * 0.012), y + 0.130, 0.084 - r), (s * (0.103 - k * 0.012), y + 0.205, 0.084 - r)], r, m_, 10 if HI else 6); b.box((s * 0.092, y + 0.110, 0.084), (0.036, 0.007, 0.012), 'Alu', 0.0012)
    b.box((0, 0.012, 0.0865), (0.126, 0.150, 0.008), 'Anod', 0.002); [b.box((0, -0.050 + i * 0.0125, 0.0785), (0.118, 0.0032, 0.013), 'Anod', 0.0005) for i in range(11)]; [b.bolt((i * 0.058, 0.012 + j * 0.069, 0.0825), (0, 0, -1), 0.0032) for i in (-1, 1) for j in (-1, 1)]
def mirror(b): # 風防枠の後方鏡。-z が操縦士の側
    b.box((0, 0, 0.007), (0.118, 0.044, 0.016), 'Black', 0.006, 0.9, 0.9); b.box((0, 0, -0.0022), (0.112, 0.038, 0.003), 'Alu', 0.0012); b.box((0, 0, -0.0040), (0.104, 0.031, 0.0014), 'Mirror', 0.0004); b.cyl((0, 0.018, 0.008), (0, 0.040, 0.014), 0.0062, 0.0052, 'Metal', 14 if HI else 8, 0.0008); [b.bolt((x, 0, -0.0038), (0, 0, -1), 0.0024) for x in (-0.054, 0.054)]
def harness(b): # 計器台の下から足元へ下りる電線と配管
    for x, r, m_, k in ((0.21, 0.0095, 'Rubber', 0.05), (0.175, 0.0065, 'Braid', 0.03), (0.15, 0.011, 'Rubber', 0.07), (-0.13, 0.0075, 'Braid', 0.04), (-0.165, 0.012, 'Rubber', 0.06), (-0.205, 0.006, 'Copper', 0.0), (0.12, 0.0045, 'Wire', 0.05), (-0.105, 0.0045, 'Wire', 0.06)): b.tube([(x + k * 0.4 * math.sin(t * 3.1), -0.50 - 0.20 * t - k * math.sin(t * math.pi), 0.70 + 0.22 * t ** 1.5 - k * 0.7 * math.sin(t * math.pi)) for t in [i / 12 for i in range(13)]], r, m_, 12 if HI else 7)
    b.box((0, -0.545, 0.735), (0.50, 0.022, 0.030), 'Alu', 0.003); [b.box((s * 0.17, -0.545, 0.715), (0.13, 0.034, 0.020), 'Frame', 0.003) for s in (-1, 1)]
def hud(b): # 照準器の台。大きな対物鏡から、斜めの硝子へ像を送る
    b.hexa([(-0.080, -0.180, 0.708), (0.080, -0.180, 0.708), (0.066, -0.186, 0.842), (-0.066, -0.186, 0.842)], [(-0.092, -0.208, 0.692), (0.092, -0.208, 0.692), (0.080, -0.212, 0.856), (-0.080, -0.212, 0.856)], 'Anod', 0.004); n = 44 if HI else 18; b.rev((0, -0.183, 0.772), [(0.050, 0), (0.050, 0.006), (0.047, 0.008), (0.043, 0.008), (0.040, 0.005), (0.040, 0.002)], 'Alu', n, cap=False); b.rev((0, -0.183, 0.772), [(0.0405, 0.003), (0.030, 0.0062), (0.016, 0.0078), (0.004, 0.0082)], 'Lens', n); [b.box((x, -0.189, 0.699), (0.022, 0.011, 0.006), 'Key', 0.0012) for x in (-0.05, -0.022, 0.022, 0.05)]
    for s in (-1, 1):
        q = lambda t, x, z: (s * (0.1095 + x), -0.205 + 0.262 * t, 0.736 + 0.030 * t + z * (1 - 0.42 * t)); b.loft([[q(t, x, z) for x, z in ((-0.0030, -0.016), (0.0030, -0.016), (0.0030, 0.016), (-0.0030, 0.016))] for t in (0, 0.33, 0.66, 1)], 'Alu', b=0.0011); b.box((s * 0.103, -0.196, 0.739), (0.030, 0.024, 0.042), 'Alu', 0.0032); b.bolt((s * 0.103, -0.196, 0.718), (0, 0, -1), 0.0042); b.cyl((s * 0.112, -0.176, 0.742), (s * 0.126, -0.176, 0.742), 0.0095, 0.0088, 'Rubber', 20 if HI else 10, 0.0009)
        if HI:
            for t, r in ((0.2, 0.0075), (0.36, 0.0068), (0.52, 0.0060), (0.68, 0.0052), (0.83, 0.0045)): c = V(q(t, 0, 0)); [b.cyl(c + V((k * 0.0029, 0, 0)), c + V((k * 0.0034, 0, 0)), r, r, 'Rubber', 20) for k in (-1, 1)]
def seat(b):
    ez = (lambda t: t) if HI else (lambda t: 0.5 - 0.5 * math.cos(t * math.pi)); f = lambda c, d, p: (lambda q: b.sheet(lambda u, v: q(ez(u), ez(v)), 60 if HI else 9, 60 if HI else 9, 'Leather', out=(0, 0, 1)))(lambda u, v: (c[0] + d[0] * (u - 0.5), c[1] + d[1] * (v - 0.5), c[2] + (quilt(u, v, d[0], d[1], d[2], p) if HI else d[2] * min(1, 9 * min(u, 1 - u) * d[0] / d[1], 9 * min(v, 1 - v)) ** 0.5 * 0.86)))
    b.box((0, -0.36, -0.36), (0.47, 0.72, 0.1), 'Fabric', 0.018, 0.88, 0.8); f((0, -0.36, -0.315), (0.33, 0.56, 0.05), 0.06); b.box((0, 0.065, -0.345), (0.27, 0.25, 0.07), 'Fabric', 0.016, 0.88, 0.8); f((0, 0.065, -0.315), (0.2, 0.18, 0.045), 0.05); b.box((0, 0.05, -0.4), (0.33, 0.36, 0.035), 'Frame', 0.008)
    for s in (-1, 1):
        b.box((s * 0.158, 0.05, -0.292), (0.042, 0.2, 0.12), 'Fabric', 0.014, 0.8, 0.75); b.tube([(s * 0.1, -0.06, -0.262), (s * 0.115, -0.2, -0.255), (s * 0.12, -0.42, -0.235), (s * 0.14, -0.6, -0.18)], 0.0, 'Trim') if False else b.loft([[(s * x + i * 0.02, y, z + j * 0.0025) for i, j in ((-1, -1), (1, -1), (1, 1), (-1, 1))] for x, y, z in ((0.1, -0.05, -0.3), (0.105, -0.08, -0.264), (0.115, -0.25, -0.252), (0.125, -0.45, -0.246), (0.15, -0.58, -0.2))], 'Trim', b=0.0008); b.box((s * 0.117, -0.29, -0.245), (0.052, 0.034, 0.01), 'Metal', 0.0025); b.box((s * 0.215, -0.5, 0.0), (0.05, 0.2, 0.52), 'Fabric', 0.018)
    b.box((0, -0.665, 0.02), (0.4, 0.12, 0.56), 'Fabric', 0.022); b.box((0, -0.5, -0.61), (0.98, 1.1, 0.12), 'Paint', 0.006); b.box((0, 0.045, -0.62), (0.76, 0.2, 0.12), 'Paint', 0.012, 0.72, 1); b.box((0, 0.118, -0.555), (0.3, 0.008, 0.006), 'Strip')
    for x in (-0.3, 0.3): b.box((x, -0.02, -0.547), (0.14, 0.09, 0.008), 'Key', 0.003); [b.bolt((x + i * 0.06, -0.02 + j * 0.035, -0.543), (0, 0, 1)) for i in (-1, 1) for j in (-1, 1)]
def foot(b):
    b.box((0, -1.01, 0.1), (0.98, 0.05, 1.9), 'Tread', 0.004); b.box((0, -0.62, 1.0), (0.98, 0.84, 0.05), 'Paint', 0.004); b.box((0, -0.76, 0.62), (0.10, 0.48, 0.34), 'Paint', 0.012, 0.8, 0.8); b.box((0, -0.70, 0.455), (0.066, 0.20, 0.012), 'Black', 0.003); [b.bolt((i * 0.026, -0.70 + j * 0.088, 0.448), (0, 0, -1), 0.0040) for i in (-1, 1) for j in (-1, 1)]
    b.box((0, -0.517, 0.60), (0.066, 0.008, 0.20), 'Black', 0.002); [b.bolt((i * 0.027, -0.5128, 0.60 + j * 0.09), (0, 1, 0), 0.0036) for i in (-1, 1) for j in (-1, 0, 1)]; b.cyl((0, -0.515, 0.545), (0, -0.495, 0.545), 0.0065, 0.0065, 'Metal', 14 if HI else 8); b.cyl((-0.026, -0.490, 0.545), (0.026, -0.490, 0.545), 0.0082, 0.0082, 'Hazard', 16 if HI else 9, 0.002); [b.rev((0, -0.513, z), [(0.017, 0), (0.017, 0.004), (0.013, 0.006), (0.013, 0.014), (0.0105, 0.016)], ('Alu', 'Rubber')[k], 28 if HI else 14) for k, z in enumerate((0.612, 0.655))]
    for s in (-1, 1): b.box((s * 0.155, -0.86, 0.8), (0.1, 0.17, 0.018), 'Alu', 0.004); b.tube([(s * 0.155, -0.9, 0.81), (s * 0.155, -0.98, 0.92)], 0.012, 'Metal', 8); [b.box((s * 0.155, -0.93 + i * 0.034, 0.789), (0.088, 0.01, 0.006), 'Rubber', 0.0015) for i in range(5)]; b.cyl((s * 0.155, -0.80, 0.812), (s * 0.155, -0.72, 0.965), 0.0095, 0.0095, 'Metal', 12); b.cyl((s * 0.155, -0.755, 0.895), (s * 0.155, -0.72, 0.965), 0.0155, 0.0155, 'Anod', 14, 0.002); [b.tube([(s * x, -0.975, -0.2 + i * 0.29) for i in range(5)], r, m_, 8) for x, r, m_ in ((0.235, 0.010, 'Braid'), (0.212, 0.007, 'Copper'))]
# 差し替えの利く部品。足場 0.13 × 0.104、原点は台の上面の中央
def plate(b): b.box((0, 0.0015, 0), (0.134, 0.006, 0.108), 'Key', 0.0026); [b.bolt((i * 0.0605, 0.0045, j * 0.0475), (0, 1, 0), 0.0028) for i in (-1, 1) for j in (-1, 1)]
UP = Matrix.Rotation(-math.pi / 2, 4, 'X') @ Matrix.Rotation(math.pi, 4, 'Z') # 台の上に寝かせた文字
def label(b, t, x, z, s=0.0062, y=0.0049): b.text(t, T((x, y, z)) @ Matrix(((-1, 0, 0, 0), (0, 0, 1, 0), (0, 1, 0, 0), (0, 0, 0, 1))), s)
def mod_keys(b):
    plate(b); names = ('COM', 'NAV', 'IFF', 'AUX', 'P1', 'P2', 'P3', 'P4', 'CLR', '0', 'ENT', 'DIM')
    for i in range(4):
        for j in range(3): x, z = (1.5 - i) * 0.0275, (1 - j) * 0.0265; b.box((x, 0.0085, z), (0.0225, 0.01, 0.0205), 'Rubber', 0.0025, 0.88, 0.88); label(b, names[j * 4 + i], x, z, 0.0066, 0.0139)
def mod_toggles(b):
    plate(b)
    for i in range(4): x = (1.5 - i) * 0.027; b.rev((x, 0.0045, -0.006), [(0.0085, 0), (0.0085, 0.0025), (0.006, 0.0045), (0.0035, 0.0055)], 'Metal', 16 if HI else 9); b.cyl((x, 0.008, -0.006), (x, 0.026, -0.006 + (0.007 if i % 3 else -0.007)), 0.0024, 0.0036, 'Metal', 12 if HI else 7, 0.0006); label(b, ('PMP', 'O2', 'HTR', 'BAT')[i], x, 0.026); label(b, 'OFF', x, -0.03, 0.0048)
    b.hexa([(0.052, 0.03, 0.008), (0.03, 0.03, 0.008), (0.03, 0.026, -0.022), (0.052, 0.026, -0.022)], [(0.052, 0.006, 0.012), (0.03, 0.006, 0.012), (0.03, 0.006, -0.024), (0.052, 0.006, -0.024)], 'Red', 0.002) # 誤操作を防ぐ覆い
def mod_knobs(b):
    plate(b); sg = 40 if HI else 16
    for x, z, r in ((0.031, 0.004, 0.017), (-0.031, 0.004, 0.017)):
        b.rev((x, 0.0045, z), [(r + 0.004, 0), (r + 0.004, 0.002), (r + 0.002, 0.003)], 'Brass', sg); b.loft([[(x + (q + (0.0006 if HI and j % 2 else 0)) * math.cos(t), 0.0045 + y, z + (q + (0.0006 if HI and j % 2 else 0)) * math.sin(t)) for j, t in enumerate([j / sg * math.tau for j in range(sg)])] for q, y in ((r, 0.002), (r * 0.94, 0.017), (r * 0.8, 0.019))], 'Rubber')
        if HI: b.box((x, 0.0238, z + r * 0.4), (0.0016, 0.0008, r * 0.62), 'Legend'); [b.box((x + math.cos(t) * (r + 0.0075), 0.0048, z + math.sin(t) * (r + 0.0075)), (0.0012, 0.0006, 0.0012), 'Legend') for t in [i / 11 * 4.8 - 0.83 for i in range(12)]]
        label(b, 'FLOOD' if x > 0 else 'PANEL', x, -0.034)
    label(b, 'LIGHTING', 0, 0.04, 0.0066)
def mod_breakers(b): # 引き出し式の遮断器
    plate(b)
    for i in range(5):
        for j in range(3): x, z = (2 - i) * 0.0235, (1 - j) * 0.030 + 0.004; b.rev((x, 0.0045, z), [(0.0082, 0), (0.0082, 0.0022), (0.0062, 0.0032)], 'Alu', 18 if HI else 9); b.rev((x, 0.0070, z), [(0.0046, 0), (0.0046, 0.0060)], 'White', 14 if HI else 8); b.rev((x, 0.0125, z), [(0.0056, 0), (0.0056, 0.0055), (0.0044, 0.0070)], 'Rubber', 16 if HI else 8); label(b, ('5', '10', '15')[(i + j) % 3], x, z - 0.0125, 0.0046)
def mod_rotary(b): # 指針つきの切り替えつまみ
    plate(b)
    for k, x in enumerate((0.041, 0.0, -0.041)):
        a = (0.6, -0.4, 1.1)[k]; c, q = math.cos(a), math.sin(a); e = lambda l, w, h: (x + q * l + c * w, h, 0.002 + c * l - q * w); b.rev((x, 0.0045, 0.002), [(0.0145, 0), (0.0145, 0.0030), (0.0125, 0.0050)], 'Key', 28 if HI else 14); b.hexa([e(-0.011, -0.0030, 0.0190), e(-0.011, 0.0030, 0.0190), e(0.0135, 0.0018, 0.0170), e(0.0135, -0.0018, 0.0170)], [e(-0.0115, -0.0055, 0.0085), e(-0.0115, 0.0055, 0.0085), e(0.0145, 0.0030, 0.0085), e(0.0145, -0.0030, 0.0085)], 'Rubber', 0.0012)
        if HI: b.hexa([e(0.001, -0.0006, 0.0189), e(0.001, 0.0006, 0.0189), e(0.0125, 0.0006, 0.0176), e(0.0125, -0.0006, 0.0176)], [e(0.001, -0.0006, 0.0170), e(0.001, 0.0006, 0.0170), e(0.0125, 0.0006, 0.0160), e(0.0125, -0.0006, 0.0160)], 'White'); [b.box((x + math.sin(t) * 0.0180, 0.0048, 0.002 + math.cos(t) * 0.0180), (0.0012, 0.0006, 0.0012), 'Legend') for t in [i / 6 * 3.6 - 1.8 for i in range(7)]]
        label(b, ('FUEL', 'XFER', 'TEMP')[k], x, -0.034)
def mod_vent(b):
    plate(b); [b.box((0, 0.006, -0.036 + i * 0.012), (0.1, 0.007, 0.0042), 'Rubber', 0.0012) for i in range(7)]; b.box((0, 0.0052, 0), (0.106, 0.002, 0.084), 'Rubber')
# 操縦桿と推力レバー。骨で動かすので、曲がる蛇腹は輪の並びを細かく均等にし、上ほど骨に付いていく
SP, TP = (-0.352, -0.392, 0.19), (0.352, -0.5, 0.19)
def controls(b):
    x, y, z = SP; f = 0.026 / 7; prof = [(0.046, 0)] + [((0.044 - 0.0036 * i) * (1.0 if j == 0 else 0.84), 0.005 + (i + 0.5 * j) * f * 1.9) for i in range(7) for j in (0, 1)] + [(0.014, 0.062)]; b.rev((x, y, z), [(0.052, -0.002), (0.052, 0.004), (0.047, 0.006)], 'Metal', 28 if HI else 18)
    b.rev((x, y, z), prof, 'Rubber', 28 if HI else 18, wt=('stick', lambda p: min(1, max(0, (p[1] - y - 0.004) / 0.055)) ** 1.3)); b.cyl((x, y + 0.055, z), (x, y + 0.09, z), 0.0105, 0.0105, 'Metal', 12, wt=('stick', 1.0))
    R = [(0, 0.082, 0, 0.017, 0.02), (0, 0.092, 0.001, 0.021, 0.026), (0, 0.112, 0.004, 0.0185, 0.025), (0.001, 0.134, 0.006, 0.0195, 0.0265), (0.002, 0.158, 0.006, 0.0205, 0.026), (0.003, 0.178, 0.009, 0.0235, 0.029), (0.004, 0.192, 0.011, 0.0225, 0.027), (0.004, 0.199, 0.011, 0.015, 0.018)]; sg = 24 if HI else 14
    b.loft([[(x + cx + a * math.cos(t), y + h, z + cz + c * math.sin(t)) for t in [j / sg * math.tau for j in range(sg)]] for cx, h, cz, a, c in R], 'Rubber', wt=('stick', 1.0)); b.box((x + 0.002, y + 0.147, z + 0.034), (0.009, 0.03, 0.012), 'Red', 0.003, wt=('stick', 1.0)); b.box((x + 0.004, y + 0.187, z - 0.011), (0.02, 0.012, 0.012), 'Metal', 0.0025, wt=('stick', 1.0)); b.rev((x + 0.004, y + 0.197, z + 0.004), [(0.0065, 0), (0.0055, 0.006), (0.007, 0.0085), (0.0045, 0.01)], 'Metal', 12, wt=('stick', 1.0)); b.rev((x - 0.007, y + 0.196, z + 0.018), [(0.0045, 0), (0.0045, 0.005)], 'Red', 10, wt=('stick', 1.0)); b.box((x, y + 0.104, z - 0.024), (0.022, 0.006, 0.004), 'Trim', 0.0012, wt=('stick', 1.0))
    x, y, z = 0.352, -0.396, 0.19; b.box((x, y + 0.003, z), (0.084, 0.012, 0.22), 'Key', 0.0035); b.box((x, y + 0.0095, z), (0.016, 0.002, 0.19), 'Rubber'); [b.box((x + 0.028, y + 0.0098, z - 0.08 + i * 0.02), (0.012 if i % 4 else 0.018, 0.001, 0.0016), 'Legend') for i in range(9)] if HI else None
    W = ('throttle', 1.0); b.box((x, y + 0.045, z), (0.011, 0.085, 0.02), 'Metal', 0.0028, wt=W); b.box((x, y + 0.096, z), (0.094, 0.036, 0.044), 'Rubber', 0.011, 0.94, 0.86, wt=W); b.box((x, y + 0.115, z), (0.085, 0.003, 0.012), 'Trim', 0.0008, wt=W); b.box((x + 0.03, y + 0.1, z - 0.0225), (0.013, 0.013, 0.006), 'Metal', 0.002, wt=W); b.box((x + 0.004, y + 0.1, z - 0.0225), (0.013, 0.013, 0.006), 'Red', 0.002, wt=W)

# 名前: (作る関数, 置く場所の並び, 画素の密度の重み)。鏡写しにする物は左を作り、右は同じ UV を使う
LR = [Matrix(), MIR]; on = lambda x, z: T((x, -0.3945, z)); lower = lambda x: PANEL @ T((x, -0.158, 0.0)) @ Matrix.Rotation(-math.pi / 2, 4, 'X')
def facing(p, up=(0, 1, 0)): # p に置き、-z を操縦士へ向ける
    z = V(p).normalized(); x = V(up).cross(z).normalized(); return T(p) @ Matrix((x, z.cross(x), z)).transposed().to_4x4()
mir = lambda M: MIR @ M @ MIR
PARTS = {
 'BowFore': (bow_fore, LR, 1.0), 'BowAft': (bow_aft, LR, 0.45), 'Strut': (strut, LR, 0.9), 'Mirror': (mirror, [facing((0.0, 0.283, 0.452)), facing((0.268, 0.214, 0.452)), mir(facing((0.268, 0.214, 0.452)))], 1.1), 'Sill': (sill, LR, 0.85), 'Latch': (latch, [T((0.487, -0.1655, z)) for z in (-0.28, 0.05, 0.40, 0.70)] + [MIR @ T((0.487, -0.1655, z)) for z in (-0.28, 0.05, 0.40, 0.70)], 1.0), 'Wall': (wall, LR, 0.78), 'Console': (console, LR, 0.5), 'Hood': (hood, [Matrix()], 1.0), 'Dash': (dash, [Matrix()], 0.75), 'HoloBay': (holobay, [PANEL @ T((x, 0, 0)) for x in MFD_X], 1.55), 'Hud': (hud, [Matrix()], 1.2), 'Harness': (harness, [Matrix()], 0.4), 'Seat': (seat, [Matrix()], 0.33), 'Foot': (foot, [Matrix()], 0.24),
 'ModKeys': (mod_keys, [on(0.352, 0.5), on(-0.352, 0.39), lower(0.0)], 1.3), 'ModToggles': (mod_toggles, [on(0.352, -0.02), on(-0.352, 0.5), lower(0.15), lower(-0.15)], 1.3), 'ModKnobs': (mod_knobs, [on(0.352, 0.39), on(-0.352, -0.02)], 1.3), 'ModBreakers': (mod_breakers, [on(0.352, -0.13), on(-0.352, -0.13), lower(-0.3)], 1.2), 'ModRotary': (mod_rotary, [lower(0.3), on(-0.352, -0.24)], 1.2), 'ModVent': (mod_vent, [on(0.352, -0.24)], 0.8),
 'Controls': (controls, [Matrix()], 1.0),
}
def coll(n):
    c = bpy.data.collections.get(n) or bpy.data.collections.new(n)
    if c.name not in bpy.context.scene.collection.children: bpy.context.scene.collection.children.link(c)
    return c
def obj(n, me, c): o = bpy.data.objects.new(n, me); c.objects.link(o); return o
def only(L, act=None):
    for o in bpy.context.view_layer.objects: o.select_set(False)
    for o in L: o.select_set(True)
    bpy.context.view_layer.objects.active = act or L[0]
def tris(me): return sum(len(p.vertices) - 2 for p in me.polygons)
def area(me, uv): # (表面積, UV の面積)
    me.calc_loop_triangles(); n = len(me.loop_triangles); lp = np.empty(n * 3, np.int64); me.loop_triangles.foreach_get('loops', lp); vi = np.empty(n * 3, np.int64); me.loop_triangles.foreach_get('vertices', vi); co = np.empty(len(me.vertices) * 3); me.vertices.foreach_get('co', co); w = np.empty(len(me.loops) * 2); uv.uv.foreach_get('vector', w); p = co.reshape(-1, 3)[vi].reshape(-1, 3, 3); q = w.reshape(-1, 2)[lp].reshape(-1, 3, 2)
    a = np.linalg.norm(np.cross(p[:, 1] - p[:, 0], p[:, 2] - p[:, 0]), axis=1) / 2; d = q[:, 1] - q[:, 0]; e = q[:, 2] - q[:, 0]; return a, np.abs(d[:, 0] * e[:, 1] - d[:, 1] * e[:, 0]) / 2
def ops(f, L): only(L); bpy.ops.object.mode_set(mode='EDIT'); bpy.ops.mesh.select_all(action='SELECT'); f(); bpy.ops.object.mode_set(mode='OBJECT')

def model():
    global HI
    t0 = time.time(); bpy.ops.wm.read_factory_settings(use_empty=True); materials(); lo, hi, src, texts = coll('LOW'), coll('HIGH'), [], []
    for i, (n, (f, M, w)) in enumerate(PARTS.items()):
        for HI in (False, True): b = B(); f(b); texts += [(t, X @ m @ (MIR if X.determinant() < 0 else Matrix()), z) for t, m, z in b.labels for X in M]; o = obj(f"CKP_{n}_{'HI' if HI else 'LO'}", b.mesh(f"CKP_{n}_{'HI' if HI else 'LO'}"), hi if HI else lo); o.location = (i * 3.0, 0, 0); src.append(o) if not HI else None # 互いに写り込まないよう、部品ごとに離して置く
    HI = False
    for o in src: m = o.modifiers.new('wn', 'WEIGHTED_NORMAL'); m.keep_sharp = True; m.weight = 90; only([o]); bpy.ops.object.modifier_apply(modifier='wn')
    # UV0: 部品どうしで共有する面。密度をそろえてから一枚に詰める
    for o in src:
        o.data.uv_layers.new(name='UV0'); ops(lambda: bpy.ops.uv.smart_project(angle_limit=math.radians(66), island_margin=0.0, area_weight=0.3, correct_aspect=True, scale_to_bounds=False), [o]); uv = o.data.uv_layers['UV0']; a, q = area(o.data, uv); k = math.sqrt(a.sum() / max(1e-12, q.sum())) * PARTS[o.name[4:-3]][2]; w = np.empty(len(o.data.loops) * 2); uv.uv.foreach_get('vector', w); uv.uv.foreach_set('vector', w * k)
    ops(lambda: (bpy.ops.uv.select_all(action='SELECT'), bpy.ops.uv.pack_islands(rotate=True, scale=True, margin_method='FRACTION', margin=0.0022, shape_method='CONCAVE')), src)
    for o in src: a, q = area(o.data, o.data.uv_layers['UV0']); PX = 3072 * math.sqrt(q.sum() / a.sum()); print(f"UV {o.name:20s} 三角形 {tris(o.data):5d} (高 {tris(bpy.data.objects[o.name[:-2] + 'HI'].data):6d}) 密度 {PX:5.0f} px/m")
    for o in src: m = o.modifiers.new('t', 'TRIANGULATE'); m.quad_method = 'BEAUTY'; only([o]); bpy.ops.object.modifier_apply(modifier='t') # 焼くときと描くときで三角形の割り方 (=接線) をそろえる
    # 組み立て
    asm = coll('CKP'); body = []
    def place(o, M): me = o.data.copy(); me.transform(G @ M @ GI); (M.to_3x3().determinant() < 0) and me.flip_normals(); return obj(o.name + '_i', me, asm)
    for o in src:
        n = o.name[4:-3]
        if n != 'Controls': body += [place(o, M) for M in PARTS[n][1]]
    ctl = place(bpy.data.objects['CKP_Controls_LO'], Matrix()); ctl.name = ctl.data.name = 'CKP_Controls_LOD0'; only(body); bpy.ops.object.join(); B0 = bpy.context.view_layer.objects.active; B0.name = B0.data.name = 'CKP_Body_LOD0'
    # UV1: 光を焼くための、重なりのない面
    for o in (B0, ctl): o.data.uv_layers.new(name='UV1'); o.data.uv_layers.active = o.data.uv_layers['UV1']
    ops(lambda: (bpy.ops.uv.smart_project(angle_limit=math.radians(80), island_margin=0.0, scale_to_bounds=False), bpy.ops.uv.average_islands_scale(), bpy.ops.uv.pack_islands(rotate=True, scale=True, margin_method='FRACTION', margin=0.0016, shape_method='AABB')), [B0, ctl])
    lb = obj('CKP_Labels', label_mesh(texts), asm); bpy.context.scene['words'] = WORDS; print('文字', len(texts), '種類', len(WORDS)); assert len(WORDS) <= LC * LH // 32
    # 骨組み
    ar = bpy.data.armatures.new('CKP_Rig'); rig = obj('CKP_Rig', ar, asm); only([rig]); bpy.ops.object.mode_set(mode='EDIT'); g3 = G.to_3x3()
    for n, p, d, par in (('root', (0, -0.6, 0.19), (0, 0.1, 0), None), ('stick', SP, (0, 0.2, 0), 'root'), ('throttle', TP, (0, 0.2, 0), 'root')): e = ar.edit_bones.new(n); e.head = g3 @ V(p); e.tail = g3 @ (V(p) + V(d)); e.roll = 0; e.parent = ar.edit_bones[par] if par else None
    bpy.ops.object.mode_set(mode='OBJECT'); gr = {n: ctl.vertex_groups.new(name=n) for n in ('root', 'stick', 'throttle')}; A = {n: ctl.data.attributes[n].data for n in ('stick', 'throttle')}
    for v in ctl.data.vertices:
        s_, t_ = A['stick'][v.index].value, A['throttle'][v.index].value; s_ > 0 and gr['stick'].add([v.index], s_, 'REPLACE'); t_ > 0 and gr['throttle'].add([v.index], t_, 'REPLACE'); s_ + t_ < 1 and gr['root'].add([v.index], 1 - s_ - t_, 'REPLACE')
    ctl.parent = rig; ctl.modifiers.new('rig', 'ARMATURE').object = rig
    for o in (B0, ctl): [o.data.attributes.remove(o.data.attributes[n]) for n in ('stick', 'throttle') if n in o.data.attributes]
    # LOD1: 描画が重いときの簡略版。UV の境目を保って間引く
    for o, r in ((B0, 0.36), (ctl, 0.45)):
        c = obj(o.name[:-1] + '1', o.data.copy(), asm); c.data.name = c.name; m = c.modifiers.new('d', 'DECIMATE'); m.ratio = r; m.use_collapse_triangulate = True; only([c]); bpy.ops.object.modifier_apply(modifier='d')
        if o is ctl: [c.vertex_groups.new(name=g.name) for g in ctl.vertex_groups if g.name not in c.vertex_groups]; c.parent = rig; c.modifiers.new('rig', 'ARMATURE').object = rig
    for n in ('Body_LOD0', 'Controls_LOD0', 'Body_LOD1', 'Controls_LOD1'): o = bpy.data.objects['CKP_' + n]; print(n, '三角形', tris(o.data), '頂点', len(o.data.vertices))
    bpy.context.scene.unit_settings.system = 'METRIC'; bpy.context.preferences.filepaths.save_version = 0; bpy.ops.wm.save_as_mainfile(filepath=BLEND, compress=True); print(f'model {time.time() - t0:.0f}秒', os.path.getsize(BLEND) // 1024, 'KB')
# ---- 焼き付け -----------------------------------------------------------------
def gpu(spp):
    s = bpy.context.scene; s.render.engine = 'CYCLES'; s.cycles.samples = spp; s.cycles.use_adaptive_sampling = False; p = bpy.context.preferences.addons['cycles'].preferences
    try: p.compute_device_type = 'METAL'; p.get_devices(); [setattr(d, 'use', d.type == 'METAL') for d in p.devices]; s.cycles.device = 'GPU'
    except Exception as e: print('CPU で焼く', e)
def image(n, size, fl=False, srgb=False):
    if n in bpy.data.images: bpy.data.images.remove(bpy.data.images[n])
    i = bpy.data.images.new(n, size, size, alpha=False, float_buffer=fl); i.colorspace_settings.name = 'sRGB' if srgb else 'Non-Color'; return i
def target(img):
    for m in bpy.data.materials:
        if m.node_tree and 'BAKE' in m.node_tree.nodes: n = m.node_tree.nodes['BAKE']; n.image = img; [setattr(q, 'select', False) for q in m.node_tree.nodes]; n.select = True; m.node_tree.nodes.active = n
def px(i): a = np.empty(len(i.pixels), np.float32); i.pixels.foreach_get(a); return a.reshape(i.size[1], i.size[0], 4)
def half(a, k=2): h, w, c = a.shape; return a.reshape(h // k, k, w // k, k, c).mean((1, 3))
def store(n, a, q, srgb=False): # 値をそのまま webp に書く
    h, w = a.shape[:2]; b = np.ones((h, w, 4), np.float32); b[..., :a.shape[2]] = np.clip(a, 0, 1); i = bpy.data.images.new('out', w, h, alpha=False); i.colorspace_settings.name = 'sRGB' if srgb else 'Non-Color'; i.pixels.foreach_set(b.ravel()); i.update(); i.file_format = 'WEBP'; p = os.path.join(OUT, n + '.webp'); i.save(filepath=p, quality=q); bpy.data.images.remove(i); print(f'{n}.webp {w}px {os.path.getsize(p) // 1024} KB')
def keep(n, a): os.makedirs(TMP, exist_ok=True); np.save(os.path.join(TMP, n + '.npy'), a.astype(np.float32))
def load(*L): # 焼いた途中の結果。そろっていなければ None
    p = [os.path.join(TMP, n + '.npy') for n in L]; return [np.load(q) for q in p] if all(map(os.path.exists, p)) else None
def surface(*kinds): # kinds を指定すると、その種類だけ焼き直す
    t0 = time.time(); os.makedirs(OUT, exist_ok=True); gpu(16); s = bpy.context.scene; bk = s.render.bake; bk.use_selected_to_active = True; bk.cage_extrusion = 0.005; bk.max_ray_distance = 0.014; bk.margin = 12; bk.margin_type = 'EXTEND'; bk.use_clear = False
    pairs = [(bpy.data.objects[f'CKP_{n}_HI'], bpy.data.objects[f'CKP_{n}_LO']) for n in PARTS]; [setattr(lo.data.uv_layers, 'active', lo.data.uv_layers['UV0']) for _, lo in pairs]
    for kind, spp in (('BC', 24), ('ORM', 16), ('MASK', 8), ('N', 24), ('AO', 24)):
        if kinds and kind not in kinds: continue
        t = time.time(); s.cycles.samples = spp; img = image('T_CKP_' + kind, 3072, srgb=kind == 'BC'); target(img); route(None if kind == 'N' else kind)
        for hi, lo in pairs:
            for o in bpy.data.objects: o.hide_render = o not in (hi, lo) # 焼く組だけを送る
            only([hi, lo], lo); bpy.ops.object.bake(type='NORMAL' if kind == 'N' else 'EMIT')
        keep(kind, px(img)[..., :3]); print(f'{kind} {time.time() - t:.0f}秒', flush=True)
    R = load('BC', 'ORM', 'MASK', 'N', 'AO')
    if R: bc, orm, mask, n, ao = R; n = np.where(n[..., 2:] < 0.5, np.float32((0.5, 0.5, 1)), n); orm[..., 0] = ao[..., 0]; store('T_CKP_BC', bc, 88, True); store('T_CKP_N', n, 90); store('T_CKP_ORM', half(orm), 86); store('T_CKP_MASK', half(mask), 90)
    print(f'surface {time.time() - t0:.0f}秒', flush=True)

# ---- 光 ---------------------------------------------------------------------
# 系統ごとに明るさだけを焼き、色と強さは実行時に決める。赤=縁の下と覆いの裏の間接光  緑=計器と照準器の光  青=手元と足元の暖かい灯り  4 枚目=天蓋から入る空の明るさ
def lamp(n, p, d, size, power, group, spread=math.pi, up=(0, 0, 1)):
    l = bpy.data.lights.new('L_' + n, 'AREA'); l.shape = 'RECTANGLE'; l.size, l.size_y = size; l.energy = power; l.spread = spread; o = obj('L_' + n, l, coll('LIGHTS')); g3 = G.to_3x3(); z = -(g3 @ V(d)).normalized(); x = (g3 @ V(up)).normalized(); y = z.cross(x).normalized(); x = y.cross(z); o.matrix_world = T(g3 @ V(p)) @ Matrix((x, y, z)).transposed().to_4x4(); o['group'] = group; return o
def lamps():
    [bpy.data.objects.remove(o) for o in [*coll('LIGHTS').objects]]
    for s in (-1, 1):
        lamp(f'cove{s}', (s * 0.4295, -0.2155, 0.12), (s * 0.35, -1, 0), (1.45, 0.01), 0.55, 'cove'); lamp(f'spine{s}', (s * 0.1, 0.322, 0.02), (0, -1, 0), (0.34, 0.01), 0.05, 'cove')
        lamp(f'map{s}', (s * 0.425, -0.216, 0.30), (-s * 0.22, -1, -0.5), (0.016, 0.016), 0.16, 'warm', 1.5); lamp(f'aft{s}', (s * 0.36, 0.0, -0.5), (-s * 0.5, -0.5, 1), (0.05, 0.02), 0.05, 'warm', 1.9); lamp(f'foot{s}', (s * 0.2, -0.46, 0.8), (0, -1, -0.25), (0.1, 0.02), 0.22, 'warm', 2.2)
    lamp('bulk', (0, 0.11, -0.545), (0, -1, 0.15), (0.3, 0.006), 0.05, 'cove', up=(1, 0, 0))
    for i in range(7): u = (i + 0.5) / 7 * 0.9 + 0.05; a, b_, p = V(hood_at(u - 0.05, 0)), V(hood_at(u + 0.05, 0)), V(hood_at(u, 0)) + V((0, -0.005, 0.0095)); lamp(f'wash{i}', p, (0, -1, 0.42), (0.118, 0.008), 0.05, 'cove', 2.6, up=tuple(b_ - a))
    g3 = PANEL.to_3x3()
    for g, x in zip(('own', 'inst', 'tgt'), MFD_X): # 立体像。真ん中・左・右を別々に焼き、像が消えれば照り返しも消える
        l = bpy.data.lights.new('L_' + g, 'POINT'); l.energy = 0.42; l.shadow_soft_size = 0.045; o = obj('L_' + g, l, coll('LIGHTS')); o.location = G.to_3x3() @ (PANEL @ V((x, 0.004, 0.018))); o['group'] = g; lamp('lens_' + g, PANEL @ V((x, -0.080, 0.036)), g3 @ V((0, 1, 0)), (0.04, 0.04), 0.05, g, 1.6, up=(1, 0, 0))
    lamp('hud', (0, -0.172, 0.772), (0, 1, -0.05), (0.06, 0.06), 0.03, 'inst', 2.0, up=(1, 0, 0))
def shell(): # 機体の外板。縁より下へ外の光が漏れないようにする
    b = B(); q = lambda y: [(0.56, y, -0.82), (-0.56, y, -0.82), (-0.56, y, 1.06), (0.56, y, 1.06)]; b.add([*q(-1.06), *q(-0.226)], [(3, 2, 1, 0), *[(i, (i + 1) % 4, (i + 1) % 4 + 4, i + 4) for i in range(4)]], 'Rubber'); [b.hexa([(s * 0.546, -0.2, -0.82), (s * 0.57, -0.2, -0.82), (s * 0.57, -0.2, 1.06), (s * 0.546, -0.2, 1.06)], [(s * 0.546, -0.24, -0.82), (s * 0.57, -0.24, -0.82), (s * 0.57, -0.24, 1.06), (s * 0.546, -0.24, 1.06)], 'Rubber') for s in (-1, 1)]; b.add([(0.56, -0.226, 1.06), (-0.56, -0.226, 1.06), (-0.46, -0.24, 1.0), (0.46, -0.24, 1.0)], [(0, 1, 2, 3)], 'Rubber'); return obj('CKP_Shell', b.mesh('CKP_Shell'), coll('LIGHTS'))
def world(v):
    s = bpy.context.scene; w = bpy.data.worlds.get('sky') or bpy.data.worlds.new('sky'); s.world = w; w.use_nodes = True; bg = w.node_tree.nodes.get('Background') or w.node_tree.nodes.new('ShaderNodeBackground'); bg.inputs[0].default_value = (1, 1, 1, 1); bg.inputs[1].default_value = v
TINT = {'cove': (0.62, 0.80, 1.0), 'inst': (0.16, 0.72, 1.0), 'own': (0.16, 0.72, 1.0), 'tgt': (1.0, 0.36, 0.14), 'warm': (1.0, 0.56, 0.24)} # 下見の色。実行時は国の色などで決める
def stage(): # 灯りと外板を置き、組み立てた物だけを写す
    s = bpy.context.scene; lamps(); [bpy.data.objects.remove(o) for o in [*bpy.data.objects] if o.name.startswith('CKP_Shell')]; shell(); s.cycles.max_bounces = 6; s.cycles.diffuse_bounces = 5; s.cycles.caustics_reflective = s.cycles.caustics_refractive = False; s.cycles.sample_clamp_indirect = 4; route(None)
    A = {'CKP_Body_LOD0', 'CKP_Controls_LOD0'}
    for o in bpy.data.objects: o.hide_render = o.type == 'MESH' and o.name not in A and not o.name.startswith('CKP_Shell')
    return [o for o in bpy.data.objects if o.type == 'LIGHT']
def glow(k=1.0): # 光の帯・文字・画面を光らせる
    for m in bpy.data.materials:
        if m.name in ('M_Strip', 'M_Legend'): N = m.node_tree.nodes; e = N['EMI']; [m.node_tree.links.remove(l) for l in [*e.inputs[0].links]]; e.inputs[0].default_value = (0.6, 0.82, 1, 1) if m.name == 'M_Strip' else (1, 0.6, 0.25, 1); e.inputs[1].default_value = 5 * k if m.name == 'M_Strip' else 0.4 * k; m.node_tree.links.new(e.outputs[0], N['OUT'].inputs[0])
    for x, c in zip(MFD_X, ((0.16, 0.72, 1), (0.16, 0.72, 1), (1, 0.36, 0.14))):
        m = bpy.data.materials.new('scr'); m.use_nodes = True; N = m.node_tree.nodes; N.clear(); e = N.new('ShaderNodeEmission'); e.inputs[0].default_value = (*c, 1); e.inputs[1].default_value = 0.7 * k; o = N.new('ShaderNodeOutputMaterial'); m.node_tree.links.new(e.outputs[0], o.inputs[0]); b = B(); b.at(PANEL).rev((x, -0.045, 0.018), [(0.02, 0), (0.055, 0.03), (0.06, 0.055), (0.03, 0.09)], 'Strip', 16); o = obj('scr', b.mesh('scr'), coll('LIGHTS')); o.data.materials[0] = m
def light(spp='192', *groups): # groups を指定すると、その系統だけ焼き直す
    t0 = time.time(); os.makedirs(OUT, exist_ok=True); L = stage(); gpu(int(spp)); s = bpy.context.scene
    for m in bpy.data.materials: # 地金は拡散光を返さないので、明るさを測る間だけ塗装として扱う
        if m.node_tree and 'BSDF' in m.node_tree.nodes: i = m.node_tree.nodes['BSDF'].inputs['Metallic']; [m.node_tree.links.remove(l) for l in [*i.links]]; i.default_value = 0
    O = [bpy.data.objects['CKP_Body_LOD0'], bpy.data.objects['CKP_Controls_LOD0']]; [setattr(o.data.uv_layers, 'active', o.data.uv_layers['UV1']) for o in O]; bk = s.render.bake; bk.use_selected_to_active = False; bk.margin = 6; bk.margin_type = 'EXTEND'; bk.use_clear = False; bk.use_pass_direct = bk.use_pass_indirect = True; bk.use_pass_color = False
    for g in ('cove', 'inst', 'warm', 'sky', 'tgt', 'own'):
        if groups and g not in groups: continue
        t = time.time(); [setattr(o, 'hide_render', o['group'] != g) for o in L]; world(1.0 if g == 'sky' else 0.0); img = image('T_CKP_L_' + g, 1024, fl=True); target(img); only(O); bpy.ops.object.bake(type='DIFFUSE'); a = px(img)[..., 0]; keep('L_' + g, a); print(f'{g} {time.time() - t:.0f}秒 99% {np.percentile(a[a > 0], 99):.3f} 最大 {a.max():.2f}', flush=True)
    SC = {'cove': 3.0, 'inst': 2.0, 'warm': 2.0, 'sky': 1.0, 'tgt': 2.0, 'own': 2.0}; R = load(*['L_' + g for g in SC])
    if R: q = {g: np.sqrt(np.clip(a / SC[g], 0, 1)) for g, a in zip(SC, R)}; store('T_CKP_LM', np.stack([q['cove'], q['inst'], q['warm']], -1), 92); store('T_CKP_SKY', np.stack([q['sky'], q['tgt'], q['own']], -1), 90)
    print(f'light {time.time() - t0:.0f}秒', flush=True) # .blend には保存しない。灯りは毎回置き直す
def shot(cam, w, h, spp, p, fmt):
    s = bpy.context.scene; s.camera = cam; s.render.resolution_x, s.render.resolution_y = w, h; s.render.resolution_percentage = 100; gpu(spp); s.cycles.use_denoising = True; s.render.image_settings.file_format = fmt; s.render.filepath = p; bpy.ops.render.render(write_still=True)
def env(): # 映り込み: 操縦席の中ほどから見た全周。光の帯と画面が、金属や風防に映る
    stage(); glow(); world(0.02); cd = bpy.data.cameras.new('env'); cd.type = 'PANO'; cam = obj('env', cd, coll('LIGHTS')); cd.panorama_type = 'EQUIRECTANGULAR'; cd.clip_start = 0.01; cam.matrix_world = T(G.to_3x3() @ V((0, -0.08, 0.22))) @ Matrix.Rotation(math.pi / 2, 4, 'X'); p = os.path.join(bpy.app.tempdir, 'env.exr'); shot(cam, 1024, 512, 192, p, 'OPEN_EXR'); i = bpy.data.images.load(p); i.colorspace_settings.name = 'Non-Color'; e = px(i)[..., :3]; print('env 最大', e.max()); store('T_CKP_ENV', np.sqrt(np.clip(e / 6, 0, 1)), 90)
def labels(): # 文字の画像: 正面から平らに写す
    s = bpy.context.scene; [bpy.data.objects.remove(o) for o in [*bpy.data.objects]]; world(0.0); m = bpy.data.materials.new('ink'); m.use_nodes = True; N = m.node_tree.nodes; N.clear(); e = N.new('ShaderNodeEmission'); o = N.new('ShaderNodeOutputMaterial'); m.node_tree.links.new(e.outputs[0], o.inputs[0])
    for i, t in enumerate(s['words']): c = bpy.data.curves.new('t', 'FONT'); c.body = t; c.size = LE; c.space_character = 1.06; c.align_x = 'CENTER'; c.offset = 0.35; o = obj('t', c, s.collection); o.location = ((i % LC + 0.5) * LW / LC, -(i // LC + 0.5) * 32 - LE * 0.34, 0); c.materials.append(m)
    cd = bpy.data.cameras.new('c'); cd.type = 'ORTHO'; cd.ortho_scale = LW; cam = obj('c', cd, s.collection); cam.location = (LW / 2, -LH / 2, 50); s.view_settings.view_transform = 'Raw'; p = os.path.join(bpy.app.tempdir, 'l.exr'); shot(cam, LW, LH, 64, p, 'OPEN_EXR'); i = bpy.data.images.load(p); i.colorspace_settings.name = 'Non-Color'; store('T_CKP_LABEL', px(i)[..., :3], 90)
def look(name='front', spp='48', yaw='0', pitch='0', fov='62', sky='0.015'): # 光の配置を確かめる下見
    t0 = time.time(); L = stage(); glow(); world(float(sky)); [setattr(o.data, 'color', TINT[o['group']]) for o in L]; cd = bpy.data.cameras.new('look'); cam = obj('look', cd, coll('LIGHTS')); cd.sensor_fit = 'VERTICAL'; cd.angle = math.radians(float(fov)); cd.clip_start = 0.02; cam.matrix_world = Matrix.Rotation(math.pi + math.radians(float(yaw)), 4, 'Z') @ Matrix.Rotation(math.pi / 2 + math.radians(float(pitch)), 4, 'X'); s = bpy.context.scene; s.view_settings.view_transform = 'AgX'; s.view_settings.exposure = 1.6; os.makedirs(TMP, exist_ok=True); shot(cam, 960, 540, int(spp), os.path.join(TMP, f'look-{name}.png'), 'PNG'); print(f'look {time.time() - t0:.0f}秒', flush=True)
def quantize(p): # 頂点の値を整数に詰める (KHR_mesh_quantization)。位置は 32 ビットのまま
    b = open(p, 'rb').read(); n = int.from_bytes(b[12:16], 'little'); j = json.loads(b[20:20 + n]); raw = b[28 + n:]; out = bytearray(); views = []; done = {}; TY = {5121: np.uint8, 5123: np.uint16, 5125: np.uint32, 5126: np.float32}; NC = {'SCALAR': 1, 'VEC2': 2, 'VEC3': 3, 'VEC4': 4, 'MAT4': 16}
    use = {}
    for m in j['meshes']:
        for q in m['primitives']: [use.setdefault(i, k) for k, i in q['attributes'].items()]; use[q['indices']] = 'I'
    for i, a in enumerate(j['accessors']):
        v = j['bufferViews'][a['bufferView']]; c = NC[a['type']]; o = v.get('byteOffset', 0) + a.get('byteOffset', 0); x = np.frombuffer(raw, TY[a['componentType']], a['count'] * c, o).reshape(-1, c); k = use.get(i, ''); stride = None
        if k == 'NORMAL': x = np.pad(np.round(x * 32767), ((0, 0), (0, 1))).astype(np.int16); a['componentType'] = 5122; a['normalized'] = True; stride = 8; a.pop('min', 0); a.pop('max', 0)
        elif k == 'TANGENT': x = np.round(x * 127).astype(np.int8); a['componentType'] = 5120; a['normalized'] = True
        elif k.startswith('TEXCOORD'): x = np.round(np.clip(x, 0, 1) * 65535).astype(np.uint16); a['componentType'] = 5123; a['normalized'] = True
        elif k.startswith('WEIGHTS'): x = np.round(x * 255).astype(np.uint8); a['componentType'] = 5121; a['normalized'] = True
        d = x.tobytes(); out += b'\0' * (-len(out) % 4); w = {'buffer': 0, 'byteOffset': len(out), 'byteLength': len(d)}
        if stride: w['byteStride'] = stride
        if k: w['target'] = 34963 if k == 'I' else 34962
        views.append(w); out += d; a['bufferView'] = i; a.pop('byteOffset', 0)
    out += b'\0' * (-len(out) % 4); j['bufferViews'] = views; j['buffers'] = [{'byteLength': len(out)}]; j['extensionsUsed'] = j['extensionsRequired'] = ['KHR_mesh_quantization']; t = json.dumps(j, separators=(',', ':')).encode(); t += b' ' * (-len(t) % 4); u = lambda v: v.to_bytes(4, 'little'); open(p, 'wb').write(b'glTF' + u(2) + u(28 + len(t) + len(out)) + u(len(t)) + b'JSON' + t + u(len(out)) + b'BIN\0' + bytes(out)); print([(m['name'], j['accessors'][m['primitives'][0]['attributes']['POSITION']]['count'], sorted(m['primitives'][0]['attributes'])) for m in j['meshes']])
def export():
    os.makedirs(OUT, exist_ok=True); O = [o for o in bpy.data.objects if o.name.startswith('CKP_') and ('_LOD' in o.name or o.name in ('CKP_Rig', 'CKP_Labels'))]
    for o in O:
        if o.type == 'MESH': o.data.materials.clear(); o.data.uv_layers.active = o.data.uv_layers['UV0']; o.data.uv_layers['UV0'].active_render = True # 接線は UV0 に合わせる
    only(O); p = os.path.join(OUT, 'cockpit.glb'); bpy.ops.export_scene.gltf(filepath=p, export_format='GLB', use_selection=True, export_yup=True, export_apply=False, export_texcoords=True, export_normals=True, export_tangents=True, export_materials='NONE', export_skins=True, export_animations=False, export_morph=False, export_all_influences=False); quantize(p); print('cockpit.glb', os.path.getsize(p) // 1024, 'KB')
if __name__ == '__main__':
    a = sys.argv[sys.argv.index('--') + 1:] if '--' in sys.argv else ['model']
    globals()[a[0]](*a[1:])
