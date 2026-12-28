"""艦載戦闘機 / Blender 5.1。作業用の .blend とゲーム用の GLB を分ける。

blender -b --factory-startup -P art/fighter/fighter.py -- panels
blender -b --factory-startup -P art/fighter/fighter.py -- model
blender -b art/fighter/fighter.blend -P art/fighter/fighter.py -- export
blender -b --factory-startup -P art/fighter/fighter.py -- render lineup,plan,aft 2400
座標は cockpit.py と共通の m、左 X、上 Y、前 Z。Blender では前 -Y、上 Z。
"""
from math import sin, cos, tau, pi
from pathlib import Path
import sys
import bpy
import bmesh
from mathutils import Vector

HERE = Path(__file__).resolve().parent
ASSET = HERE.parents[1] / 'src/assets/fighter/fighter.glb'
BLEND = HERE / 'fighter.blend'
BODY, HOOD, FAR, POINTS, STUDIO = 'Airframe', 'Canopy', 'Distance', 'Sockets', 'Studio'
# 主推進器と姿勢補助器。軸の位置 x,y、ノズル端 z、半径
DRIVES = [(2.72, .32, -5.8, .685), (2.72, -.805, -5.40, .438)]
PAINT = {
    # 線形 RGB、粗さ、金属度、発光強度
    'Pearl': ((.645,.697,.705), .364,.045,0),
    'Mist': ((.375,.414,.468), .397,.145,0),
    'Slate': ((.093,.122,.166), .352,.245,0),
    'Night': ((.021,.032,.052), .412,.165,0),
    'Inset': ((.006,.008,.012), .63,.045,0),
    'Rim': ((.58,.625,.677), .217,.963,0),
    'Titanium': ((.253,.276,.308), .325,.934,0),
    'Brass': ((.721,.381,.137), .28,.929,0),
    'Faction': ((.66,.028,.018), .36,.06,0),
    'Visor': ((.004,.019,.034), .107,.29,0),
    'Ion': ((.015,.34,1.), .26,.12,2.4),
    'Core': ((.53,.935,1.), .24,.08,10),
    'Port': ((1.,.02,.004), .3,0,9),
    'Starboard': ((.014,1.,.38), .3,0,7),
    'Signal': ((.04,.65,1.), .28,0,5),
    'Ice': ((.54,.823,1.), .32,0,7),
    'Amber': ((1.,.21,.016), .4,0,6)
}
mat = {}

def xyz(p):
    return Vector((p[0], -p[2], p[1]))

def link(o, group):
    bpy.data.collections[group].objects.link(o)
    return o

def init():
    bpy.ops.wm.read_factory_settings(use_empty=True)
    sc = bpy.context.scene
    sc.unit_settings.system="METRIC"
    sc.unit_settings.scale_length=1
    sc.collection.children.link(bpy.data.collections.new(STUDIO))
    for name, (rgb, rough, metal, emission) in PAINT.items():
        m = mat[name] = bpy.data.materials.new(name)
        if not m.node_tree:
            m.use_nodes = True
        m.diffuse_color = (*rgb,1.)
        bs = next(n for n in m.node_tree.nodes if n.type == 'BSDF_PRINCIPLED')
        bs.inputs['Base Color'].default_value = (*rgb,1.)
        bs.inputs['Metallic'].default_value = metal
        bs.inputs['Roughness'].default_value = rough
        if emission:
            bs.inputs['Emission Color'].default_value = (*rgb,1.)
            bs.inputs['Emission Strength'].default_value = emission
        if name == 'Visor':
            bs.inputs['Coat Weight'].default_value = .8
            bs.inputs['Coat Roughness'].default_value = .085

def mesh(name, verts, faces, paint, bevel=0, group=BODY, smooth=False):
    data = bpy.data.meshes.new(name)
    data.from_pydata([xyz(v) for v in verts], [], faces)
    paints = [paint]*len(faces) if isinstance(paint, str) else paint
    slots = list(dict.fromkeys(paints))
    for p in slots:
        data.materials.append(mat[p])
    for face, p in zip(data.polygons, paints, strict=True):
        face.material_index = slots.index(p)
        face.use_smooth = smooth
    bm = bmesh.new()
    bm.from_mesh(data)
    bmesh.ops.recalc_face_normals(bm, faces=list(bm.faces))
    bm.to_mesh(data)
    bm.free()
    obj = link(bpy.data.objects.new(name, data), group)
    # 個別に回転や拡縮をしやすいように、各パーツの近くに原点を置く
    obj.location = sum((v.co for v in data.vertices), Vector()) / len(verts)
    for v in data.vertices:
        v.co -= obj.location
    data.update()
    if bevel:
        b = obj.modifiers.new('Edge break','BEVEL')
        b.width = bevel
        b.segments = 1
        b.angle_limit = .42
        b.harden_normals = True
        obj.modifiers.new('Panel normals','WEIGHTED_NORMAL').keep_sharp = True
    return obj

def loft(name, rings, paint, bevel=0, group=BODY, smooth=False):
    """断面をつなぐ。paint は単色、断面の辺ごとの色、または区間・辺から色を返す関数。"""
    n = len(rings[0])
    faces, colors = [], []
    for i in range(len(rings)-1):
        for j in range(n):
            a, b = i*n+j, i*n+(j+1)%n
            faces.append((a,b,b+n,a+n))
            colors.append(paint(i,j) if callable(paint) else paint if isinstance(paint,str) else paint[j])
    end = (len(rings)-1)*n
    faces.extend((list(range(n)), list(range(end,end+n))))
    colors.extend((colors[0],colors[-n]))
    ob=mesh(name, [p for r in rings for p in r], faces, colors, bevel, group, smooth)
    if name=='Cowl' and n>8:
        ob['profile']=n
    if n>=10 and name in ('Cowl','Convergent nozzle','Nozzle','Brake nozzle','Coil cannon',
                         'Retro jet','Radome','Reactor band','Rangefinder','Field coil'):
        ob['lathe']=n
    return ob

def slab(name, points, delta, paint, bevel=0, group=BODY):
    return loft(name, [points, [Vector(q)+Vector(delta) for q in points]], paint, bevel, group)

def box(name, center, size, paint, bevel=0, group=BODY):
    x,y,z = center
    w,h,l = [v/2 for v in size]
    return slab(name, [(x+a*w,y-h,z+b*l) for a,b in [(-1,-1),(1,-1),(1,1),(-1,1)]],
                (0,2*h,0), paint, bevel, group)

def section(profile, z, x, y, w, h):
    return [(x+a*w,y+b*h,z) for a,b in profile]

def circle(n):
    return [(cos((j+.5)*tau/n), sin((j+.5)*tau/n)) for j in range(n)]

def lathe(name, x, y, path, n=16, group=BODY):
    # 回転体の輪郭は (z, 半径, 次の輪までの材質) の列。凹面も同じメッシュで表す。
    return loft(name, [section(circle(n),z,x,y,r,r) for z,r,_ in path],
                lambda i,j: path[i][2], group=group)

def socket(name, p, radius):
    ob = link(bpy.data.objects.new(name,None), POINTS)
    ob.location = xyz(p)
    ob.empty_display_size = radius
    if name != "Eye":
        ob["power"] = round(radius / .685, 3)

def marking(name, points, normal, paint, group=BODY):
    """塗装と小さな開口。裏から見えない面は厚みを付けずに書き出す。"""
    ob = mesh(name, points, [list(range(len(points)))], paint, group=group)
    ob.data.update()
    if ob.data.polygons[0].normal.dot(xyz(normal)) < 0:
        ob.data.flip_normals()

# 胴体の稜線。断面ごとに半幅、天板の高さ、腹の深さを変える。
HULL = [(.44,1),(.86,.73),(1,.59),(.96,.41),(.64,.09),(.32,0),
        (-.32,0),(-.64,.09),(-.96,.41),(-1,.59),(-.86,.73),(-.44,1)]
STATIONS = [
    (6.2,.116,.018,-.185), (5.16,.425,.268,-.39), (3.36,.82,.56,-.535),
    (2.47,1.00,.675,-.60), (1.03,1.24,.694,-.695), (-1.50,1.58,.635,-.75),
    (-3.16,1.37,.51,-.635), (-4.63,.68,.305,-.44)
]

def hull_ring(z, w, top, floor):
    return section(HULL,z,0,floor,w,top-floor)

def station(z):
    for a,b in zip(STATIONS, STATIONS[1:]):
        if a[0] >= z >= b[0]:
            t = (z-a[0])/(b[0]-a[0])
            return [u+(v-u)*t for u,v in zip(a,b)]
    raise ValueError(z)

def fuselage():
    skin = ['Pearl','Mist','Slate','Night','Slate','Titanium','Slate','Night','Slate','Mist','Pearl','Pearl']
    # 装甲板の下を暗いフレームでつなぎ、合わせ目を残す
    loft('Pressure hull', [hull_ring(z,w*.986,t-.018,b+.018) for z,w,t,b in STATIONS[1:]], 'Night')
    cuts = [6.2,5.18,5.05,4.96,3.36,2.47,1.03,-1.5,-3.16,-4.63]
    for i,(a,b) in enumerate(zip(cuts,cuts[1:])):
        colors = {0:'Slate',1:'Faction',2:'Rim',8:'Mist'}.get(i,skin)
        rings = [hull_ring(*station(z)) for z in (a-(.009 if i else 0),b+.009)]
        loft('Chine %02d'%i,rings,colors,.014)
    # 機首上面の照準器と、左右の識別帯
    def deck(z,u):
        _,w,y,_=station(z)
        return (u*w*.44,y+.008,z)
    marking('Anti-glare', [deck(z,u) for z,u in [(4.52,-.16),(4.52,.16),(3.39,.86),(3.39,-.86)]],
            (0,1,0),'Night')
    for s in (-1,1):
        def cheek(z, f, i=0):
            r = hull_ring(*station(z))
            p = Vector(r[i]).lerp(Vector(r[i+1]), f)
            return (s*p.x,p.y+.009,p.z)
        for a,b in [(4.90,3.40),(3.32,2.51),(2.43,1.56)]:
            marking('Lance stripe',[cheek(a,.50),cheek(a,.62 if a>4 else .87),
                    cheek(b,.87),cheek(b,.50)],(s,1,0),'Faction')
        for j in range(4):
            z = 4.53-j*.115
            slab('Avionics vent', [cheek(z,.06),cheek(z-.055,.39),cheek(z-.117,.39),cheek(z-.06,.06)],
                 (0,-.018,0),'Night')
        # 風防の脇の射出警告と、その下の整備用ステンシル
        marking('Rescue triangle',[cheek(2.38,.10),cheek(2.02,.10),cheek(2.23,.415)],(s,1,0),'Brass')
        for j in range(3):
            a=.13+j*.098
            marking('Service stencil',[cheek(1.95,a),cheek(1.61+j*.046,a),
                    cheek(1.61+j*.046,a+.046),cheek(1.95,a+.046)],(s,1,0),'Slate')
        # 両側の折れた装甲
        loft('Cheek armour', [section([(.2,1),(1,.18),(.52,-.67),(-.75,-1),(-1,.72)],
            z,s*x,y,s*w,h) for z,x,y,w,h in [(3.28,.735,.06,.084,.085),(2.4,.86,-.008,.255,.236),
            (1.22,1.08,-.045,.292,.3),(-.72,1.22,-.09,.34,.33)]],
            ['Mist','Slate','Night','Slate','Pearl'],.025)
        for j in range(3):
            z=2.16-.185*j
            x=.86+(2.4-z)*.186
            slab('Side louvre', [(s*(x+.10),.22,z),(s*(x+.27),.05,z+.08),
                 (s*(x+.29),.05,z-.01),(s*(x+.12),.22,z-.09)],(0,-.08,0),'Night')
    loft('Ventral keel', [section([(-1,.85),(1,.85),(.78,-.55),(.45,-1),(-.45,-1),(-.78,-.55)],
          z,0,y,w,h) for z,w,y,h in [(4.36,.16,-.37,.085),(2.3,.41,-.52,.26),
          (-1.64,.65,-.59,.36),(-3.78,.4,-.38,.18)]], 'Slate',.03)
    lathe('Rangefinder',0,-.458,[(4.33,.133,'Titanium'),(4.61,.095,'Night'),(4.65,.058,'Signal'),(4.66,.044,None)],12)
    # 駐機時の固定具と腹側の整備ハッチ
    for s in (-1,1):
        for a,b in [(1.68,.32),(.27,-1.45)]:
            for inset,paint in [(0,'Night'),(.028,'Titanium')]:
                panel=[(s*u,-.888+.043*z-inset*.5,z) for z,u in
                       [(a-inset,.021+inset),(a-.14-inset,.17-inset),
                        (b+inset,.19-inset),(b+inset,.021+inset)]]
                slab('Docking hatch',panel,(0,.07,0),paint)
        box('Keel lock',(s*.107,-.921,-.26),(.069,.056,.38),'Brass',.01)
    socket('Eye',(0,.92,1.6),.07)

# 天蓋は内装と二重に表示しないため、独立したコレクションに置く
BOW = [(1,0),(.97,.27),(.82,.65),(.56,.91),(.25,1),(-.25,1),(-.56,.91),
       (-.82,.65),(-.97,.27),(-1,0)]
GLASS = [(3.55,.182,.48,.566),(3.21,.398,.542,.816),(2.12,.626,.632,1.326),
         (1.57,.672,.648,1.425),(.75,.677,.646,1.375),(.29,.585,.628,1.231)]
def bow(st,extra=0):
    z,w,y,t=st
    return section(BOW,z,0,y,w+extra,t-y+extra)

def canopy():
    loft('Windshield', [bow(st) for st in GLASS], 'Visor', group=HOOD, smooth=True)
    for j,width in [(2,.073),(4,.125)]:
        z,w,y,t=GLASS[j]
        loft('Canopy hoop', [bow((z+u*width,w,y,t),h) for u,h in
             [(1,0),(.66,.03),(.35,.046),(-.35,.046),(-.66,.03),(-1,0)]],
             lambda i,k: ['Inset','Titanium','Pearl','Titanium','Inset'][i], group=HOOD)
    for s in (-1,1):
        for j in range(len(GLASS)-1):
            frame = [(s*(w+.025),y+.054,z) for z,w,y,t in GLASS[j:j+2]]
            slab('Window sill', [*frame,*[(x,y-.12,z) for x,y,z in reversed(frame)]],
                 (-s*.11,0,0),'Night',.012,HOOD)
        # 風防の左右の押さえ金
        rail = []
        for st in GLASS[:3]:
            x,y,z=bow(st,.014)[2]
            rail.append((s*x,y,z))
        for a,b in zip(rail,rail[1:]):
            slab('Windscreen pillar',[a,b,(b[0]-s*.064,b[1]+.064,b[2]),(a[0]-s*.04,a[1]+.043,a[2])],
                 (0,-.055,0),'Titanium',.008,HOOD)
    loft('Turtledeck',[bow(st) for st in [(.66,.72,.53,1.386),(.18,.69,.52,1.336),
         (-1.82,.50,.455,.995),(-3.93,.27,.358,.54)]], 'Mist',.022,HOOD)
    loft('Dorsal stripe',[section([(-1,0),(-.86,1),(.86,1),(1,0)],z,0,y,w,.055)
         for z,y,w in [(.48,1.358,.245),(.2,1.317,.236),(-1.82,.967,.17),(-3.78,.55,.068)]],
         'Slate',.012,HOOD)
    def spine(z,d):
        return (d*(.168+.030*z),1.347+.173*z,z)
    marking('Dorsal cooling', [spine(z,d) for z,d in [(.18,-1),(.18,1),(-1.75,1),(-1.75,-1)]],
            (0,1,0),'Inset',HOOD)
    for i in range(8):
        z=.076-i*.22
        q=[spine(z+dz,d) for dz,d in [(0,-1),(0,1),(-.075,1),(-.075,-1)]]
        slab('Spine vent',[Vector(p)+Vector((0,.025,0)) for p in q],(0,-.073,.024),'Titanium',0,HOOD)

def shoulders(s, group=BODY):
    # 前縁を大きく後退させた短い支持部。後端にはエンジンとの間に切り欠きを残す
    def frame(u, v, lift):
        return (s*(.78+1.66*u), .17-.21*u+(.38-.19*u)*lift,
                (1.85-2.74*u)*(1-v)+(-3.52+.47*u)*v)
    def tile(u0,u1,v0,v1,h=1):
        return [frame(u0,v0,h),frame(u1,v0,h),frame(u1,v1,h),frame(u0,v1,h)]
    loft('Thrust bridge',[tile(0,1,0,1,-1.25),tile(0,1,0,1,.85)],'Slate',group=group)
    def fin(t, v, d):
        fore, aft = -1.53-2.67*t, -4.23-.61*t
        return (s*(1.02+1.01*t+d*(.105-.064*t)), .31+1.46*t, fore+(aft-fore)*v)
    def vane(t0,t1,v0,v1,color):
        loft('Canted stabilizer', [[fin(t0,v0,d),fin(t1,v0,d),fin(t1,v1,d),fin(t0,v1,d)]
              for d in (-1,1)],color,.012 if group == BODY else 0,group)
    if group == FAR:
        vane(0,1,0,1,'Mist')
        return
    for u0,u1,v0,v1,p in [(0,1,0,.113,'Mist'),(.006,.67,.122,.72,'Pearl'),
                          (.683,1,.123,.72,'Mist'),(0,1,.733,.951,'Slate')]:
        slab('Shoulder fairing',tile(u0,u1,v0,v1),(0,-.22,0),p,.019)
    # 斜めの放熱スリットと整備蓋
    for j in range(6):
        a=.299+j*.066
        slab('Heat exchanger',tile(.44,.626,a,a+.039,1.037),(0,-.033,0),'Inset')
    slab('Leading flash',tile(.13,.85,.039,.067,1.034),(0,-.027,0),'Faction')
    slab('Spar cap',tile(.372,.414,.15,.7,1.054),(0,-.065,0),'Mist',.008)
    vane(0,.77,0,1,'Slate')
    vane(.77,.81,0,1,'Pearl')
    vane(.81,.971,0,1,'Faction')
    vane(.971,1,0,1,'Night')
    for d in (-1,1):
        for pts,p in [([(.1,.036),(.755,.056),(.755,.79),(.18,.705)],'Mist'),
                      ([(.12,.07),(.75,.09),(.75,.20),(.12,.156)],'Pearl'),
                      ([(.19,.766),(.725,.86),(.72,.946),(.19,.944)],'Night')]:
            q = [fin(t,v,d*(1.17 if p=='Pearl' else 1.08)) for t,v in pts]
            marking('Fin skin',q,(s*d,0,0),p)
        # 部隊章。傾いた面の実寸から二本の矢印を作る
        for h,color in [(.0,'Night'),(.175,'Faction')]:
            pts = [(.455,.225+h),(.599,.345+h),(.599,.44+h),(.455,.327+h),(.31,.44+h),(.31,.345+h)]
            marking('Pursuit chevron',[fin(t,v,d*1.25) for t,v in pts],(s*d,0,0),color)
    # 支持部の下に砲身を半埋め込み
    x = s*1.57
    loft('Gun housing',[section([(-.63,1),(.63,1),(1,0),(.58,-1),(-.58,-1),(-1,0)],z,x,y,w,h)
          for z,y,w,h in [(1.19,-.215,.174,.178),(.26,-.205,.278,.289),(-2.55,-.12,.233,.18)]],
          'Slate',.021)
    lathe('Coil cannon',x,-.215,[(.81,.15,'Night'),(1.4,.15,'Rim'),(1.48,.154,'Titanium'),
         (1.52,.086,'Night'),(2.20,.081,'Brass'),(2.27,.084,'Titanium'),(2.31,.094,'Night'),
         (2.65,.094,'Rim'),(2.68,.075,'Inset'),(2.68,.05,'Inset'),(2.61,.05,None)],10)
    box('Gun carriage',(s*1.56,-.12,.28),(.22,.25,.92),'Night',.03)

def stern():
    loft('Tail socket',[section(HULL,z,0,-.436,w,h) for z,w,h in
         [(-4.32,.775,.767),(-4.71,.71,.754),(-4.94,.59,.625)]],'Slate',.026)
    box('Aft inset',(0,-.089,-4.936),(.888,.384,.082),'Inset',.045)
    for s in (-1,1):
        for j in range(3):
            box('Heat sink',(s*.209,.01-j*.091,-4.987),(.342,.037,.039),
                'Amber' if j==0 else 'Titanium')
        # 胴体の折れ線に沿って並べる放熱口
        def rad(z,t,h=.018):
            ring=hull_ring(*station(z))
            x,y,_=Vector(ring[0]).lerp(Vector(ring[1]),t)
            return (s*x,y+h,z)
        for a,b in [(-2.19,-3.15),(-3.16,-4.05)]:
            marking('Heat well',[rad(a,.035),rad(a,.59),rad(b,.59),rad(b,.035)],(0,1,0),'Inset')
            for j in range(4):
                z=a+(b-a)*(.10+j*.225)
                slab('Rear louvre',[rad(z,.07,.05),rad(z,.54,.05),rad(z-.08,.54,.032),rad(z-.08,.07,.032)],
                     (0,-.065,0),'Titanium')
        fin=[(s*x,y,z) for x,y,z in [(.48,-.39,-1.85),(.88,-1.06,-3.6),(.93,-1.09,-4.17),(.41,-.32,-3.82)]]
        slab('Ventral strake',fin,(s*.094,0,0),'Mist',.017)

# ポッド断面。上側は太い主機、下側は小型の補助器
POD = [(.52,1),(.87,.83),(1,.53),(1,-.21),(.76,-.82),(.46,-1),
       (-.46,-1),(-.76,-.82),(-1,-.21),(-1,.53),(-.87,.83),(-.52,1)]
POD_SECTIONS = [(.59,.649,1.022),(.32,.736,1.083),(-.47,.812,1.145),
                (-2.86,.836,1.16),(-4.08,.8,1.116),(-4.61,.717,1.053)]
def pod_ring(s,z,pad=0):
    for (a,w,h),(b,v,k) in zip(POD_SECTIONS,POD_SECTIONS[1:]):
        if a>=z>=b:
            t=(z-a)/(b-a)
            return section(POD,z,s*2.72,-.095,s*(w+(v-w)*t+pad),h+(k-h)*t+pad)
    raise ValueError(z)

def pod(s):
    x=s*2.72
    loft('Pod core',[pod_ring(s,z,-.024) for z,w,h in POD_SECTIONS], 'Night')
    skin=['Pearl','Mist','Slate','Night','Slate','Mist','Slate','Night','Slate','Mist','Pearl','Pearl']
    plates = [(.59,'Slate'),(.46,'Mist'),(.32,skin),(-.47,'Faction'),(-.827,'Pearl'),
              (-.917,'Faction'),(-1.02,skin),(-2.86,'Slate'),(-3.10,skin),(-4.08,'Night'),(-4.33,'Titanium'),(-4.61,None)]
    for (a,p),(b,_) in zip(plates,plates[1:]):
        loft('Ceramic shroud',[pod_ring(s,a-.009),pod_ring(s,b+.009)],p,.016)
    # 側面の開口部を覆う面とその縁。装甲と同じ断面から位置を取る
    def patch(name,j,uv,p,pad=.023,depth=.055):
        def point(z,f):
            ring = pod_ring(s,z,pad)
            return Vector(ring[j]).lerp(Vector(ring[(j+1)%len(ring)]),f)
        delta = (0,-depth,0) if j==11 else (-s*depth,0,0)
        slab(name,[point(*q) for q in uv],delta,p)
    def hatch(j,a,b,f,g,p,pad=.023):
        patch('Hull inlay',j,[(a,f),(b,f),(b,g),(a,g)],p,pad)
    patch('Inset service cover',2,[(-1.09,.094),(-2.45,.094),(-2.76,.41),(-2.76,.885),(-1.28,.885),(-1.09,.63)],'Mist')
    patch('Service cover',2,[(-1.14,.15),(-2.43,.15),(-2.7,.44),(-2.7,.835),(-1.32,.835),(-1.14,.6)],'Pearl',.034)
    # 07 は飛行隊の識別番号。左右とも外側から正しく読める向きにする
    def number(u,v):
        z=-1.765-s*(u-.5)*.676
        ring=pod_ring(s,z,.046)
        return Vector(ring[2]).lerp(Vector(ring[3]),.27+v*.434)
    for stroke in [
        [(0,.18),(.091,0),(.34,0),(.43,.18),(.43,.46),(.32,.46),(.32,.213),(.11,.213),(.11,.46),(0,.46)],
        [(0,.54),(.11,.54),(.11,.787),(.32,.787),(.32,.54),(.43,.54),(.43,.82),(.34,1),(.091,1),(0,.82)],
        [(.51,0),(1,0),(1,.19),(.703,1),(.564,1),(.863,.213),(.51,.213)]
    ]:
        marking('Squadron 07',[number(u,v) for u,v in stroke],(s,0,0),'Night')
    hatch(3,-1.21,-2.71,.22,.83,'Slate',.015)
    hatch(3,-1.26,-2.66,.254,.79,'Night',.027)
    for j in range(3):
        hatch(3,-1.41,-1.84+.074*j,.36+.117*j,.407+.117*j,'Mist',.041)
    for a in (-1.21,-2.73):
        hatch(0,a,a-.051,.14,.89,'Titanium',.013)
    # 上面のパネル境界と点検ピン
    for f in (.061,.911):
        hatch(11,-1.062,-2.83,f,f+.019,'Slate',.012)
        for a in (-1.12,-1.91,-2.72):
            hatch(11,a,a-.062,f-.027,f+.054,'Titanium',.017)
    for j in range(3):
        a=.177-.14*j
        patch('Warning slash',11,[(a,.301),(a-.073,.301),(a-.222,.699),(a-.149,.699)],'Slate',.012)
    for j in range(4):
        a=-2.23-j*.105
        patch('Service slit',2,[(a,.28),(a-.063,.28),(a-.19,.69),(a-.13,.69)],'Slate',.045)
    hatch(2,-3.2,-4.0,.06,.93,'Inset')
    for j in range(5):
        a=-3.27-j*.14
        hatch(2,a,a-.052,.127,.843,'Titanium',.05)
    hatch(2,.25,-.367,.31,.62,'Night',.033)
    hatch(2,.11,-.286,.38,.55,'Port' if s>0 else 'Starboard',.054)
    hatch(11,-1.26,-2.65,.21,.79,'Mist',.016)
    hatch(11,-1.29,-2.62,.24,.76,'Slate',.025)
    for i in range(7):
        a=-1.38-i*.17
        hatch(11,a,a-.11,.278,.722,'Inset',.034)
        hatch(11,a,a-.031,.278,.722,'Rim',.046)
    hatch(11,-3.15,-4.012,.03,.22,'Faction')
    hatch(11,-3.15,-4.012,.78,.97,'Faction')
    hatch(11,-3.23,-3.73,.445,.555,'Slate')
    hatch(11,-3.32,-3.67,.481,.519,'Amber',.035)
    # 前面の逆噴射口。中央のセンサーを一段引っ込める
    for y,r in [(.302,.536),(-.647,.349)]:
        path=[(.547,1,'Night'),(.70,1,'Rim'),(.772,.927,'Mist'),(.772,.815,'Inset'),
              (.627,.787,'Titanium'),(.65,.624,'Rim'),(.704,.557,'Night'),(.717,.491,'Slate'),
              (.717,.267,'Inset'),(.692,.199,'Signal'),(.705,.122,None)]
        lathe('Retro jet',x,y,[(z,r*f,p) for z,f,p in path],20)
        box('Optical bridge',(x,y,.734),(r*1.196,r*.20,.06),'Night',.018)
        box('Sensor slit',(x,y,.77),(r*.75,r*.068,.02),'Signal')
        for j in range(4):
            a=(j+.5)*pi/2
            xx,yy=x+r*.862*cos(a),y+r*.862*sin(a)
            lathe('Collar stud',xx,yy,[(.766,r*.052,'Night'),(.783,r*.043,None)],6)
    for i in (-1,1):
        box('Pod latch',(x+i*.32,-.253,.618),(.21,.08,.085),'Brass',.008)
    for i,(xx,y,z,r) in enumerate(DRIVES):
        exhaust(s*xx,y,z,r,i)

def exhaust(x,y,z,r,i):
    socket(('Main' if not i else 'Vernier')+('.L' if x>0 else '.R'),(x,y,z),r)
    # 黒い耐熱材、ノズルの絞り、内側の二重の発光環
    path=[(-4.16,r*.96,'Slate'),(z+.75,r*1.04,'Night'),(z+.58,r*1.02,'Brass'),(z+.518,r*1.046,'Rim'),
          (z+.453,r*1.05,'Night'),(z+.09,r*.92,'Titanium'),(z,r*.91,'Rim'),(z,r*.80,'Night'),
          (z+.18,r*.74,'Ion'),(z+.21,r*.64,'Slate'),(z+.30,r*.59,'Ion'),(z+.33,r*.50,'Core'),(z+.353,r*.33,None)]
    lathe('Convergent nozzle',x,y,path,24 if not i else 16)
    for j in range(12):
        def edge(a,rad,d):
            phi = (j+a)*tau/12
            return (x+r*rad*cos(phi),y+r*rad*sin(phi),z+d)
        loft('Vector petal',[[edge(a,f,d) for a,f in [(-.45,b),(.45,b),(.415,b+.086),(-.415,b+.086)]]
             for d,b in [(.445,.99),(.056,.89)]], ['Night','Slate','Titanium' if j%3 else 'Mist','Slate'])

def distance_model():
    # 画面で数十 px の機体。輪郭を決める断面と発光部以外を省く
    hexagon = [(-.5,1),(.5,1),(1,0),(.5,-1),(-.5,-1),(-1,0)]
    loft('Hull proxy',[section(hexagon,z,0,(t+b)/2,w,(t-b)/2)
         for z,w,t,b in STATIONS[::3]+[STATIONS[-1]]],'Pearl',group=FAR)
    loft('Glass proxy',[section(hexagon,z,0,.65,w,h) for z,w,h in
         [(3.54,.23,.11),(1.54,.68,.78),(.07,.58,.54)]],'Visor',group=FAR)
    for s in (-1,1):
        shoulders(s,FAR)
        loft('Pod proxy',[section(hexagon,z,s*2.72,-.076,w,h) for z,w,h in
            [(.73,.64,1.04),(-.41,.83,1.16),(-1.03,.83,1.16),(-4.48,.74,1.08),(-5.75,.612,.91)]],
            lambda i,j: ['Mist','Faction','Pearl','Slate'][i],group=FAR)
        for x,y,z,r in DRIVES:
            marking('Jet proxy',section(circle(6),-5.8,s*x,y,r*.66,r*.66),(0,0,-1),'Ion',FAR)

def studio():
    sc=bpy.context.scene
    sc.world=bpy.data.worlds.new('Indigo')
    if not sc.world.node_tree:
        sc.world.use_nodes=True
    bg=next(n for n in sc.world.node_tree.nodes if n.type=='BACKGROUND')
    bg.inputs[0].default_value=(.097,.136,.22,1)
    bg.inputs[1].default_value=.38
    # カメラの背景だけを深い紺色のグラデーションにする
    world=sc.world.node_tree
    new,wire=world.nodes.new,world.links.new
    output=next(n for n in world.nodes if n.type=='OUTPUT_WORLD')
    mix,ray=new('ShaderNodeMixShader'),new('ShaderNodeLightPath')
    backdrop,coords=new('ShaderNodeBackground'),new('ShaderNodeTexCoord')
    dist,colors=new('ShaderNodeVectorMath'),new('ShaderNodeValToRGB')
    dist.operation='DISTANCE'
    dist.inputs[1].default_value=(.29,1.1,0.)
    ramp=colors.color_ramp
    ramp.elements[0].color=(.039,.064,.096,1)
    ramp.elements[1].color=(.002,.004,.009,1)
    ramp.interpolation='EASE'
    wire(coords.outputs['Window'],dist.inputs[0])
    wire(dist.outputs['Value'],colors.inputs[0])
    wire(colors.outputs[0],backdrop.inputs[0])
    wire(ray.outputs['Is Camera Ray'],mix.inputs[0])
    wire(bg.outputs[0],mix.inputs[1])
    wire(backdrop.outputs[0],mix.inputs[2])
    wire(mix.outputs[0],output.inputs[0])
    for i,n in enumerate((coords,dist,colors,backdrop,ray,bg,mix,output)):
        n.location=((-1200+i*235) if i<4 else (-260 if i<6 else (i-6)*235),-300 if i<4 else (490 if i==4 else 0))
    for name,loc,energy,color,size,height in [
        ('Key  •  Porcelain',(6,9,6),1470,(1,.894,.76),5.8,3.2),
        ('Rim  •  Horizon',(-6,3,-6),2120,(.33,.63,1),7.5,.67),
        ('Glass  •  Strip',(-6,5,7),835,(.74,.885,1),7,.49),
        ('Gold  •  Engine',(4,1.8,-10),1370,(1,.47,.21),4,.91),
        ('Fill  •  Deck',(3,-5,3),174,(.34,.59,.98),6,3)]:
        lamp=bpy.data.lights.new(name,'AREA')
        lamp.shape='RECTANGLE'
        lamp.size,lamp.size_y,lamp.energy,lamp.color=size,height,energy,color
        ob=link(bpy.data.objects.new(name,lamp),STUDIO)
        ob.location=xyz(loc)
        ob.rotation_euler=(-ob.location).to_track_quat('-Z','Y').to_euler()
    sc.render.engine='CYCLES'
    sc.view_settings.look='AgX - Medium High Contrast'
    sc.cycles.samples=16
    sc.cycles.use_denoising=True
    sc.cycles.max_bounces=4
    sc.render.resolution_percentage=100
    sc.render.image_settings.file_format='PNG'
    sc.camera=link(bpy.data.objects.new('Presentation',bpy.data.cameras.new('Lens')),STUDIO)
    # 起動直後から材質の区別と全体像が分かる作業ビュー
    for area in bpy.context.screen.areas:
        if area.type=='VIEW_3D':
            v=area.spaces.active
            v.overlay.show_overlays=False
            v.shading.color_type='MATERIAL'
            v.shading.show_cavity=True
            v.shading.show_shadows=True
    bpy.data.collections[STUDIO].hide_viewport=True

def bastion():
    # 帝国の機体。左右に上下二段の推進ポッドを持つ。
    fuselage()
    canopy()
    stern()
    organize('Fuselage')
    for s in (-1,1):
        side='L' if s>0 else 'R'
        shoulders(s)
        organize('Pylon.'+side)
        pod(s)
        organize('Drive.'+side)
    distance_model()

def organize(title):
    body=bpy.data.collections[BODY]
    sub=bpy.data.collections.new(title)
    body.children.link(sub)
    for ob in list(body.objects):
        sub.objects.link(ob)
        body.objects.unlink(ob)

if __name__=='__main__':
    sys.dont_write_bytecode=True
    sys.path.insert(0,str(HERE))
    import fleet
    fleet.main(sys.argv[sys.argv.index('--')+1:])
