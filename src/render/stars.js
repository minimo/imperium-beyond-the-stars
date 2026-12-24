// 恒星・コロナ・プロミネンス・パルサー・ブラックホール
import * as THREE from 'three';
import { NOISE } from './glsl.js';
import { STARS } from '../sim/data.js';
import { RNG } from '../sim/rng.js';

const V3 = c => new THREE.Vector3(...c);
export class StarView {
  constructor(type, R, seed, sky) {
    this.type = type; this.R = R; this.g = new THREE.Group(); this.mats = []; const S = STARS[type], col = V3(S.col); this.t0 = seed;
    if (type === 'BH') { this.blackHole(R, sky); return; }
    const compact = type === 'NS' || type === 'PSR' || type === 'WD', act = S.act;
    const surf = this.mat(`varying vec3 vP,vN,vW;void main(){vP=normalize(position);vec4 w=modelMatrix*vec4(position,1.);vW=w.xyz;vN=normalize(mat3(modelMatrix)*normal);gl_Position=projectionMatrix*viewMatrix*w;}`, NOISE + `varying vec3 vP,vN,vW;uniform vec3 col;uniform float time,act,seed,px,big;
void main(){vec3 p=vP;float a=time*.012;p.xz=mat2(cos(a),sin(a),-sin(a),cos(a))*p.xz;vec3 q=p*3.+seed;
 vec3 fl=vec3(fbm(q+vec3(0,time*.018,0),3),fbm(q+vec3(5.2,time*.021,1.3),3),fbm(q+vec3(9.1,-time*.016,4.7),3))-.5;
 float big1=fbm(p*2.4+fl*2.2+seed,4);
 vec2 g=worley(p*(big>.5?9.:22.)+fl*3.+vec3(0,time*.03,0));float gran=smoothstep(.0,.55,g.y-g.x);
 vec2 g2=worley(p*(big>.5?24.:62.)+fl*5.+vec3(time*.05,0,0));float fine=smoothstep(0.,.5,g2.y-g2.x);
 float lat=abs(p.y);float sp=fbm(p*5.5+seed*3.1+vec3(0,time*.004,0),4);float zone=smoothstep(.75,.45,lat)*smoothstep(.02,.16,lat);
 float th=.70-act*.10;float spot=smoothstep(th,th+.05,sp)*zone*step(.2,act);float pen=smoothstep(th-.055,th,sp)*zone*step(.2,act);
 float plage=smoothstep(.56,.72,ridge(p*4.+fl*2.+seed,4))*(.25+act*.6);
 vec3 V=normalize(cameraPosition-vW);float mu=max(dot(normalize(vN),V),0.);
 float b=.50+.32*gran+.16*fine*(1.-.4*act)+.62*(big1-.45);b*=1.-.32*pen;b=mix(b,.10,spot*.88);b+=plage*.42;
 float limb=.30+.70*pow(mu,.55);
 vec3 hot=mix(col,vec3(1.),.30),cool=col*vec3(.90,.46,.28);vec3 c=mix(cool,col,smoothstep(.15,.65,b));c=mix(c,hot,smoothstep(.7,1.25,b));
 c*=b*limb*1.55;c=mix(c*col,c,.35+.65*pow(mu,.5));float rim=pow(max(0.,1.-mu),5.);c+=col*vec3(1.,.55,.4)*rim*.7;
 gl_FragColor=vec4(c*(1.+.0*px),1.);}`, { col: { value: col }, act: { value: act }, big: { value: type === 'RG' || type === 'B' ? 1 : 0 } });
    this.g.add(new THREE.Mesh(new THREE.SphereGeometry(R, 96, 64), surf));
    // コロナ: 流線と揺らぎを持つ外層大気
    this.k = compact ? 9 : type === 'RG' ? 2.6 : 3.4; const cor = this.mat(`varying vec2 vP;uniform float R,k;void main(){vP=position.xy*k;vec4 m=modelViewMatrix*vec4(0.,0.,0.,1.);float d=length(m.xyz);m.xy+=position.xy*R*k;m.z+=0.;gl_Position=projectionMatrix*m;}`, NOISE + `varying vec2 vP;uniform vec3 col;uniform float time,act,seed,cmp;
void main(){float r=length(vP);if(r<.94)discard;float a=atan(vP.y,vP.x);vec2 d=vP/r;float t=time*.05;
 float n=fbm(vec3(d*2.6,seed+t*.35)+vec3(0,0,r*.35),4);float st=fbm(vec3(d*8.5+n,seed*2.+t*.5-r*.55),4);float ray=pow(max(0.,st*1.45-.28),2.2);
 float fall=exp(-(r-1.)*mix(4.2,2.9,act));float e=max(r-1.,0.);
 float i=fall*(.09+.50*ray*(.5+n))+.62*exp(-e*22.)+.10*exp(-e*5.)+cmp*.45*exp(-e*1.6)*.4;
 float edge=smoothstep(K,K*.55,r);i*=edge;vec3 c=mix(col*vec3(1.,.72,.6),mix(col,vec3(1.),.35),clamp(fall*1.2-.3,0.,1.));gl_FragColor=vec4(c*i*1.15,1.);}`.replace(/K/g, this.k.toFixed(2)), { col: { value: col }, act: { value: act }, R: { value: R }, k: { value: this.k }, cmp: { value: compact ? 1 : 0 } }, true);
    const cm = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), cor); cm.frustumCulled = false; cm.renderOrder = 5; this.g.add(cm);
    if (act > 0.2) this.prominences(R, col, act, seed);
    if (type === 'PSR') this.beams(R);
  }
  mat(vs, fs, u, add = false) { const m = new THREE.ShaderMaterial({ vertexShader: vs, fragmentShader: fs, uniforms: { time: { value: 0 }, seed: { value: this.t0 }, px: { value: 0 }, ...u }, ...(add ? { transparent: true, depthWrite: false, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneFactor, side: THREE.DoubleSide } : {}) }); this.mats.push(m); return m; }
  // 磁力線に沿うプロミネンス: 球面上の 2 点を結ぶアーチの束
  prominences(R, col, act, seed) {
    const r = new RNG(Math.floor(seed * 1000)), arcs = 5 + Math.round(act * 7), str = 5, n = arcs * str, g = new THREE.InstancedBufferGeometry(), N = 40, pos = [], idx = []; for (let i = 0; i <= N; i++) { pos.push(i / N, -1, 0, i / N, 1, 0); if (i < N) { const j = i * 2; idx.push(j, j + 1, j + 2, j + 2, j + 1, j + 3); } } g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setIndex(idx);
    const A = [], B = [], C = []; for (let i = 0; i < arcs; i++) { const y = r.range(-0.6, 0.6), a = r.range(0, 6.28), c = Math.sqrt(1 - y * y), ta = r.range(0, 6.28), sp = r.range(0.1, 0.3), h = r.range(0.12, 0.34) * (0.7 + act * 0.5), ph = r.range(0, 60), per = r.range(26, 60), er = r.chance(0.3) ? 1 : 0; for (let k = 0; k < str; k++) { A.push(c * Math.cos(a), y, c * Math.sin(a), ta + r.range(-0.12, 0.12)); B.push(sp * r.range(0.8, 1.2), h * r.range(0.65, 1.15), ph, per); C.push(r.range(0.006, 0.019), r.range(0, 50), r.range(-0.05, 0.05), er); } }
    g.setAttribute('iA', new THREE.InstancedBufferAttribute(new Float32Array(A), 4)); g.setAttribute('iB', new THREE.InstancedBufferAttribute(new Float32Array(B), 4)); g.setAttribute('iC', new THREE.InstancedBufferAttribute(new Float32Array(C), 4)); g.instanceCount = n;
    const m = this.mat(`attribute vec4 iA,iB,iC;uniform float time,R;varying vec2 vU;varying vec3 vL;
vec3 arc(float u,out float lf){vec3 c=iA.xyz,t=normalize(cross(c,vec3(.13,1.,.27))),b=cross(c,t);vec3 d=t*cos(iA.w)+b*sin(iA.w),e=cross(c,d);float q=fract((time+iB.z)/iB.w);lf=smoothstep(0.,.18,q)*smoothstep(1.,.74,q);float gr=.35+.65*smoothstep(0.,.4,q)+iC.w*3.2*smoothstep(.72,1.,q);float a=(u-.5)*2.*iB.x;vec3 s=normalize(c*cos(a)+d*sin(a)+e*iC.z*sin(u*3.14159));float h=pow(sin(u*3.14159),.75)*iB.y*gr;return s*R*(.995+h);}
void main(){float lf,l2;vec3 p=arc(position.x,lf),q=arc(min(1.,position.x+.02),l2),o=arc(max(0.,position.x-.02),l2);vec4 mv=modelViewMatrix*vec4(p,1.);vec3 tg=(modelViewMatrix*vec4(q-o,0.)).xyz;vec3 sd=normalize(cross(tg,mv.xyz)+1e-6);float w=iC.x*R*(1.+.8*sin(position.x*3.14159));mv.xyz+=sd*position.y*w;vU=vec2(position.x,position.y);vL=vec3(lf,iC.y,iC.w*smoothstep(.72,.95,fract((time+iB.z)/iB.w)));gl_Position=projectionMatrix*mv;}`,
      NOISE + `varying vec2 vU;varying vec3 vL;uniform vec3 col;uniform float time;void main(){float e=max(0.,1.-abs(vU.y));float n=fbm(vec3(vU.x*9.-time*.22,vU.y*1.6,vL.y),4);float a=pow(e,1.5)*smoothstep(.28,.75,n)*vL.x*smoothstep(0.,.05,vU.x)*smoothstep(1.,.95,vU.x);vec3 c=mix(col*vec3(1.1,.42,.22),col*vec3(1.2,.9,.7),n*n);gl_FragColor=vec4(c*a*(1.5+vL.z*3.),1.);}`, { col: { value: col }, R: { value: R } }, true);
    const me = new THREE.Mesh(g, m); me.frustumCulled = false; me.renderOrder = 6; this.g.add(me);
  }
  beams(R) { const L = R * 70, g = new THREE.CylinderGeometry(R * 5.5, R * 0.25, L, 24, 1, true); g.translate(0, L / 2 + R, 0); const m = this.mat(`varying vec3 vP,vN,vV;uniform float L;void main(){vP=position;vec4 w=modelViewMatrix*vec4(position,1.);vV=normalize(-w.xyz);vN=normalize(normalMatrix*normal);gl_Position=projectionMatrix*w;}`, NOISE + `varying vec3 vP,vN,vV;uniform float L,time;void main(){float t=clamp(vP.y/L,0.,1.);float f=pow(abs(dot(vN,vV)),2.4);float n=.65+.6*vn(vec3(vP.xz*.35,vP.y*.12-time*5.));gl_FragColor=vec4(vec3(.24,.42,.72)*f*n*pow(max(0.,1.-t),2.2),1.);}`, { L: { value: L } }, true); this.beam = new THREE.Group(); for (const s of [0, Math.PI]) { const b = new THREE.Mesh(g, m); b.rotation.x = s; b.renderOrder = 6; b.frustumCulled = false; this.beam.add(b); } this.beam.rotation.z = 0.7; const h = new THREE.Group(); h.add(this.beam); this.spin = h; this.g.add(h); }
  // ブラックホール: 光線を測地線近似で曲げながら降着円盤と背景を積分する
  blackHole(R, sky) {
    this.k = 11; const rs = R * 0.55; this.rs = rs; const m = this.mat(`varying vec3 vW;uniform float S,rs;void main(){vec4 c=viewMatrix*modelMatrix*vec4(0.,0.,0.,1.);c.xy+=position.xy*S;vec4 w=inverse(viewMatrix)*c;vW=w.xyz;gl_Position=projectionMatrix*c;vec4 f=projectionMatrix*vec4(c.xy,c.z+rs*1.75,1.);if(f.w>0.)gl_Position.z=f.z/f.w*gl_Position.w;}`, NOISE + `varying vec3 vW;uniform vec3 C;uniform float rs,time,S,q;uniform samplerCube sky;uniform mat3 tilt;
vec4 disk(vec3 p,vec3 d){float r=length(p.xz);if(r<2.7||r>9.)return vec4(0.);float a=atan(p.z,p.x);float om=5.2/pow(r,1.5);float ph=a+time*om*.55;float n=fbm(vec3(cos(ph)*r*1.1,r*2.6,sin(ph)*r*1.1),4);float b=vn(vec3(r*6.5,1.,3.))*.55+.55;float dn=smoothstep(2.7,3.3,r)*smoothstep(9.,5.2,r)*(.25+1.5*n*n*b);
 vec3 v=normalize(vec3(p.z,0.,-p.x));float bt=.55/sqrt(r*.5);float dop=pow(max(.05,1.+bt*dot(v,-d)),3.2);float T=pow(3./r,.85);vec3 c=mix(vec3(1.,.30,.06),vec3(1.,.72,.40),smoothstep(.3,.75,T));c=mix(c,vec3(1.,.95,.9),smoothstep(.75,1.05,T));return vec4(c*dn*dop*T*T*3.4,clamp(dn*.95,0.,1.));}
void main(){vec3 ro=tilt*((cameraPosition-C)/rs),rd=tilt*normalize(vW-cameraPosition);float D=length(ro);float b=dot(ro,rd);float edge=S/rs;
 float far=max(0.,-b-edge*1.05);vec3 p=ro+rd*far;vec3 v=rd;vec3 h=cross(p,v);float h2=dot(h,h);float imp=sqrt(h2);if(imp>edge)discard;vec3 col=vec3(0.);float al=0.;bool cap=false;
 for(int i=0;i<130;i++){if(float(i)>q)break;float r2=dot(p,p),r=sqrt(r2);if(r<1.){cap=true;break;}if(r>edge*1.15&&dot(p,v)>0.)break;float st=clamp(r*.11,.045,1.3);if(abs(p.y)<st*1.2&&r<9.5)st*=.55;vec3 ac=-1.5*h2*p/(r2*r2*r);vec3 v2=v+ac*st;vec3 p2=p+v2*st;if(p.y*p2.y<0.){float t=p.y/(p.y-p2.y);vec4 k=disk(mix(p,p2,t),normalize(v2));col+=k.rgb*(1.-al);al+=k.a*(1.-al);}v=v2;p=p2;if(al>.985)break;}
 vec3 bg=cap?vec3(0.):textureCube(sky,transpose(tilt)*normalize(v)).rgb;float f=smoothstep(edge,edge*.72,imp);float hole=cap?1.:0.;col+=bg*(1.-al);float a=max(max(al,hole),f);gl_FragColor=vec4(col*f,a*f);}`, { C: { value: new THREE.Vector3() }, rs: { value: rs }, S: { value: rs * 17 }, sky: { value: sky }, tilt: { value: new THREE.Matrix3().setFromMatrix4(new THREE.Matrix4().makeRotationFromEuler(new THREE.Euler(0.1, 0, 0.16))) }, q: { value: 110 } });
    m.transparent = true; m.blending = THREE.CustomBlending; m.blendSrc = THREE.OneFactor; m.blendDst = THREE.OneMinusSrcAlphaFactor; m.depthWrite = false; this.bh = m; const q = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), m); q.frustumCulled = false; q.renderOrder = 4; this.g.add(q);
    // 奥の物体を隠すための遮蔽球
    this.g.add(new THREE.Mesh(new THREE.SphereGeometry(rs * 1.6, 32, 20), new THREE.MeshBasicMaterial({ colorWrite: false })));
  }
  update(t, wp) { for (const m of this.mats) m.uniforms.time.value = t; if (this.spin) this.spin.rotation.y = t * 1.7; if (this.bh) this.bh.uniforms.C.value.copy(wp); }
  dispose() { this.g.traverse(o => { if (o.geometry) o.geometry.dispose(); }); for (const m of this.mats) m.dispose(); }
}
