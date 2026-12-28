"""fighter.py の実行部。Blender の整列表示・ゲーム用書き出し・一覧の撮影。"""
from math import pi
from pathlib import Path
import bpy
from mathutils import Vector
import fighter as f
import airframes as a
import finish

# style は src/sim/data.js と共通。色は Blender での見本、ゲーム側では各国の領土色を使う。
TYPES = {
    'bastion': ('帝国', f.bastion, (.78,.038,.028)),
    'lance': ('共和国', a.lance, (.056,.394,.876)),
    'modular': ('通商連邦', a.modular, (.95,.369,.027)),
    'carapace': ('共同体', a.carapace, (.031,.537,.393)),
    'arrow': ('覇権国', a.arrow, (1.,.176,.045)),
    'curve': ('教導院', a.curve, (.054,.534,.722)),
    'block': ('企業連合', a.block, (.926,.579,.03)),
    'blade': ('星海汗国', a.blade, (.577,.213,.88)),
    'scrap': ('宇宙海賊', a.scrap, (.759,.137,.059))
}
PARTS = (f.BODY, f.HOOD, f.FAR, f.POINTS)
PITCH = {'lineup':12.96, 'plan':14.56, 'aft':12.96}

def coll(name,parent):
    c=bpy.data.collections.new(name)
    parent.children.link(c)
    return c

def build():
    f.init()
    scene=bpy.context.scene
    for i,(style,(title,make,color)) in enumerate(TYPES.items()):
        parent=coll(f'{i+1:02}  {title}  /  {style}',scene.collection)
        root=bpy.data.objects.new(style,None)
        parent.objects.link(root)
        root.location=Vector(((i%3-1)*15,(1-i//3)*15,0))
        for part in (*PARTS,'Cabin'):
            coll(part,parent)
        if style=='bastion':
            make()
        else:
            for level in (f.BODY,f.FAR):
                make(level)
        finish.guide_lights()
        finish.cockpit_insert()
        accent=f.mat['Faction'].copy()
        accent.name='Faction.'+style
        accent.diffuse_color=(*color,1.)
        shader=next(n for n in accent.node_tree.nodes if n.type=='BSDF_PRINCIPLED')
        shader.inputs['Base Color'].default_value=(*color,1.)
        for part in (*PARTS,'Cabin'):
            c=bpy.data.collections[part]
            c.name=style+'.'+part
            for j,ob in enumerate(list(c.all_objects)):
                ob.parent=root
                if part==f.POINTS:
                    ob.name=style+'.'+('Eye' if ob.name=='Eye' else 'Jet.%02d'%j)
                else:
                    if part!=f.FAR:
                        finish.round_machining(ob)
                        finish.unwrap(ob)
                    ob.name=style+'.'+part+'.'+ob.name.split('.')[0].replace(' ','_')+'.%03d'%j
                    ob.data.name=ob.name
                    for slot in ob.material_slots:
                        if slot.material==f.mat['Faction']:
                            slot.material=accent
            if part in (f.FAR,f.POINTS):
                c.hide_viewport=c.hide_render=True
    finish.materials()
    f.studio()
    lighting()
    bpy.context.view_layer.update()
    rot=arrange('lineup',1920)
    for area in bpy.context.screen.areas:
        if area.type=='VIEW_3D':
            view=area.spaces.active.region_3d
            view.view_distance=51
            view.view_perspective='ORTHO'
            view.view_rotation=rot
    bpy.context.preferences.filepaths.save_version=0
    bpy.ops.wm.save_as_mainfile(filepath=str(f.BLEND),compress=True)

def export():
    """各機のローカル座標に戻し、表面・風防・遠景の3メッシュと噴射位置をまとめる。"""
    import occlusion
    finish.for_export()
    bpy.ops.object.select_all(action='DESELECT')
    parts,batch=[],[]
    for style in TYPES:
        batch.append([])
        bpy.data.collections[style+'.Cabin'].hide_render=True
        for name in PARTS:
            c=bpy.data.collections[style+'.'+name]
            c.hide_viewport=False
            objects=list(c.all_objects)
            for o in objects:
                o.parent=None
                # 画面上で 1px に満たない小部品の面取りは撮影用だけに残す。
                if any(m.type=='BEVEL' and m.width<.018 for m in o.modifiers):
                    o.modifiers.clear()
            if name==f.POINTS:
                parts.extend(objects)
                continue
            bpy.context.view_layer.update()
            for o in objects:
                o.select_set(True)
            bpy.context.view_layer.objects.active=objects[0]
            bpy.ops.object.convert(target='MESH')
            bpy.ops.object.join()
            ob=bpy.context.object
            bpy.ops.object.transform_apply(location=True,rotation=True,scale=True)
            ob.name=ob.data.name=c.name
            if name!=f.FAR:
                batch[-1].append(ob)
            parts.append(ob)
            print(c.name,len(ob.data.loop_triangles),'triangles',flush=True)
            bpy.ops.object.select_all(action='DESELECT')
    occlusion.bake(batch)
    for o in parts:
        o.select_set(True)
    f.ASSET.parent.mkdir(parents=True,exist_ok=True)
    bpy.ops.export_scene.gltf(filepath=str(f.ASSET),use_selection=True,export_format='GLB',
        export_texcoords=True,export_yup=True,export_animations=False,export_extras=True)

def arrange(view,width):
    """平行投影で9機の縮尺を揃える。後方のカメラからも翼と噴射口を比較できる。"""
    sc=bpy.context.scene
    cam=sc.camera
    cam.data.type='ORTHO'
    cam.data.ortho_scale=47.4
    cam.data.shift_x=cam.data.shift_y=0
    sc.render.resolution_x=width
    pitch=PITCH[view]
    sc.render.resolution_y=round(width*(3*pitch+.7)/cam.data.ortho_scale)
    direction={'lineup':(15,-17,13),'plan':(0,0,1),'aft':(-9,21,7)}[view]
    cam.location=Vector(direction).normalized()*70
    cam.rotation_euler=(-cam.location).to_track_quat('-Z','Y').to_euler() if view!='plan' else (0,0,-pi/2)
    rot=cam.rotation_euler.to_quaternion()
    for i,style in enumerate(TYPES):
        root=bpy.data.objects[style]
        # 非平行な左右の張り出しを含め、投影した輪郭の中心を合わせる
        points=[]
        for part in (f.BODY,f.HOOD):
            for ob in bpy.data.collections[style+'.'+part].all_objects:
                points.extend(rot.inverted()@(ob.matrix_local@v.co) for v in ob.data.vertices)
        mid=[(min(p[k] for p in points)+max(p[k] for p in points))*.5 for k in range(2)]
        root.location=rot@Vector(((i%3-1)*15.4-mid[0],(1-i//3)*pitch-mid[1]+.62,0))
    # 拡大したライティングを全機に回す
    for ob in bpy.data.collections[f.STUDIO].objects:
        if ob.type=='LIGHT' and ob.location.length<30:
            ob.location*=7
            ob.data.energy*=49
            ob.data.size*=7
            ob.data.size_y*=7
    bpy.context.view_layer.update()
    return rot

def captions(rot,pitch):
    """撮影時のみ文字を置く。フォントやラベルは GLB と作業用ファイルに含めない。"""
    sc=bpy.context.scene
    path=Path('/System/Library/Fonts/ヒラギノ角ゴシック W5.ttc')
    font=bpy.data.fonts.load(str(path)) if path.exists() else None
    def ink(name,rgb):
        m=bpy.data.materials.new(name)
        if not m.node_tree: m.use_nodes=True
        tree=m.node_tree
        emit=tree.nodes.new('ShaderNodeEmission')
        emit.inputs[0].default_value=(*rgb,1)
        out=next(n for n in tree.nodes if n.type=='OUTPUT_MATERIAL')
        tree.links.new(emit.outputs[0],out.inputs[0])
        return m
    white=ink('Title',(1.5,1.72,2.12))
    grey=ink('Serial',(.44,.67,.95))
    line=ink('Divider',(.116,.19,.28))
    def add(data,paint,x,y):
        data.materials.append(paint)
        ob=bpy.data.objects.new('Caption',data)
        sc.collection.objects.link(ob)
        ob.rotation_euler=rot.to_euler()
        ob.location=rot@Vector((x,y,14))
        ob.visible_shadow=False
        ob.visible_glossy=False
        ob.visible_diffuse=False
    def rule(x,y,w,h):
        data=bpy.data.meshes.new('Rule')
        data.from_pydata([(0,0,0),(w,0,0),(w,h,0),(0,h,0)],[],[(0,1,2,3)])
        add(data,line,x,y)
    def label(x,y,text,size,paint,jp=False):
        data=bpy.data.curves.new('Label','FONT')
        data.body=text
        data.size=size
        data.space_character=1.14
        data.align_x='CENTER'
        data.align_y='CENTER'
        if jp: data.font=font
        add(data,paint,x,y)
    for i,(style,(title,_,_)) in enumerate(TYPES.items()):
        x,y=(i%3-1)*15.4,(.5-i//3)*pitch
        if font:
            label(x,y+1.41,title,.78,white,True)
        label(x,y+.614,f'{i+1:02}    /    {style.upper()}',.43 if font else .59,grey)
    for s in (-1,1):
        rule(-22.85,s*pitch*.5,45.7,.019)
        rule(s*7.7,-1.5*pitch+.24,.019,3*pitch-.48)

def lighting():
    # 発光部と鋭い反射だけにごく薄いハレーションを加える (Blender 5.1)
    scene=bpy.context.scene
    tree=bpy.data.node_groups.new('FTR • optical bloom','CompositorNodeTree')
    scene.compositing_node_group=tree
    tree.interface.new_socket(name='Image',in_out='OUTPUT',socket_type='NodeSocketColor')
    source=tree.nodes.new('CompositorNodeRLayers')
    glow=tree.nodes.new('CompositorNodeGlare')
    glow.inputs['Type'].default_value='Fog Glow'
    for name,x in [('Threshold',1.55),('Strength',.31),('Size',.36)]:
        if name in glow.inputs: glow.inputs[name].default_value=x
    out=tree.nodes.new('NodeGroupOutput')
    glow.location.x=305
    out.location.x=640
    tree.links.new(source.outputs['Image'],glow.inputs['Image'])
    tree.links.new(glow.outputs['Image'],out.inputs['Image'])

def portrait(style,width,angle):
    from bpy_extras.object_utils import world_to_camera_view
    sc=bpy.context.scene
    cam=sc.camera
    for key in TYPES:
        if key!=style:
            for part in (f.BODY,f.HOOD,'Cabin'):
                bpy.data.collections[key+'.'+part].hide_render=True
    bpy.data.objects[style].location=(0,0,0)
    for ob in bpy.data.collections[f.STUDIO].objects:
        if ob.type=='LIGHT':
            ob.location/=7
            ob.data.energy/=49
            ob.data.size/=7
            ob.data.size_y/=7
    cam.data.type='ORTHO' if angle=='top' else 'PERSP'
    cam.location={'rear':(-10,19,6.5),'top':(0,0,22),'front':(12,-15,8.3)}[angle]
    cam.rotation_euler=(0,0,-pi/2) if angle=='top' else (-cam.location).to_track_quat('-Z','Y').to_euler()
    cam.data.lens=48
    sc.render.resolution_x=width
    sc.render.resolution_y=round(width*.615)
    bpy.context.view_layer.update()
    pts=[world_to_camera_view(sc,cam,ob.matrix_world@v.co) for part in (f.BODY,f.HOOD)
         for ob in bpy.data.collections[style+'.'+part].all_objects for v in ob.data.vertices]
    x,y=zip(*[(p.x,p.y) for p in pts])
    k=min(.88/(max(x)-min(x)),.828/(max(y)-min(y)))
    if angle=='top': cam.data.ortho_scale/=k
    else: cam.data.lens*=k
    cam.data.shift_x=k*(max(x)+min(x)-1)*.5
    cam.data.shift_y=k*(max(y)+min(y)-1)*.5*.615

def render(view,width):
    sc=bpy.context.scene
    if view in PITCH:
        rot=arrange(view,width)
        captions(rot,PITCH[view])
    elif view in ('front','rear','top'):
        portrait('bastion',width,view)
    else:
        portrait(view.split('-')[0],width,'rear' if view.endswith('-aft') else 'front')
    sc.cycles.samples=6 if width<1800 else 16 if view not in PITCH else 10
    sc.render.image_settings.file_format='JPEG'
    sc.render.image_settings.quality=96
    dest=f.HERE if width>=1800 else f.HERE.parents[1]/'shots'
    sc.render.filepath=str(dest/('fighter-'+view+'.jpg'))
    bpy.ops.render.render(write_still=True)

def main(args):
    if args==['panels']:
        import panels
        panels.make()
        return
    if args[0]=='model':
        build()
        args=args[1:]
    if args and args[0]=='render':
        for view in args[1].split(','):
            bpy.ops.wm.open_mainfile(filepath=str(f.BLEND))
            render(view,int(args[2]))
        args=args[3:]
    if args==['export']:
        bpy.ops.wm.open_mainfile(filepath=str(f.BLEND))
        export()
