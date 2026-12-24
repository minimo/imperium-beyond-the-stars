// 動的バッチ: ビルボード(発光・爆発・ガス)と線分(弾体・レーザー・航跡)。各 1 ドローコール。
import * as THREE from 'three';
import { NOISE } from './glsl.js';

export class Sprites {
  constructor(max, additive = true) {
    this.max = max; this.n = 0; const g = this.g = new THREE.InstancedBufferGeometry(), q = new THREE.PlaneGeometry(2, 2); g.index = q.index; g.setAttribute('position', q.attributes.position);
    this.a = new THREE.InstancedBufferAttribute(new Float32Array(max * 4), 4).setUsage(THREE.DynamicDrawUsage); this.b = new THREE.InstancedBufferAttribute(new Float32Array(max * 4), 4).setUsage(THREE.DynamicDrawUsage); this.c = new THREE.InstancedBufferAttribute(new Float32Array(max * 4), 4).setUsage(THREE.DynamicDrawUsage);
    g.setAttribute('iA', this.a); g.setAttribute('iB', this.b); g.setAttribute('iC', this.c); g.instanceCount = 0;
    this.mesh = new THREE.Mesh(g, new THREE.ShaderMaterial({
      transparent: true, depthWrite: false, blending: THREE.CustomBlending, blendEquation: THREE.AddEquation, blendSrc: THREE.OneFactor, blendDst: additive ? THREE.OneFactor : THREE.OneMinusSrcAlphaFactor, uniforms: { px: { value: 0.001 }, time: { value: 0 }, sun: { value: new THREE.Vector3() } },
      vertexShader: `attribute vec4 iA,iB,iC;varying vec2 vP;varying vec4 vB,vC;uniform float px;
void main(){vP=position.xy;vB=iB;vC=iC;vec4 m=modelViewMatrix*vec4(iA.xyz,1.);float s=iA.w;float mn=-m.z*px*(iC.x<.5?1.1:.6);float k=1.;if(s<mn){k=s/mn;s=mn;}vB.rgb*=k*k;
float a=iC.z;mat2 r=mat2(cos(a),sin(a),-sin(a),cos(a));m.xy+=r*position.xy*s;if(iC.x<1.5)m.z+=min(s*.6,-m.z*.3);gl_Position=projectionMatrix*m;if(iA.w<=0.)gl_Position=vec4(2.,2.,2.,1.);}`,
      fragmentShader: NOISE + `varying vec2 vP;varying vec4 vB,vC;uniform float time;
// iC = (種類, 寿命 0..1, 回転, シード)
void main(){float r=length(vP);if(r>1.)discard;float t=vC.x,q=vC.y,sd=vC.w;vec3 c=vB.rgb;float a=0.;
 if(t<.5){float f=1.-r;a=f*f*f+.9*exp(-r*r*42.);}
 else if(t<1.5){float f=1.-r;a=f*f*.35*f+exp(-r*r*60.);float s=exp(-abs(vP.y)*46.)*pow(max(0.,1.-abs(vP.x)),3.)+.45*exp(-abs(vP.x)*70.)*pow(max(0.,1.-abs(vP.y)),4.);a+=s*.8;}
 else if(t<2.5){ // 爆発生成物: 複数段階で白熱→橙→暗赤
  vec3 p=vec3(vP*1.7,sd*7.+q*1.3);float n=fbm(p*1.6+vec3(0,0,sd),4),n2=ridge(p*2.4+n,3);float e=1.-smoothstep(.18+.75*n,.32+.8*n,r+q*.22);float h=clamp((1.-q*1.25)*1.35+n2*.7-r*.75,0.,1.6);
  vec3 hot=mix(vec3(.5,.05,.012),vec3(1.,.36,.08),smoothstep(.1,.55,h));hot=mix(hot,vec3(1.,.84,.55),smoothstep(.55,1.15,h));c*=hot*(.25+2.6*h*h);a=e*pow(max(0.,1.-q),1.4);}
 else if(t<3.5){float w=.05+.09*(1.-q);a=exp(-pow((r-.88)/w,2.))*(1.-q)*(.6+.8*vn(vec3(vP*4.,sd*9.)));}
 else if(t<4.5){float n=fbm(vec3(vP*1.5,sd*9.+q*.8),4);a=smoothstep(.95,.0,r+(.5-n)*.8)*n*(1.-q)*(1.-q);} // ガス
 else {float g=abs(vP.y);a=exp(-g*g*900./(.1+1.-abs(vP.x)))*(1.-abs(vP.x));}
 gl_FragColor=vec4(c*a*vB.a,a*vB.a);}` }));
    this.mesh.frustumCulled = false; this.mesh.renderOrder = 20;
  }
  add(x, y, z, s, r, g, b, al, type = 0, q = 0, rot = 0, seed = 0) { const i = this.n; if (i >= this.max) return; this.n++; const j = i * 4, A = this.a.array, B = this.b.array, C = this.c.array; A[j] = x; A[j + 1] = y; A[j + 2] = z; A[j + 3] = s; B[j] = r; B[j + 1] = g; B[j + 2] = b; B[j + 3] = al; C[j] = type; C[j + 1] = q; C[j + 2] = rot; C[j + 3] = seed; }
  flush() { this.g.instanceCount = this.n; for (const k of [this.a, this.b, this.c]) { k.clearUpdateRanges(); k.addUpdateRange(0, this.n * 4); k.needsUpdate = true; } this.last = this.n; this.n = 0; }
}
export class Lines {
  constructor(max) {
    this.max = max; this.n = 0; const g = this.g = new THREE.InstancedBufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(new Float32Array([0, -1, 0, 1, -1, 0, 1, 1, 0, 0, 1, 0]), 3)); g.setIndex([0, 1, 2, 0, 2, 3]);
    const mk = n => new THREE.InstancedBufferAttribute(new Float32Array(max * n), n).setUsage(THREE.DynamicDrawUsage); this.a = mk(4); this.b = mk(4); this.c = mk(4); g.setAttribute('iA', this.a); g.setAttribute('iB', this.b); g.setAttribute('iC', this.c); g.instanceCount = 0;
    this.mesh = new THREE.Mesh(g, new THREE.ShaderMaterial({
      transparent: true, depthWrite: false, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneFactor, uniforms: { px: { value: 0.001 } },
      vertexShader: `attribute vec4 iA,iB,iC;varying vec2 vU;varying vec4 vC;varying float vH;uniform float px;
void main(){vec4 a=modelViewMatrix*vec4(iA.xyz,1.),b=modelViewMatrix*vec4(iB.xyz,1.);float nz=-.01;if(a.z>nz&&b.z>nz){gl_Position=vec4(2.,2.,2.,1.);return;}
if(a.z>nz){float t=(nz-a.z)/(b.z-a.z);a=mix(a,b,t);}else if(b.z>nz){float t=(nz-b.z)/(a.z-b.z);b=mix(b,a,t);}
vec4 p=mix(a,b,position.x);vec2 d=b.xy/-b.z-a.xy/-a.z;float l=length(d);d=l>1e-7?d/l:vec2(1.,0.);float w=iA.w;float mn=-p.z*px*.75;float k=1.;if(w<mn){k=w/mn;w=mn;}p.xy+=vec2(-d.y,d.x)*position.y*w;p.xy+=d*(position.x*2.-1.)*w;
vU=vec2(position.x,position.y);vC=iC;vC.rgb*=k;vH=iB.w;gl_Position=projectionMatrix*p;}`,
      fragmentShader: `varying vec2 vU;varying vec4 vC;varying float vH;void main(){float e=abs(vU.y);float a=pow(max(0.,1.-e),2.2)+exp(-e*e*30.)*.9;a*=mix(1.,vU.x*vU.x,vH);gl_FragColor=vec4(vC.rgb*a*vC.a,1.);}` }));
    this.mesh.frustumCulled = false; this.mesh.renderOrder = 21;
  }
  // 先頭が (bx..)、fade=1 で尾が消える
  add(ax, ay, az, bx, by, bz, w, r, g, b, al = 1, fade = 0) { const i = this.n; if (i >= this.max) return; this.n++; const j = i * 4, A = this.a.array, B = this.b.array, C = this.c.array; A[j] = ax; A[j + 1] = ay; A[j + 2] = az; A[j + 3] = w; B[j] = bx; B[j + 1] = by; B[j + 2] = bz; B[j + 3] = fade; C[j] = r; C[j + 1] = g; C[j + 2] = b; C[j + 3] = al; }
  flush() { this.g.instanceCount = this.n; for (const k of [this.a, this.b, this.c]) { k.clearUpdateRanges(); k.addUpdateRange(0, this.n * 4); k.needsUpdate = true; } this.last = this.n; this.n = 0; }
}
