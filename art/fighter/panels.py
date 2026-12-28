"""機体外板の共通タイル。実寸の凹凸から作った高密度の原型を平面に投影する。"""
import bpy
import numpy as np
from math import pi
import fighter as f

SIZE = 1536
SPAN = 4.0     # m。外装のUV0は1周につき4m
OUT = f.ASSET.parent

def write_map(name, rgb, quality=92, color=False):
    """Blender と WebGL で同じ WebP を使う。色だけ sRGB、データはリニア。"""
    h,w=rgb.shape[:2]
    img=bpy.data.images.new(name,w,h,alpha=False)
    img.colorspace_settings.name='sRGB' if color else 'Non-Color'
    a=np.ones((h,w,4),np.float32)
    a[:,:,:3]=np.clip(rgb,0,1)
    img.pixels.foreach_set(a.ravel())
    img.update()
    img.file_format='WEBP'
    path=OUT/(name+'.webp')
    OUT.mkdir(parents=True,exist_ok=True)
    img.save(filepath=str(path),quality=quality)
    print(name,w,h,path.stat().st_size//1024,'KiB',flush=True)
    bpy.data.images.remove(img)

def pixels(i):
    a=np.empty(len(i.pixels),np.float32)
    i.pixels.foreach_get(a)
    return a.reshape(i.size[1],i.size[0],4)[:,:,:3].copy()

def normal_bake(relief):
    # 768² マスと周囲の延長部分。タイルの対辺と法線が連続するようにする。
    n=SIZE//2
    v=np.arange(-2,n+3,dtype=np.float32)
    y,x=np.meshgrid(v,v,indexing='ij')
    height=sum(np.roll(relief,(i,j),(0,1)) for i in [0,1] for j in [0,1])*.25
    z=height[(y.astype(int)*2)%SIZE,(x.astype(int)*2)%SIZE]
    xyz=np.stack([x*SPAN/n,y*SPAN/n,z],-1).reshape(-1,3)
    stride=len(v)
    ids=np.arange(len(xyz),dtype=np.int32).reshape(x.shape)[:-1,:-1].ravel()
    quad=ids[:,None]+np.array([0,1,stride+1,stride],np.int32)
    high=bpy.data.meshes.new('FTR_Panel_HI')
    high.vertices.add(len(xyz))
    high.vertices.foreach_set('co',xyz.ravel())
    high.loops.add(quad.size)
    high.loops.foreach_set('vertex_index',quad.ravel())
    high.polygons.add(len(ids))
    high.polygons.foreach_set('loop_start',np.arange(len(ids),dtype=np.int32)*4)
    high.polygons.foreach_set('use_smooth',np.ones(len(ids),bool))
    high.update(calc_edges=True)
    lo=bpy.data.meshes.new('FTR_Panel_LO')
    lo.from_pydata([(0,0,0),(SPAN,0,0),(SPAN,SPAN,0),(0,SPAN,0)],[],[(0,1,2,3)])
    uv=lo.uv_layers.new(name='UV0')
    for v,xy in zip(uv.data,[(0,0),(1,0),(1,1),(0,1)]):
        v.uv=xy
    sc=bpy.context.scene
    for mesh in (high,lo):
        obj=bpy.data.objects.new(mesh.name,mesh)
        sc.collection.objects.link(obj)
        obj.select_set(True)
        bpy.context.view_layer.objects.active=obj
    m=bpy.data.materials.new('Transfer')
    if not m.node_tree: m.use_nodes=True
    lo.materials.append(m)
    dst=m.node_tree.nodes.new('ShaderNodeTexImage')
    dst.image=bpy.data.images.new('Tangent',SIZE,SIZE,alpha=False,float_buffer=True)
    dst.image.colorspace_settings.name='Non-Color'
    m.node_tree.nodes.active=dst
    sc.render.engine='CYCLES'
    sc.cycles.samples=1
    sc.cycles.device='CPU'
    print('HI',len(ids)*2,'triangles -> LO 2 triangles',flush=True)
    bpy.ops.object.bake(type='NORMAL',normal_space='TANGENT',use_selected_to_active=True,
                        cage_extrusion=.035,max_ray_distance=.075,margin=0)
    return pixels(dst.image)*2.-1.

def smooth(a,b,x):
    t=np.clip((x-a)/(b-a),0.,1.)
    return t*t*(3.-2.*t)

def make():
    bpy.ops.wm.read_factory_settings(use_empty=True)
    rng=np.random.default_rng(711)
    n=SIZE
    # 周期境界のノイズ。大きな吹きむら、切削痕、最後に塗膜の粒子
    def noise(nx,ny):
        g=rng.standard_normal((ny,nx),dtype=np.float32)
        def axes(k):
            t=np.arange(n,dtype=np.float32)*k/n
            a=t.astype(np.int32)
            return a,(a+1)%k,smooth(0,1,t-a.astype(np.float32))
        a,b,t=axes(nx)
        g=g[:,a]*(1-t)+g[:,b]*t
        a,b,t=axes(ny)
        return g[a]*(1-t[:,None])+g[b]*t[:,None]
    x=(np.arange(n,dtype=np.float32)+.5)*SPAN/n
    y=x[:,None]
    grain=rng.standard_normal((n,n),dtype=np.float32)
    patina=noise(9,13)*.56+noise(43,53)*.33+noise(159,170)*.16
    brush=noise(21,398)*.73+noise(8,129)*.31
    scars=noise(288,264)+grain*.48
    height=patina*.00039
    value=.875+patina*.031+brush*.009+grain*.013
    rough=.46+patina*.083+grain*.026+brush*.039
    metal=np.zeros_like(value)
    ao=np.ones_like(value)
    # 長手方向を飛行軸に合わせる。点検口には落とし込み・留め具・解除スリットを作る。
    rows=[0,.46,1.22,1.56,2.29,3.28,4]
    for j,(a,b) in enumerate(zip(rows,rows[1:])):
        cuts=[[0,.85,2.22,2.8,4],[0,1.64,2.81,4],[0,.52,1.64,3.31,4],
              [0,1.10,2.58,4],[0,.54,2.05,3.32,4],[0,1.49,2.87,4]][j]
        for i,(c,d) in enumerate(zip(cuts,cuts[1:])):
            # マスクは局所的な小領域で計算し、パネルごとに継ぎ目を少し変える
            sl=np.s_[round(a*n/SPAN):round(b*n/SPAN),round(c*n/SPAN):round(d*n/SPAN)]
            u=x[sl[1]]-c
            v=y[sl[0]]-a
            w,h=d-c,b-a
            s=np.minimum(u,w-u)
            t=np.minimum(v,h-v)
            def cut(edge,width,deep):
                line=smooth(width,.0007,edge)
                height[sl]-=deep*line
                value[sl]*=1-.76*smooth(.009,.001,edge)
                rough[sl]+=.22*line
                ao[sl]*=1.-.48*line
                wear=smooth(.5,1.85,scars[sl])*smooth(.012,.002,abs(edge-.012))
                metal[sl]+=wear*.93
                value[sl]+=wear*.15
            edge=np.minimum(np.minimum(s,t),(s+t-.024)*.707)
            cut(abs(edge),.014,.0042)
            value[sl]+=rng.uniform(-.057,.061)
            rough[sl]+=rng.uniform(-.092,.073)
            height[sl]+=rng.uniform(-.00044,.00044)*smooth(0,.028,edge)
            if (i+2*j)%4==1 or (i==1 and j==4):
                # 矩形の点検蓋と、もう一段奥に入ったラッチ
                p,q=w*.48,h*.48
                for cx,cy,rx,ry,rad in [(p,q,min(.328,w*.32),h*.316,.036),(p+w*.11,q,.034,.06,.014)]:
                    uu=abs(u-cx)-rx+rad
                    vv=abs(v-cy)-ry+rad
                    sd=np.hypot(np.maximum(uu,0),np.maximum(vv,0))+np.minimum(np.maximum(uu,vv),0)-rad
                    cut(abs(sd),.012,.0052)
                    mask=smooth(.008,-.008,sd)
                    rough[sl]-=.112*mask
                    value[sl]-=.077*mask
                    height[sl]-=.002*mask
                # 警告用の短い帯と機器番号の小さな目盛
                mark=(abs(v-q+.035)<.033)&(abs(u-p+.079)<.065)
                stripe=np.mod(u+v*.56,.042)<.019
                value[sl]*=1-.62*(mark&stripe)
                value[sl]*=1-.55*((v>q+.021)&(v<q+.056)&(abs(u-p+.079)<.065)&(np.mod(v,.015)<.006))
            # 皿ねじとリベットは塗装の明度・金属露出・法線を一緒に焼く
            uu=np.minimum(s-.04,np.abs(np.mod(u-.04+.083,.166)-.083))
            uu=np.where(s<.10,s-.04,uu)
            ds=np.hypot(uu,t-.04)
            if (i+j)%3:
                ds=np.minimum(ds,np.hypot(s-.04,v-h*.5))
            hole=smooth(.016,.008,ds)
            cut_ring=smooth(.005,.001,abs(ds-.012))
            height[sl]-=.003*cut_ring+.001*hole
            ao[sl]-=.30*cut_ring
            value[sl]-=.44*cut_ring+.15*hole
            metal[sl]+=.89*hole
            rough[sl]-=.16*hole
            if (i+j)%2:
                seam=abs(s-.073)
                value[sl]-=.17*smooth(.005,0,seam)*smooth(.066,.085,t)
    # 塗装が剥がれて現れる下地。各方向へ何本か細く傷を引く
    for _ in range(370):
        i,j=rng.integers(n,size=2)
        l=round(5+85*rng.random()**3)
        u=np.arange(l)
        rows=(j+np.rint(u*rng.normal(0,.42)).astype(int))%n
        line=np.sin(pi*u/l)*rng.uniform(.035,.33)
        metal[rows,(i+u)%n]+=line*2.
        rough[rows,(i+u)%n]-=line*.55
        value[rows,(i+u)%n]-=line
    oxide=np.clip(patina+.25*brush,-1,1)*.026
    rgb=np.stack((value+oxide,value,value-oxide),axis=2)
    write_map('FTR_BaseColor',rgb,89,True)
    write_map('FTR_ORM',np.stack((ao,rough,metal),axis=2),94)
    tangent=normal_bake(height)
    tangent[:,:,0]+=grain*.008
    tangent[:,:,1]+=brush*.017+grain*.009
    tangent/=np.maximum(.001,np.linalg.norm(tangent,axis=-1,keepdims=True))
    write_map('FTR_Normal',tangent*.5+.5,97)
