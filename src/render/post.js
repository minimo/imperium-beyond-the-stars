// 独自ポストプロセス: HDR レンダー → 限定ブルーム → 重力レンズ → トーンマップ/ビネット/グレイン
import * as THREE from 'three';
import { NOISE } from './glsl.js';
const VS = 'varying vec2 vUv;void main(){vUv=uv;gl_Position=vec4(position.xy,0.,1.);}';
export class Post {
  constructor(renderer) {
    this.r = renderer; this.cam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1); this.scene = new THREE.Scene(); this.quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2)); this.quad.frustumCulled = false; this.scene.add(this.quad); this.levels = 6; this.samples = 4; this.mips = [];
    const M = (fs, u) => new THREE.ShaderMaterial({ vertexShader: VS, fragmentShader: fs, uniforms: u, depthTest: false, depthWrite: false });
    this.mBright = M(`varying vec2 vUv;uniform sampler2D t;uniform vec2 px;void main(){vec3 c=vec3(0.);float w=0.;for(int i=0;i<4;i++){vec2 o=vec2(float(i&1)-.5,float(i>>1)-.5)*px;vec3 s=min(texture2D(t,vUv+o).rgb,vec3(40.));if(!(s.r+s.g+s.b<1e4))s=vec3(0.);float k=1./(1.+max(s.r,max(s.g,s.b)));c+=s*k;w+=k;}c/=w;float l=max(c.r,max(c.g,c.b));float q=clamp(l-.95,0.,1.);q=q*q*.5+max(l-1.45,0.);gl_FragColor=vec4(c*q/max(l,1e-4),1.);}`, { t: { value: null }, px: { value: new THREE.Vector2() } });
    this.mDown = M(`varying vec2 vUv;uniform sampler2D t;uniform vec2 px;void main(){vec3 c=texture2D(t,vUv).rgb*.25;c+=(texture2D(t,vUv+px*vec2(1,1)).rgb+texture2D(t,vUv+px*vec2(-1,1)).rgb+texture2D(t,vUv+px*vec2(1,-1)).rgb+texture2D(t,vUv+px*vec2(-1,-1)).rgb)*.125;c+=(texture2D(t,vUv+px*vec2(1.6,0)).rgb+texture2D(t,vUv+px*vec2(-1.6,0)).rgb+texture2D(t,vUv+px*vec2(0,1.6)).rgb+texture2D(t,vUv+px*vec2(0,-1.6)).rgb)*.0625;gl_FragColor=vec4(c,1.);}`, { t: { value: null }, px: { value: new THREE.Vector2() } });
    this.mUp = M(`varying vec2 vUv;uniform sampler2D t,b;uniform vec2 px;uniform float k;void main(){vec3 c=texture2D(t,vUv).rgb*.25;c+=(texture2D(t,vUv+px*vec2(1,0)).rgb+texture2D(t,vUv+px*vec2(-1,0)).rgb+texture2D(t,vUv+px*vec2(0,1)).rgb+texture2D(t,vUv+px*vec2(0,-1)).rgb)*.125;c+=(texture2D(t,vUv+px).rgb+texture2D(t,vUv-px).rgb+texture2D(t,vUv+px*vec2(1,-1)).rgb+texture2D(t,vUv+px*vec2(-1,1)).rgb)*.0625;gl_FragColor=vec4(texture2D(b,vUv).rgb+c*k,1.);}`, { t: { value: null }, b: { value: null }, px: { value: new THREE.Vector2() }, k: { value: 0.8 } });
    this.mOut = M(NOISE + `varying vec2 vUv;uniform sampler2D t,b;uniform float bloom,time,expo,fade,warp;uniform vec2 res;uniform vec4 bh;
vec3 aces(vec3 v){v=mat3(.59719,.07600,.02840,.35458,.90834,.13383,.04823,.01566,.83777)*v;vec3 a=v*(v+.0245786)-.000090537,c=v*(.983729*v+.4329510)+.238081;v=a/c;return clamp(mat3(1.60475,-.10208,-.00327,-.53108,1.10813,-.07276,-.07367,-.00605,1.07602)*v,0.,1.);}
void main(){vec2 uv=vUv;
 if(bh.w>0.){vec2 a=vec2(res.x/res.y,1.);vec2 d=(uv-bh.xy)*a;float r=length(d);float e=bh.z;float k=e*e/max(r,e*.55)*bh.w*smoothstep(e*7.,e*1.5,r)*smoothstep(e*.9,e*1.5,r);uv-=d/max(r,1e-4)*k/a;}
 vec3 c=texture2D(t,uv).rgb;if(!(c.r+c.g+c.b<1e5))c=vec3(0.);vec3 g=texture2D(b,uv).rgb;c+=g*bloom;
 vec2 q=vUv-.5;float v=1.-smoothstep(.35,1.05,length(q*vec2(1.1,1.)))*.55;c*=v*expo;
 c=aces(c*1.55);c=pow(c,vec3(1./2.2));
 float l=dot(c,vec3(.299,.587,.114));float n=h21(floor(vUv*res)+fract(time*7.13)*371.)-.5;c+=n*.021*(1.-l*.7);
 gl_FragColor=vec4(c*fade,1.);}`, { t: { value: null }, b: { value: null }, bloom: { value: 0.05 }, time: { value: 0 }, expo: { value: 1 }, fade: { value: 1 }, warp: { value: 0 }, res: { value: new THREE.Vector2() }, bh: { value: new THREE.Vector4() } });
  }
  resize(w, h, samples, levels) {
    if (this.w === w && this.h === h && this.samples === samples && this.levels === levels && this.main) return; this.dispose(); this.w = w; this.h = h; this.samples = samples; this.levels = levels; const o = { type: THREE.HalfFloatType, minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter, depthBuffer: false };
    this.main = new THREE.WebGLRenderTarget(w, h, { ...o, depthBuffer: true, samples }); this.mips = []; let a = w, b = h; for (let i = 0; i < levels; i++) { a = Math.max(2, a >> 1); b = Math.max(2, b >> 1); this.mips.push({ d: new THREE.WebGLRenderTarget(a, b, o), u: new THREE.WebGLRenderTarget(a, b, o), w: a, h: b }); }
  }
  dispose() { if (this.main) this.main.dispose(); for (const m of this.mips) { m.d.dispose(); m.u.dispose(); } this.mips = []; this.main = null; }
  pass(m, rt) { this.quad.material = m; this.r.setRenderTarget(rt); this.r.render(this.scene, this.cam); }
  finish(time) {
    const m = this.mips; this.mBright.uniforms.t.value = this.main.texture; this.mBright.uniforms.px.value.set(1 / this.w, 1 / this.h); this.pass(this.mBright, m[0].d);
    for (let i = 1; i < m.length; i++) { this.mDown.uniforms.t.value = m[i - 1].d.texture; this.mDown.uniforms.px.value.set(1 / m[i - 1].w, 1 / m[i - 1].h); this.pass(this.mDown, m[i].d); }
    let up = m[m.length - 1].d; for (let i = m.length - 2; i >= 0; i--) { const u = this.mUp.uniforms; u.t.value = up.texture; u.b.value = m[i].d.texture; u.px.value.set(1 / m[i + 1].w, 1 / m[i + 1].h); u.k.value = 0.82; this.pass(this.mUp, m[i].u); up = m[i].u; }
    const u = this.mOut.uniforms; u.t.value = this.main.texture; u.b.value = up.texture; u.time.value = time % 100; u.res.value.set(this.w, this.h); this.pass(this.mOut, null);
  }
}
