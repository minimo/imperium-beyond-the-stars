"""共通の塗膜・陽極酸化金属、単位長に基づく展開、編隊灯。"""
import bpy
from mathutils import Vector
import fighter as f
from panels import OUT, SPAN

def unwrap(obj):
    """UV0 は繰り返す外装用。機軸を U とし、円筒部だけは周長を V に展開する。"""
    data=obj.data
    uv=data.uv_layers.new(name='UV0')
    pos=[obj.location+v.co for v in data.vertices]
    bands=obj.get('profile',0)
    arc=[]
    if bands:
        for i in range(0,len(pos),bands):
            ring=pos[i:i+bands]
            arc.append([0.])
            for a,b in zip(ring,ring[1:]+ring[:1]):
                arc[-1].append(arc[-1][-1]+(b-a).length)
    X,Y,Z=Vector((1,0,0)),Vector((0,1,0)),Vector((0,0,1))
    for face in data.polygons:
        n=face.normal
        if bands and face.index<len(data.polygons)-2:
            section=face.index%bands
            for i in face.loop_indices:
                ring,j=divmod(data.loops[i].vertex_index,bands)
                if section==bands-1 and not j: j=bands
                uv.data[i].uv=(pos[ring*bands+j%bands].y/SPAN+.34,arc[ring][j]/SPAN+.12)
            continue
        # 平行面は同じ原点を採用し、浮き彫りや識別帯の境界でも模様をつなぐ。
        axis=Y if abs(n.y)<.82 else X
        u=(axis-n*axis.dot(n)).normalized()
        v=n.cross(u)
        if n.length<.5: u,v=X,Y
        for i in face.loop_indices:
            p=pos[data.loops[i].vertex_index]
            uv.data[i].uv=(p.dot(u)/SPAN+.34,p.dot(v)/SPAN+.52)

def guide_lights():
    """暗い側からも機首の向きが分かる、風防の両脇の編隊灯と背部の琥珀灯。"""
    for s in (-1,1):
        def rail(a,b,w,h):
            def pt(z,q):
                return (s*(.673-.197*(z-2.1)+q),.68-.064*(z-2.1)+h,z)
            return [pt(a,-w),pt(a,w),pt(b,w),pt(b,-w)]
        f.slab('Light socket',rail(2.916,2.114,.046,0),(0,-.129,0),'Night',.007,f.HOOD)
        for a,b in [(2.853,2.419),(2.341,2.272),(2.242,2.173)]:
            f.slab('Formation light',rail(a,b,.018,.008),(0,-.013,0),'Ice',0,f.HOOD)
        f.box('Signal frame',(s*.275,.975,-1.104),(.097,.136,.244),'Night',.011,f.HOOD)
        f.box('Signal lens',(s*.275,1.052,-1.121),(.05,.027,.131),'Amber',.006,f.HOOD)

def cockpit_insert():
    # 撮影時、風防を通して見える座席とHUD。ゲームでは別の cockpit.glb を使う。
    def part(name,p,size,paint,edge=.012):
        f.box(name,p,size,paint,edge,'Cabin')
    part('Tub',(0,.688,1.697),(.978,.17,1.87),'Inset',.074)
    part('Headrest',(0,1.014,1.018),(.448,.521,.227),'Night',.072)
    part('Restraint',(0,1.086,1.143),(.36,.268,.087),'Slate',.036)
    part('Instrument hood',(0,.817,2.232),(.725,.23,.38),'Night',.047)
    for s in (-1,1):
        f.slab('Coaming',[(0,.62,3.237),(s*.293,.62,3.237),
               (s*.415,.879,2.337),(0,.879,2.337)],(0,-.139,0),'Inset',.011,'Cabin')
        part('Guard',(s*.263,.94,2.221),(.024,.052,.23),'Titanium')
    part('HUD',(0,.984,2.19),(.275,.123,.026),'Titanium')
    part('Collimator',(0,1.045,2.188),(.222,.009,.033),'Signal',.003)
    for s in (-1,1):
        part('Ejection rail',(s*.253,.944,.923),(.087,.577,.143),'Titanium',.018)
        part('Buckle',(s*.253,1.212,.926),(.096,.058,.171),'Brass')
        part('Harness',(s*.154,.936,1.184),(.083,.316,.036),'Brass',.008)
        part('Console',(s*.394,.79,1.602),(.132,.177,1.014),'Night',.03)
        for i in range(6):
            part('Console light',(s*.39,.888,1.445+i*.101),(.067,.012,.036),
                 'Amber' if i==2 else 'Signal' if i>3 else 'Slate',.002)

def round_machining(ob):
    # 回転体の円周方向だけを滑らかに補間する。リングの段差と面取りの境界は保つ。
    ring=ob.get('lathe',0)
    if not ring: return
    data=ob.data
    for p in data.polygons:
        p.use_smooth=p.index<len(data.polygons)-2
    for e in data.edges:
        a,b=e.vertices
        e.use_edge_sharp=a//ring==b//ring

def sheet():
    """塗装・金属・識別色の入力を共有ノードグループに通す。"""
    g=bpy.data.node_groups.new('FTR • exterior | 384 px per m','ShaderNodeTree')
    for io in ('INPUT','OUTPUT'):
        for name,t in [('Color','Color'),('Roughness','Float'),('Metallic','Float')]:
            g.interface.new_socket(name=name,in_out=io,socket_type='NodeSocket'+t)
    g.interface.new_socket(name='Normal',in_out='OUTPUT',socket_type='NodeSocketVector')
    def node(kind,x,y,title=''):
        q=g.nodes.new(kind)
        q.location=x,y
        q.label=title
        return q
    def put(dst,x):
        if isinstance(x,bpy.types.NodeSocket): g.links.new(x,dst)
        else: dst.default_value=x
    def op(kind,a,b,x,y):
        q=node('ShaderNodeMath',x,y)
        q.operation=kind
        put(q.inputs[0],a)
        put(q.inputs[1],b)
        return q.outputs[0]
    def mix(kind,a,b,t,x,y):
        q=node('ShaderNodeMixRGB',x,y)
        q.blend_type=kind
        for sock,val in zip(q.inputs,[t,a,b]): put(sock,val)
        return q.outputs[0]
    inp=node('NodeGroupInput',-1220,840).outputs
    out=node('NodeGroupOutput',960,380).inputs
    uv=node('ShaderNodeUVMap',-1550,180)
    uv.uv_map='UV0'
    def tex(s,y,linear):
        img=bpy.data.images.load(str(OUT/('FTR_'+s+'.webp')),check_existing=True)
        img.colorspace_settings.name='Non-Color' if linear else 'sRGB'
        img.pack()
        q=node('ShaderNodeTexImage',-1220,y,s)
        q.image=img
        put(q.inputs['Vector'],uv.outputs[0])
        return q.outputs[0]
    base,orm,nrm=tex('BaseColor',550,False),tex('ORM',205,True),tex('Normal',-290,True)
    sep=node('ShaderNodeSeparateColor',-870,165,'Occlusion / Roughness / Bare metal')
    put(sep.inputs[0],orm)
    ao,rough,exposed=sep.outputs[:3]
    color=mix('MULTIPLY',inp['Color'],base,.91,-715,780)
    color=mix('MULTIPLY',color,ao,.46,-477,780)
    # 剥離した塗膜には下の合金がのぞく
    put(out['Color'],mix('MIX',color,(.32,.346,.374,1),exposed,358,780))
    noise=node('ShaderNodeTexNoise',-873,-276,'Satin grain • 8 mm')
    put(noise.inputs['Vector'],uv.outputs[0])
    noise.inputs['Scale'].default_value=495
    noise.inputs['Detail'].default_value=2
    dev=op('SUBTRACT',rough,.46,-483,425)
    grain=op('SUBTRACT',noise.outputs[0],.5,-480,-266)
    micro=op('MULTIPLY',grain,.162,-291,-266)
    r=op('ADD',op('ADD',dev,micro,-84,422),inp['Roughness'],151,422)
    put(out['Roughness'],op('MAXIMUM',r,.15,562,412))
    put(out['Metallic'],op('MAXIMUM',exposed,inp['Metallic'],380,150))
    normal=node('ShaderNodeNormalMap',-283,-506,'OpenGL • tangent')
    normal.uv_map='UV0'
    put(normal.inputs['Color'],nrm)
    normal.inputs['Strength'].default_value=.87
    bump=node('ShaderNodeBump',176,-319,'Clearcoat relief')
    put(bump.inputs['Normal'],normal.outputs[0])
    put(bump.inputs['Height'],noise.outputs[0])
    bump.inputs['Strength'].default_value=.23
    bump.inputs['Distance'].default_value=.00031
    put(out['Normal'],bump.outputs[0])
    return g

def materials():
    group=sheet()
    for m in list(bpy.data.materials):
        if m.name.split('.')[0] not in f.PAINT: continue
        tree=m.node_tree
        shader=next(n for n in tree.nodes if n.type=='BSDF_PRINCIPLED')
        if m.name=='Visor':
            shader.inputs['Coat IOR'].default_value=1.48
            shader.inputs['Coat Tint'].default_value=(.62,.84,1.,1.)
            # 薄い合わせガラス。入射角が浅くなるほど反射光が強くなる。
            clear=tree.nodes.new('ShaderNodeBsdfTransparent')
            clear.inputs['Color'].default_value=(.418,.607,.721,1.)
            clear.location=(15,520)
            fresnel=tree.nodes.new('ShaderNodeFresnel')
            fresnel.inputs['IOR'].default_value=1.48
            fresnel.location=(-300,777)
            strength=tree.nodes.new('ShaderNodeMath')
            strength.operation='MULTIPLY_ADD'
            strength.inputs[1].default_value=.41
            strength.inputs[2].default_value=.59
            strength.location=(0,805)
            tree.links.new(fresnel.outputs[0],strength.inputs[0])
            mix=tree.nodes.new('ShaderNodeMixShader')
            mix.location=(391,411)
            out=next(n for n in tree.nodes if n.type=='OUTPUT_MATERIAL')
            out.location=(670,378)
            for a,b in zip([strength,clear,shader],mix.inputs):
                tree.links.new(a.outputs[0],b)
            tree.links.new(mix.outputs[0],out.inputs[0])
            continue
        if m.name=='Inset' or shader.inputs['Emission Strength'].default_value>0: continue
        if m.name not in ('Titanium','Rim','Brass'):
            shader.inputs['Coat Weight'].default_value=.17
            shader.inputs['Coat Roughness'].default_value=.24
        layer=tree.nodes.new('ShaderNodeGroup')
        layer.node_tree=group
        layer.width=236
        layer.location=(-605,300)
        for i,name in enumerate(('Base Color','Roughness','Metallic','Normal')):
            if i<3: layer.inputs[i].default_value=shader.inputs[name].default_value
            tree.links.new(layer.outputs[i],shader.inputs[name])

def for_export():
    # HTML は共通テクスチャを一度だけ格納する。GLB 内には塗料の係数だけを残す。
    for m in list(bpy.data.materials):
        if not m.node_tree: continue
        if m.name=='Visor':
            tree=m.node_tree
            bs=next(n for n in tree.nodes if n.type=='BSDF_PRINCIPLED')
            out=next(n for n in tree.nodes if n.type=='OUTPUT_MATERIAL')
            tree.links.new(bs.outputs[0],out.inputs[0])
            continue
        for node in list(m.node_tree.nodes):
            if node.type=='GROUP' and node.node_tree.name.startswith('FTR'):
                shader=next(n for n in m.node_tree.nodes if n.type=='BSDF_PRINCIPLED')
                for i,k in enumerate(('Base Color','Roughness','Metallic')):
                    shader.inputs[k].default_value=node.inputs[i].default_value
                m.node_tree.nodes.remove(node)
