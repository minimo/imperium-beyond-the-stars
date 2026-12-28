"""各国の艦艇と同じ style で外装を作る。詳細形と簡略形は同じ断面・翼端・推進軸を使う。"""
from math import tau, sin, cos
from mathutils import Vector
from fighter import (BODY, FAR, HOOD, box, circle, lathe, loft, marking, organize,
                     section, slab, socket)

SIDES = (-1, 1)
HEX = [(-.48,1),(.48,1),(1,0),(.48,-1),(-.48,-1),(-1,0)]
ARMOR = [(-.46,1),(.46,1),(.88,.51),(1,.12),(.90,-.46),(.51,-1),
         (-.51,-1),(-.90,-.46),(-1,.12),(-.88,.51)]
RECT = [(-.74,1),(.74,1),(1,.66),(1,-.66),(.74,-1),(-.74,-1),(-1,-.66),(-1,.66)]

def interpolate(rows, z):
    for a,b in zip(rows,rows[1:]):
        if a[0]>=z>=b[0]:
            t=(a[0]-z)/(a[0]-b[0])
            return [u+(v-u)*t for u,v in zip(a,b)]
    raise ValueError(f'{z} outside {rows[0][0]} .. {rows[-1][0]}')

def hull(group, stations, paint, shape=ARMOR, hood='Bubble', stripe=True):
    """胴体の断面 (前後位置, 半幅, 天板, 底板)。前部の計器台と目の位置は全機共通。"""
    low = group==FAR
    profile = HEX if low else shape
    def ring(row, pad=0):
        z,w,t,b=row
        return section(profile,z,0,(t+b)*.5,w+pad,(t-b)*.5+pad)
    def skin(i,j):
        if i==0:
            return 'Night' if paint!='Night' else 'Mist'
        if j==0 or j==1 or j==len(profile)-1:
            return paint
        return 'Slate' if j in (2,len(profile)-2) else 'Night'
    loft('Keel',[ring(row) for row in stations],skin,0 if low else .024,group)
    if low:
        loft('Hood',[section(HEX,z,0,.62,w,h) for z,w,h in
              [(3.39,.21,.1),(1.67,.69,.82),(.23,.68,.54)]],'Visor',group=FAR)
        return
    socket('Eye',(0,.92,1.6),.08)
    canopy(hood,paint)
    # 断面間を補間し、識別塗装・細い継ぎ目を外板の傾きに合わせる
    def band(z,w,p):
        loft('Hull band',[ring(interpolate(stations,d),.012) for d in (z+w,z)],p)
    for z,_,_,_ in stations[1:-1]:
        band(z,.022,'Titanium')
    if stripe:
        band(stations[1][0]-.20,.14,'Faction')
    def deck(z,u):
        _,w,h,_=interpolate(stations,z)
        return (u*w,h+.012,z)
    a=stations[1][0]-.193
    if a>3.92:
        marking('Glare shield',[deck(z,u) for z,u in
                [(a,-.064),(a,.064),(3.39,.264),(3.39,-.264)]],(0,1,0),'Night')
    for s in SIDES:
        for a,b in zip(stations[1:],stations[2:]):
            u,v=a[0]-.042,b[0]+.042
            if u<2.2 or u<v:
                continue
            marking('Chine flash',[deck(z,s*x) for z,x in [(u,.28),(u,.39),(v,.41),(v,.27)]],
                    (0,1,0),'Faction' if stripe else 'Rim')
        for i in range(3):
            z=stations[1][0]-.35-i*.111
            marking('Pressure vent',[deck(a,s*b) for a,b in
                    [(z,.057),(z,.212),(z-.062,.212),(z-.062,.057)]],(0,1,0),'Inset')
        def flank(z,t):
            q=ring(interpolate(stations,z),.017)
            p=Vector(q[1]).lerp(Vector(q[2]),t)
            return (s*p.x,p.y,p.z)
        # キャノピー横の警告マークと小さな冷却スリット
        marking('Escape triangle',[flank(2.658,.82),flank(2.434,.27),flank(2.209,.82)],(s,1,0),'Brass')
        for i in range(4):
            z=2.002-i*.156
            marking('Side inlet',[flank(z,.23),flank(z-.119,.826),
                    flank(z-.211,.826),flank(z-.095,.23)],(s,1,0),'Inset')
    box('Keel hatch',(0,-.56,.12),(.68,.32,3.48),'Slate',.064)
    organize('Spine')

def canopy(kind, paint):
    arc=[(1,0),(.96,.37),(.72,.79),(.36,1),(-.36,1),(-.72,.79),(-.96,.37),(-1,0)]
    if kind=='Armored':
        arc=[(1,0),(.90,.55),(.51,1),(-.51,1),(-.90,.55),(-1,0)]
    if kind=='Panorama':
        arc=[(cos(tau*j/24),sin(tau*j/24)) for j in range(13)]
    rows=[(3.50,.21,.40,.56),(3.06,.448,.51,.90),(2.11,.626,.581,1.346),
          (1.57,.678,.59,1.465),(.75,.693,.59,1.39),(.26,.59,.49,1.17)]
    def bow(row,r=0):
        z,w,y,t=row
        return section(arc,z,0,y,w+r,t-y+r)
    loft('Cockpit glass',[bow(st) for st in rows],'Visor',group=HOOD,smooth=kind!='Armored')
    for i in ([2,4] if kind!='Panorama' else [4]):
        z,w,y,t=rows[i]
        loft('Roll frame',[bow((z+d,w,y,t),h) for d,h in [(.082,.0),(.041,.046),(-.034,.046),(-.077,.01)]],
             lambda j,k: 'Mist' if j==1 else 'Night',group=HOOD)
    for s in SIDES:
        sill=[(s*(w+.039),y+.111,z) for z,w,y,t in rows]
        loft('Sill',[[(x,y,z),(x-s*.118,y,z),(x-s*.118,y-.15,z),(x,y-.15,z)] for x,y,z in sill],
             'Night',.012,HOOD)
    loft('Dorsal spine',[bow(row) for row in [(.674,.716,.47,1.4),(.06,.71,.37,1.28),
          (-1.58,.52,.26,.99),(-3.78,.24,.16,.49)]],paint,.018,HOOD,kind=='Panorama')
    for s in SIDES:
        slab('Spine rail',[(s*x,y,z) for x,y,z in [(.38,1.132,.016),(.49,1.041,.016),
             (.33,.757,-1.625),(.237,.936,-1.625)]],(0,-.14,0),'Titanium',.012,HOOD)
    for i in range(6):
        z=-.19-i*.245
        box('Spinal vent',(0,1.275+.174*z,z),(.44-.035*i,.07,.122),'Night',0,HOOD)

def wing(group, s, rows, paint, stripe=1, lamp=True, smooth=False):
    """翼断面の列 (片側の距離, 上下, 前縁, 後縁, 厚みの半分)。ねじり・上下折れも可。"""
    low=group==FAR
    profile=[(0,0),(.21,1),(1,0),(.45,-1)] if low else [
             (0,0),(.105,.81),(.23,1),(.76,.74),(.95,.31),(1,0),(.68,-.82),(.18,-.84)]
    def point(st,v,h):
        x,y,a,b,t=st
        return (s*x,y+t*h,a+(b-a)*v)
    def colors(i,j):
        if i==stripe:
            return 'Faction'
        if low:
            return paint
        return ['Slate','Mist',paint,'Mist','Night','Night','Slate','Titanium'][j]
    loft('Airfoil',[[point(row,v,h) for v,h in profile] for row in rows],colors,
         group=group,smooth=smooth)
    if low:
        return
    for i,(a,b) in enumerate(zip(rows,rows[1:])):
        if i==stripe or b[0]-a[0]<.31:
            continue
        def edge(row,u):
            p=Vector(point(row,u,1-(u-.23)*.26/.53))
            p.y+=.013
            return p
        for v,w,col in [(.655,.68,'Night'),(.251,.29,'Pearl' if paint!='Pearl' else 'Mist')]:
            marking('Flap line',[edge(a,v),edge(b,v),edge(b,w),edge(a,w)],(0,1,0),col)
        if not smooth and b[0]-a[0]>1.08:
            def field(u,v):
                return edge(a,v).lerp(edge(b,v),u)
            for u,v,paint2 in [(.787,.799,'Titanium'),(.812,.854,'Faction')]:
                marking('Spar stripe',[field(u,.292),field(v,.292),field(v,.64),
                        field(u,.64)],(0,1,0),paint2)
            for j in range(3):
                u=.539+j*.078
                marking('Chevron',[field(u,.45),field(u+.042,.45),field(u+.082,.567),
                        field(u+.043,.567)],(0,1,0),'Pearl' if paint=='Slate' else 'Slate')
    if lamp:
        x,y,z=point(rows[-1],.26,.26)
        box('Position light',(x,y,z),(.084,.078,.213),'Port' if s>0 else 'Starboard')

def fin(group,s,base,tip,paint='Slate'):
    # ルートと翼端は (左右, 高さ, 前縁, 後縁)
    def rail(u):
        x,y,z,a=[j+u*(k-j) for j,k in zip(base,tip)]
        w=.098-.063*u
        return [(s*(x+dx),y,v) for dx,v in [(w,z),(w,a),(-w,a),(-w,z)]]
    low=group==FAR
    loft('Vane',[rail(t) for t in ([0,1] if low else [0,.72,.775,.957,1])],
         paint if low else lambda i,j: [paint,'Pearl','Faction','Night'][i],
         0 if low else .011,group)
    if not low:
        for d in (0,2):
            def face(t,v):
                row=rail(t)
                p=Vector(row[d]).lerp(Vector(row[d+1]),v if d==0 else 1-v)
                p.x+=s*(.012 if d==0 else -.012)
                return p
            for u,v,c in [(.11,.181,'Mist'),(.77,.88,'Night')]:
                marking('Fin inlay',[face(.155,u),face(.664,u),face(.664,v),face(.155,v)],
                        (s if d==0 else -s,0,0),c)

def gun(s,x,y,z,length=1.58):
    lathe('Rail barrel',s*x,y,[(z-length,.147,'Slate'),(z-.74,.147,'Mist'),
        (z-.62,.135,'Titanium'),(z-.55,.079,'Night'),(z-.211,.079,'Brass'),
        (z-.15,.081,'Night'),(z-.135,.10,'Titanium'),(z,.091,'Inset'),(z-.035,.051,None)],8)

def drive(group,x,y,z,r,rect=False):
    """噴口輪郭と発光面。噴射の原点と太さも同時に書き出す。"""
    def loop(d,f,n):
        if rect:
            return section(RECT,z+d,x,y,r*f,r*f*.61)
        return section(circle(n),z+d,x,y,r*f,r*f)
    if group==FAR:
        base=RECT if rect else HEX
        loft('Jet',[section(base,z+.88,x,y,r,r*(.61 if rect else 1)),
              section(base,z+.025,x,y,r*.87,r*(.53 if rect else .87))],'Slate',group=FAR)
        marking('Plume',loop(0,.69,6),(0,0,-1),'Ion',FAR)
        return
    socket('Jet',(x,y,z),r)
    profile=[(1.059,1.06,'Slate'),(.701,1.09,'Night'),(.57,1,'Rim'),(.50,1.018,'Brass'),
             (.438,1,'Titanium'),(.087,.93,'Night'),(0,.915,'Rim'),(0,.82,'Inset'),
             (.13,.76,'Ion'),(.17,.67,'Slate'),(.23,.59,'Ion'),(.26,.48,'Core'),(.29,.36,None)]
    def col(i,j):
        if i==5 and j%3==0: return 'Slate'
        return profile[i][2]
    loft('Nozzle',[loop(d,f,18) for d,f,p in profile],col)
    if rect:
        for d in SIDES:
            for i in range(-2,3):
                box('Vector tab',(x+r*i*.295,y+d*r*.592,z+.315),(.213*r,.09*r,.405),'Slate')
    else:
        for i in range(9):
            def petal(t,b):
                a=tau*(i+t)/9
                radius=r*(.971+.088*b)
                return (x+radius*cos(a),y+radius*sin(a),z+.108+.298*b)
            slab('Iris blade',[petal(-.398,0),petal(.398,0),petal(.458,1),petal(-.458,1)],
                 (-.116*r*cos(tau*i/9),-.116*r*sin(tau*i/9),0),'Mist' if i%3==1 else 'Slate')

def nacelle(group,s,x,y,a,b,r,paint,rect=False):
    """独立ポッド。a が前面、b がノズル後端。"""
    x*=s
    low=group==FAR
    z=b+.74
    n=14
    shape=RECT if rect else circle(n)
    if low:
        shape=HEX
    def shell(d,f):
        return section(shape,d,x,y,r*f,r*f*(.69 if rect else 1))
    span=a-z
    stops=[(0,.71,'Slate'),(.21,.98,'Faction'),(.31,1,paint),(1,.884,'Slate')] if low else [
        (0,.71,'Mist'),(.067,.89,paint),(.164,.99,'Night'),(.18,.99,paint),
        (.224,1,'Faction'),(.311,1,'Mist'),(.33,1,'Faction'),(.355,1,paint),
        (.71,1,'Slate'),(.76,.98,paint),(.94,.94,'Titanium'),(1,.89,'Night')]
    def panel(i,j):
        if not low and stops[i][2]==paint and shape[j][1]<-.13:
            return 'Slate'
        return stops[i][2]
    loft('Cowl',[shell(a-k*span,v) for k,v,_ in stops],panel,group=group)
    drive(group,x,y,b,r*.818,rect)
    if low:
        return
    if rect:
        box('Brake vent',(x,y,a+.006),(r*1.21,r*.85,.081),'Inset',.022)
        for j in range(4):
            box('Grille',(x,y+r*(j-1.5)*.194,a+.06),(r*1.045,r*.091,.05),'Titanium')
        box('Sensor',(x,y,a+.09),(r*.623,.04,.029),'Signal')
    else:
        lathe('Brake nozzle',x,y,[(a-.05,r*.732,'Night'),(a+.08,r*.646,'Rim'),
              (a+.116,r*.546,'Inset'),(a+.092,r*.431,'Titanium'),(a+.13,r*.32,'Night'),
              (a+.148,r*.22,'Signal'),(a+.176,r*.127,None)],14)
    up=y+r*(.69 if rect else 1)
    box('Heat well',(x,up-.038,a-.52*span),(r*.67,.12,.277*span),'Night',.029)
    for j in range(5):
        box('Heat fins',(x,up+.038,a-(.415+.052*j)*span),(r*.55,.035,.022*span),'Titanium')
    def panel(u,v):
        # 側面の点検扉。円筒では面取りの分だけ内側へ寄せる
        return (x+s*r*(1.022 if rect else .992),y+v*r,a-u*span)
    plate=[(.415,.204),(.439,.328),(.65,.328),(.69,.108),(.69,-.327),(.415,-.327)]
    slab('Hatch bezel',[panel(u,v) for u,v in plate],(-s*.112*r,0,0),'Night')
    for i in range(4):
        u=.533+i*.034
        slab('Service slit',[Vector(panel(t,v))+Vector((s*.021,0,0)) for t,v in
             [(u,.212),(u+.014,.212),(u+.039,-.21),(u+.025,-.21)]],(-s*.05,0,0),'Mist')
    box('Lamp',(x+s*r*1.03,y,a-.46*span),(.082,.082,.21),'Port' if s>0 else 'Starboard')

def lance(group):
    # 共和国。細い槍状の機首、カナード、後退翼、近接した双発エンジン。
    hull(group,[(6.2,.062,.08,-.064),(4.64,.387,.34,-.297),(3.1,.73,.573,-.46),
          (1.1,1.02,.68,-.61),(-1.47,1.36,.626,-.658),(-4.98,1.14,.42,-.47)],'Slate')
    for s in SIDES:
        wing(group,s,[(.79,.16,1.33,-3.54,.32),(2.64,.025,-.53,-3.74,.178),
             (4.06,-.051,-2.31,-3.99,.112),(4.42,-.066,-2.74,-4.06,.096),
             (5.11,-.12,-3.49,-4.19,.062)],'Slate',2)
        wing(group,s,[(.632,.04,3.04,1.54,.11),(1.997,-.087,1.64,1.167,.06)],'Mist',-1,False)
        nacelle(group,s,.747,-.149,-.16,-5.8,.728,'Mist')
        fin(group,s,(.84,.32,-1.91,-4.66),(1.568,2.06,-4.22,-5.08),'Slate')
        if group==BODY:
            gun(s,1.232,-.175,1.73,2.76)
            lathe('Tip rail',5.057*s,-.108,[(-4.365,.055,'Slate'),(-3.39,.062,'Pearl'),(-2.956,.019,None)],8)

def modular(group):
    # 通商連邦。中央の操縦区画から、二段のブームで大小の推進モジュールを支える。
    hull(group,[(6.2,.216,-.008,-.336),(5.35,.57,.218,-.55),(3.31,.792,.554,-.581),
          (.83,.993,.65,-.68),(-1.72,.97,.451,-.674),(-3.64,.66,.34,-.471),
          (-4.29,.39,.12,-.37)],'Pearl',hood='Panorama')
    for s in SIDES:
        wing(group,s,[(.56,.16,1.08,-3.12,.26),(1.55,.5,.41,-2.906,.18),
             (1.82,.61,.222,-2.871,.162),(3.26,1.01,-.656,-2.719,.14)],'Mist',1,False)
        wing(group,s,[(.59,-.18,-.18,-2.563,.16),(1.89,-.48,-.79,-2.49,.116),
             (3.76,-1.24,-1.94,-2.931,.106)],'Pearl',-1,False)
        nacelle(group,s,3.18,1.05,.66,-5.8,.739,'Pearl')
        nacelle(group,s,3.91,-1.27,-.69,-4.81,.46,'Mist')
        fin(group,s,(3.18,1.56,-1.949,-3.923),(3.59,2.75,-3.522,-4.238),'Pearl')
        fin(group,s,(3.9,-1.39,-1.8,-3.75),(4.08,-2.19,-2.65,-3.65),'Mist')
        if group==BODY:
            gun(s,.79,-.398,3.251,2.337)
            box('Spar shackle',(1.768*s,.016,-1.767),(.257,1.371,.61),'Slate',.073)
            box('Lock',(1.768*s,.045,-1.729),(.324,.197,.78),'Brass',.023)
    if group==BODY:
        box('Stern lamp',(0,-.064,-4.285),(.43,.078,.054),'Amber')

def carapace(group):
    # 共同体。甲殻が後ろの装甲に被さる。左右の盾の中に補助エンジンを抱く。
    hull(group,[(6.2,.24,.054,-.24),(5.57,.701,.31,-.427),(3.26,1.21,.581,-.68),
          (1.04,1.494,.64,-.83),(-2.39,2.09,.776,-.925),(-4.95,1.865,.569,-.721)],
         'Mist',hood='Armored')
    low=group==FAR
    for s in SIDES:
        stations=[(3.30,.99,.34,.334),(1.66,1.59,1.104,.685),(-.28,2.044,1.54,1.006),
                  (-2.36,2.085,1.38,.91),(-4.77,1.506,.844,.65)]
        def shield(row,scale):
            z,x,w,h=row
            return section(HEX if low else circle(16),z,x*s,-.013,w*scale,h*scale)
        loft('Shield',[shield(row,1.108 if low else 1) for row in stations],
             (lambda i,j:'Faction' if i==1 and j==0 else 'Mist') if low else 'Night',group=group)
        if not low:
            for i,(a,b) in enumerate(zip(stations,stations[1:])):
                def scale(t,f):
                    return shield([x+t*(y-x) for x,y in zip(a,b)],f)
                layers=[scale(.022,1.065),scale(.13,1.115),scale(.885,1.117),scale(.99,1.149)]
                def armor(k,j):
                    if j>=8: return 'Slate'
                    if k==0: return 'Faction' if i==1 else 'Titanium'
                    if k==2: return 'Mist'
                    return ['Mist','Pearl','Mist','Pearl'][i]
                loft('Overlapping shell',layers,armor)
                # 盾の肩に沿った排熱口。各スリットの両端を同じ多角形の面上に置く
                if i>0:
                    def vent(u,v):
                        rings=layers[1:3]
                        edges=[Vector(row[1]).lerp(Vector(row[2]),v) for row in rings]
                        return edges[0].lerp(edges[1],u)+Vector((s*.014,.014,0))
                    for j in range(4):
                        u=.26+j*.121
                        marking('Gill',[vent(u,.113),vent(u+.065,.113),vent(u+.18,.882),vent(u+.115,.882)],
                                (s,1,0),'Night')
            gun(s,1.49,-.236,3.45,2.24)
            box('Shield socket',(s*3.689,.053,-.754),(.241,.277,.584),'Slate',.038)
            box('Shield light',(s*3.811,.065,-.75),(.062,.095,.374),'Port' if s>0 else 'Starboard')
        drive(group,s*1.548,-.135,-5.415,.659)
    drive(group,0,-.035,-5.8,.851)

def arrow(group):
    # 覇権国。二本に割れた機首と一枚の三角翼、扁平な排気口。
    hull(group,[(4.55,.24,.182,-.242),(3.946,.534,.415,-.357),(3.02,.887,.58,-.392),
          (.58,1.413,.652,-.625),(-2.86,2.24,.486,-.624),(-5.02,2.08,.288,-.489)],
         'Night',hood='Armored',stripe=False)
    low=group==FAR
    for s in SIDES:
        fork=[(6.2,.495,.034,.059),(5.44,.59,.184,.178),(3.41,.88,.402,.34),
              (1.17,1.112,.47,.494),(-1.37,1.527,.56,.406)]
        def rail(row):
            z,x,w,h=row
            return section(HEX if low else ARMOR,z,s*x,-.017,s*w,h)
        loft('Split prow',[rail(row) for row in fork],
             lambda i,j:'Faction' if i==0 else 'Slate' if j==0 else 'Night',0 if low else .015,group)
        wing(group,s,[(.76,-.031,3.71,-4.905,.46),(3.065,-.127,-.516,-4.88,.296),
             (4.496,-.23,-3.012,-4.784,.151),(4.809,-.25,-3.556,-4.768,.107),
             (5.356,-.284,-4.529,-4.704,.044)],'Night',2)
        fin(group,s,(1.624,.151,-1.40,-4.90),(2.97,1.16,-4.042,-5.115),'Night')
        drive(group,s*1.078,-.038,-5.8,.986,True)
        if not low:
            gun(s,1.829,-.252,1.807,2.564)
            for i in range(5):
                z=-1.03-.284*i
                slab('Shoulder vent',[(s*x,y,z+d) for x,y,d in [(1.88,.247,.05),(2.473,.247,-.34),
                     (2.473,.247,-.47),(1.88,.247,-.08)]],(0,-.18,0),'Titanium')
            box('Dorsal lock',(s*.665,.47,-3.16),(.275,.16,1.316),'Slate',.036)
            box('Aft signal',(s*.665,.561,-3.56),(.144,.025,.32),'Amber')

def curve(group):
    # 教導院。翼端が機首へ回り込む三日月型の放熱翼。金色の縁と発光する内弧。
    hull(group,[(6.2,.047,.052,-.066),(4.862,.497,.312,-.301),(3.075,.804,.553,-.384),
          (.69,1.217,.676,-.682),(-1.57,1.506,.71,-.799),(-3.78,1.193,.818,-.935),
          (-5.,.959,.707,-.792)],'Pearl',hood='Panorama',stripe=False)
    low=group==FAR
    rows=[(.744,.03,-.085,-4.71,.415),(1.99,.05,-.53,-4.55,.387),
          (3.31,.141,-.311,-3.586,.296),(4.093,.252,.417,-2.21,.224),
          (4.552,.343,1.392,-.643,.151),(4.684,.5,2.452,.987,.109),
          (4.638,.666,2.901,1.77,.081),(4.192,1.16,3.989,3.941,.022)]
    for s in SIDES:
        wing(group,s,rows if not low else rows[::2]+rows[-1:],'Pearl',3 if low else 5,False,True)
        if low:
            continue
        # 内弧の発光素子と縁取り
        for i,(a,b) in enumerate(zip(rows,rows[1:])):
            def arc(st,t,h):
                x,y,p,q,r=st
                return (s*x,y+r*h+.009,p+(q-p)*t)
            for u,v,h,k,p in [(.019,.082,.17,.656,'Brass'),(.122,.19,.849,.962,'Signal')]:
                marking('Collector rim',[arc(a,u,h),arc(b,u,h),arc(b,v,k),arc(a,v,k)],(0,1,0),p)
        for k in range(3):
            z=-1.08-k*.48
            lathe('Field coil',s*.929,.544,[(z,.104,'Brass'),(z-.064,.126,'Signal'),(z-.136,.111,None)],10)
        gun(s,.878,-.153,3.05,2.04)
    drive(group,0,-.059,-5.8,1.006)
    if not low:
        for i in range(3):
            z=-3.47-i*.251
            lathe('Reactor band',0,-.051,[(z,1.053-i*.017,'Brass' if i%2==0 else 'Signal'),
                 (z-.089,1.049-i*.017,None)],24)

def block(group):
    # 企業連合。箱形の機関部、太い機首のレドーム、上方の T 字尾翼。
    hull(group,[(5.42,.586,.31,-.511),(4.682,.839,.481,-.532),(3.16,.895,.584,-.604),
         (1.23,1.14,.691,-.712),(-1.307,1.24,.654,-.814),(-4.874,1.041,.539,-.632)],
         'Mist',RECT,'Armored')
    low=group==FAR
    lathe('Radome',0,-.105,[(5.18,.465,'Night'),(5.68,.47,'Mist'),(6.2,.344,None)] if low else [
         (5.133,.481,'Night'),(5.488,.466,'Titanium'),(5.56,.439,'Faction'),(5.672,.439,'Pearl'),
         (5.869,.414,'Rim'),(6.127,.333,'Night'),(6.2,.322,'Titanium'),(6.2,.234,'Inset'),
         (6.12,.202,'Signal'),(6.14,.082,None)],8 if low else 18,group)
    fin(group,1,(0,.35,-1.516,-4.838),(0,2.676,-3.837,-5.013),'Slate')
    for s in SIDES:
        wing(group,s,[(0,2.642,-3.75,-5.10,.096),(1.461,2.57,-4.192,-5.103,.049)],'Pearl',-1,False)
        wing(group,s,[(.69,.025,.657,-3.98,.487),(2.77,.02,.28,-3.955,.366),
             (3.936,-.18,-1.196,-3.452,.184),(4.274,-.23,-1.64,-3.284,.137)],'Slate',2)
        nacelle(group,s,2.091,-.091,1.873,-5.8,1.039,'Mist',True)
        if not low:
            gun(s,3.204,-.103,.542,2.83)
            box('Rail mount',(s*3.199,-.128,-1.394),(.453,.534,2.453),'Slate',.052)
            for i in range(3):
                box('Armour tile',(s*1.461,.581,-.263-i*.845),(.555,.246,.723),'Mist',.061)
                box('Hardpoint',(s*1.457,.698,-.233-i*.845),(.238,.054,.132),'Brass')
            box('Lift housing',(s*.697,.28,-3.49),(.567,.608,2.143),'Slate',.084)
            for i in range(4):
                box('Thermal slat',(s*.72,.605,-3.239-i*.263),(.35,.071,.163),'Night')
    if not low:
        box('Stern face',(0,-.07,-4.89),(1.813,.94,.13),'Night',.042)
        for i in range(5):
            box('Vertical grille',(.27*(i-2),-.058,-4.96),(.102,.574,.038),'Amber' if i==2 else 'Titanium')

def blade(group):
    # 星海汗国。細い船体をはさんだ上下二組の翼桁と、腹側に突出する銃身。
    hull(group,[(6.2,.064,.045,-.064),(4.445,.365,.335,-.421),(3.114,.686,.572,-.5),
          (1.24,.91,.678,-.694),(-1.49,.923,.56,-.78),(-4.627,.482,.204,-.38),
          (-5.8,.069,.013,-.152)],'Night',stripe=False)
    low=group==FAR
    for s in SIDES:
        for d in SIDES:
            rows=[(.512,d*.26,1.34,-2.967,.24),(1.486,d*.612,.58,-2.818,.187),
                  (3.669,d*1.732,-1.536,-3.648,.107),(4.113,d*1.947,-1.963,-3.786,.091),
                  (5.133,d*2.713,-3.366,-4.098,.046)]
            wing(group,s,rows if not low else [rows[0],*rows[2:]],'Slate' if d>0 else 'Night',
                 1 if low else 2,False)
            nacelle(group,s,1.533,d*.713,.266,-5.421 if d>0 else -4.929,.547,'Slate')
            if not low:
                x=s*5.009
                lathe('Tip lance',x,d*2.629,[(-4.42,.044,'Brass'),(-4.074,.101,'Night'),
                      (-3.369,.101,'Pearl'),(-3.11,.059,'Titanium'),(-2.424,.02,None)],8)
                box('Lamp',(x,d*2.722,-3.504),(.087,.043,.201),'Port' if s>0 else 'Starboard')
        if not low:
            gun(s,.842,-.379,3.26,3.457)
            lathe('Spar',s*1.533,0,[(-4.118,.098,'Titanium'),(-2.51,.124,'Slate'),(-1.82,.07,None)],8)
            box('Fork brace',(s*1.533,0,-2.88),(.325,1.022,1.027),'Titanium',.067)
            box('Lock',(s*1.533,0,-3.399),(.245,.12,.044),'Signal')

def scrap(group):
    # 海賊。片側に換装した大きな角形ポッド、反対側に継ぎ足した補助翼。
    hull(group,[(6.2,.14,-.011,-.291),(5.176,.563,.289,-.476),(3.218,.83,.572,-.484),
          (1.16,1.044,.647,-.697),(-2.45,1.358,.548,-.72),(-4.222,.83,.3,-.633)],
         'Slate',RECT,'Armored',False)
    wing(group,1,[(.68,.14,1.73,-3.307,.267),(2.739,.31,-.424,-3.05,.193)],'Mist',-1,False)
    nacelle(group,1,2.346,.361,1.783,-5.8,1.036,'Slate',True)
    wing(group,-1,[(.74,.05,1.88,-3.568,.216),(2.366,-.16,.449,-3.286,.172),
         (2.833,-.24,.12,-3.237,.13),(4.433,-.548,-.873,-2.388,.08)],'Mist',1)
    nacelle(group,-1,1.474,-.274,.279,-5.295,.68,'Pearl')
    fin(group,-1,(1.395,.025,-1.22,-4.27),(2.094,1.86,-3.54,-4.36),'Mist')
    fin(group,1,(2.406,.82,-2.54,-4.17),(2.85,1.67,-3.73,-4.376),'Slate')
    if group==BODY:
        for i in range(3):
            box('Replacement tile',(1.993,1.078,-.263-.56*i),(.51,.13,.491),'Brass' if i%2 else 'Mist',.025)
        gun(-1,3.738,-.432,.893,2.959)
        gun(-1,3.358,-.364,1.774,3.628)
        for i in range(4):
            box('Clamps',(-1.375,.462,-.186-i*.53),(.522,.16,.204),'Brass',.021)
        box('Aft plating',(0,-.062,-4.215),(1.226,.512,.247),'Titanium',.05)
