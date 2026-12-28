"""UV1 は機体同士も重ねずに展開して、隣接部品の遮蔽だけを Cycles で焼く。"""
from math import radians, sqrt
import bpy
import numpy as np
from panels import pixels, write_map, SIZE

RES = 2048
MARGIN = 2

def select(parts):
    bpy.ops.object.select_all(action='DESELECT')
    for ob in parts: ob.select_set(True)
    bpy.context.view_layer.objects.active=parts[0]

def metrics(mesh):
    mesh.calc_loop_triangles()
    n=len(mesh.loop_triangles)
    loops=np.empty(3*n,np.int32)
    vertices=np.empty(3*n,np.int32)
    mesh.loop_triangles.foreach_get('loops',loops)
    mesh.loop_triangles.foreach_get('vertices',vertices)
    co=np.empty(3*len(mesh.vertices),np.float32)
    mesh.vertices.foreach_get('co',co)
    a,b,c=co.reshape(-1,3)[vertices].reshape(-1,3,3).transpose(1,0,2)
    results=[np.linalg.norm(np.cross(b-a,c-a),axis=1).sum()*.5]
    for uv in mesh.uv_layers:
        u=np.empty(2*len(mesh.loops),np.float32)
        uv.data.foreach_get('uv',u)
        a,b,c=u.reshape(-1,2)[loops].reshape(-1,3,2).transpose(1,0,2)
        s,t=b-a,c-a
        results.append(np.abs(s[:,0]*t[:,1]-s[:,1]*t[:,0]).sum()*.5)
    return np.array(results)

def layout(batch):
    # 一機ごとに 3×3 のセルに収める。微小な部品にも余白を確保。
    for i,parts in enumerate(batch):
        select(parts)
        for ob in parts:
            uv=ob.data.uv_layers
            uv.active=uv.new(name='UV1',do_init=False)
            uv.active.active_render=True
        bpy.ops.object.mode_set(mode='EDIT')
        bpy.ops.mesh.select_all(action='SELECT')
        bpy.ops.uv.smart_project(angle_limit=radians(61),area_weight=.25,island_margin=0,
                                 correct_aspect=False,scale_to_bounds=False)
        bpy.ops.uv.select_all(action='SELECT')
        bpy.ops.uv.average_islands_scale()
        bpy.ops.uv.pack_islands(shape_method='AABB',rotate=True,scale=True,
                                margin_method='FRACTION',margin=MARGIN*3/RES)
        bpy.ops.object.mode_set(mode='OBJECT')
        for ob in parts:
            uv=ob.data.uv_layers['UV1']
            coords=np.empty(2*len(ob.data.loops),np.float32)
            uv.data.foreach_get('uv',coords)
            coords[::2]+=i%3
            coords[1::2]+=i//3
            uv.data.foreach_set('uv',coords/3)
            ob.location=(18*(i%3),18*(i//3),0)
        m,a,b=sum(metrics(o.data) for o in parts)
        print(parts[0].name,'surface',round(SIZE*sqrt(a/m)),'px/m | AO',round(RES*sqrt(b/m)),'px/m',flush=True)

def bake(batch):
    layout(batch)
    sc=bpy.context.scene
    sc.cycles.samples=1
    sc.cycles.device='CPU'
    sc.cycles.use_denoising=False
    img=bpy.data.images.new('Contact',RES,RES,alpha=False,float_buffer=True)
    img.colorspace_settings.name='Non-Color'
    parts=sum(batch,[])
    select(parts)
    bpy.context.view_layer.update()
    restore=[]
    for mat in {m for o in parts for m in o.data.materials}:
        tree=mat.node_tree
        output=next(n for n in tree.nodes if n.type=='OUTPUT_MATERIAL').inputs['Surface']
        prev=output.links[0].from_socket
        ao=tree.nodes.new('ShaderNodeAmbientOcclusion')
        ao.inputs['Distance'].default_value=.78
        ao.samples=32
        emit=tree.nodes.new('ShaderNodeEmission')
        tree.links.new(ao.outputs['AO'],emit.inputs['Color'])
        tree.links.new(emit.outputs[0],output)
        target=tree.nodes.new('ShaderNodeTexImage')
        target.image=img
        tree.nodes.active=target
        restore.append((tree,output,prev,[ao,emit,target]))
    print('Cycles AO • 32 rays • 78 cm',flush=True)
    bpy.ops.object.bake(type='EMIT',margin=MARGIN,margin_type='EXTEND',use_clear=True,
                        uv_layer='UV1',use_selected_to_active=False)
    a=pixels(img)
    for i in range(9):
        x,y=i%3,i//3
        cell=a[y*RES//3:(y+1)*RES//3,x*RES//3:(x+1)*RES//3,0]
        if (cell>.5).mean()<.03: raise ValueError(f'Empty bake {i}')
    write_map('FTR_AO',a,74)
    for tree,output,prev,nodes in restore:
        tree.links.new(prev,output)
        for node in nodes: tree.nodes.remove(node)
    for o in parts:
        o.location=(0,0,0)
        uv=o.data.uv_layers
        uv.active=uv['UV0']
        uv.active.active_render=True
    bpy.ops.object.select_all(action='DESELECT')
    bpy.context.view_layer.update()
