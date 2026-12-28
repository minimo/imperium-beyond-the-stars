// 近景・操縦席共通の外装。遠景にはマップを渡さず従来の艦船シェーダーで描く。
import * as THREE from 'three';
import { NOISE } from './glsl.js';
import { LIGHT, LU_, SHIP_SHADOW } from './shipmat.js';
import baseColor from '../assets/fighter/FTR_BaseColor.webp';
import normal from '../assets/fighter/FTR_Normal.webp';
import orm from '../assets/fighter/FTR_ORM.webp';
import contact from '../assets/fighter/FTR_AO.webp';

let shared;
function maps() {
  if (shared) return shared;
  const loader = new THREE.TextureLoader(), ready = { value: false };
  let pending = 4;
  function map(url, tiled = true) {
    const tex = loader.load(url, () => { ready.value = --pending === 0; });
    tex.flipY = false; // glTF の V は上端がゼロ
    if (url === baseColor) tex.colorSpace = THREE.SRGBColorSpace;
    if (tiled) tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
    tex.anisotropy = tiled ? 4 : 2;
    return { value: tex };
  }
  shared = { tPaint: map(baseColor), tRelief: map(normal), tORM: map(orm), tContact: map(contact, false), uCoated: ready };
  return shared;
}

const varying = /* glsl */`
varying vec3 vP,vN,vC,vM,vTrim;
varying vec4 vSkin;
varying float vK;
#ifndef SEAT
varying vec4 vSh;
varying vec3 vState;
#endif
`;
const vertexShader = varying + /* glsl */`
attribute vec3 aC,aM;
attribute vec4 aSkin;
attribute float aK;
#ifdef SEAT
uniform vec3 uTrim;
#else
attribute vec3 iCol;
attribute vec4 iSt,iMi;
uniform mat4 uShM;
#endif
void main(){
  vC=aC;vM=aM;vK=aK;vSkin=aSkin;
#ifdef SEAT
  vP=position;vN=normal;vTrim=uTrim;
#else
  mat4 body=modelMatrix*instanceMatrix;
  vP=(body*vec4(position,1.)).xyz;
  vN=normalize(mat3(body)*normal);vTrim=iCol;
  vSh=uShM*vec4(vP,1.);
  vState=vec3(iSt.x,iMi.x,iMi.z);
#endif
  gl_Position=projectionMatrix*viewMatrix*vec4(vP,1.);
}`;

const fragmentShader = NOISE + LIGHT + varying + /* glsl */`
uniform sampler2D tPaint,tRelief,tORM,tContact;
uniform bool uCoated;
uniform samplerCube tGalaxy;
uniform mat3 uSkyBasis;
uniform float uDet;
#ifdef SEAT
uniform vec3 uHead,uL,uFd[2],uFe[2];
uniform mat3 uBody;
uniform float uGun;
#else
uniform float uTime,uShOn;
uniform sampler2D uSh;
${SHIP_SHADOW}
#endif
// 投影後の位置とUVの勾配で接線を再構成。GLB の V 軸だけを Blender の向きに戻す。
vec3 relief(vec3 N,vec2 st,vec3 bump){
  vec3 px=dFdx(vP),py=dFdy(vP);
  vec2 a=dFdx(st),b=dFdy(st);
  float det=a.x*b.y-b.x*a.y;
  vec3 T=(px*b.y-py*a.y)*sign(det);
  T-=N*dot(N,T);
  T*=inversesqrt(max(dot(T,T),1e-30));
  vec3 B=cross(N,T)*sign(det);
  return normalize(N*max(.25,bump.z)+.87*(T*bump.x-B*bump.y));
}
// 空のキューブマップを再利用し、鏡面ほど細い星の反射を残す。
vec3 reflected(vec3 N,vec3 V,vec3 L,vec3 albedo,float ro,float metal,float ao,bool glass){
  vec3 R=reflect(-V,N);
  float nv=clamp(dot(N,V),0.,1.);
  vec3 F0=mix(vec3(.04),albedo,metal);
  vec3 F=F0+(max(F0,vec3(1.-ro))-F0)*pow(1.-nv,5.);
  vec3 env=textureLod(tGalaxy,uSkyBasis*R,clamp(ro*8.7,1.,8.)).rgb;
  float blur=ro*ro;
  // 恒星を向く縁には暖色の反射、反対側には銀河面の青い細い照り返し。
  vec3 gal=uSkyBasis*R;
  float band=exp(-abs(gal.y+.11)/(.024+.28*blur));
  vec3 bounce=vec3(.26,.53,.9)*band*(.34+.58*gal.z*gal.z);
  bounce+=uStarC*pow(max(0.,dot(R,L)),11./(.2+blur))*.31;
  vec3 sky=(env*3.2+bounce+uAmb*2.)*F;
  if(glass) sky+=vec3(.023,.116,.192)*(.16+pow(1.-nv,2.))+.12*env;
  return sky*smoothstep(.0,.88,ao);
}
void main(){
#ifdef SEAT
  if(abs(vP.x)<.55&&vP.z>-.72&&vP.z<1.05&&vP.y>-1.3)discard;
  vec3 V=normalize(uHead-vP),L=uL;
  float damage=0.,drive=.8;
#else
  vec3 V=normalize(cameraPosition-vP),L=normalize(uStar-vP);
  float damage=vState.x,drive=vState.z;
#endif
  vec3 G=normalize(vN)*(gl_FrontFacing?1.:-1.);
  vec2 st=vSkin.xy;
  bool glass=vK>6.5;
  vec3 alb=vM.z>.5?vTrim:vC;
  float ro=vM.x,me=vM.y;
  // UV1 の遮蔽と UV0 の浅い溝を分ける。余白を越える縮小率では接触影を消す。
  float px=length(fwidth(vSkin.zw))*2048.;
  float contact=mix(textureLod(tContact,vSkin.zw,clamp(log2(max(px,1.)),0.,1.)).r,
                    1.,smoothstep(1.8,6.,px));
  vec3 p=texture2D(tPaint,st).rgb,m=texture2D(tORM,st).rgb;
  vec3 n=relief(G,st,texture2D(tRelief,st).xyz*2.-1.);
  vec3 d=fwidth(n);
  if(vK<2.5){
    float flame=vK>1.5?.36+.47*drive:1.;
    gl_FragColor=vec4(vC*flame*(1.-damage*.42),1.);
    return;
  }
  vec3 N=G;
  float ao=uCoated?mix(.18,1.,contact):1.;
  if(uCoated&&!glass&&vM.x<.59){
    N=n;
    float grain=0.;
    if(uDet>.5)grain=(vn(vec3(st*495.,.37))-.5)*(1.-smoothstep(.0008,.004,length(fwidth(st))));
    alb=mix(alb*mix(vec3(1.),p,.91),vec3(.32,.346,.374),m.b);
    ro=clamp(ro+m.g-.46+grain*.16,.15,.94);
    ro=sqrt(min(.95,ro*ro+min(.14,dot(d,d)*.25)));
    me=max(me,m.b);
    ao*=m.r;
  }
  vec3 burn=vec3(0.);
#ifndef SEAT
  if(damage>.02){
    float f=fbm(vec3(st*16.,vState.y),4);
    float s=smoothstep(.76-damage*.48,.85-damage*.48,f)*smoothstep(.02,.22,damage);
    alb*=1.-s*.91;ro=mix(ro,.9,s);me*=1.-s;
    burn=vec3(1.,.205,.026)*s*pow(f,8.)*damage*(1.+.42*sin(uTime*12.+f*28.));
  }
  float sh=shadow(G,L)*occl(vP,L);
  vec3 W=N,Q=V,H=L;
#else
  float sh=1.;
  vec3 W=uBody*N,Q=uBody*V,H=uBody*L;
#endif
  vec3 col=brdf(N,V,L,alb,ro,me)*uStarC*sh*mix(.71,1.,ao);
  vec3 diff=alb*(1.-.91*me);
  col+=diff*ao*(uAmb*(2.3+.89*W.y)+vec3(.032,.046,.068));
  col+=reflected(W,Q,H,alb,ro,me,ao,glass);
#ifdef SEAT
  for(int i=0;i<2;i++)col+=brdf(N,V,uFd[i],alb,ro,me)*uFe[i];
  col+=diff*vec3(1.,.7,.35)*uGun*1.4*smoothstep(-.4,1.,N.z);
#else
  if(uStar2C.r+uStar2C.g>.001)col+=brdf(N,V,normalize(uStar2-vP),alb,ro,me)*uStar2C;
  for(int i=0;i<4;i++){
    if(uFl[i].w<=0.)continue;
    vec3 q=uFl[i].xyz-vP;
    col+=brdf(N,V,normalize(q),alb,ro,me)*uFlC[i]/(1.+dot(q,q)*uFl[i].w);
  }
#endif
  gl_FragColor=vec4(col+burn,1.);
}`;

// 光源の方向は操縦席では機体座標、外観ではワールド座標。反射だけはどちらも同じ空を使う。
export function fighterMaterial(seat) {
  return new THREE.ShaderMaterial({
    vertexShader, fragmentShader, defines: seat ? { SEAT: 1 } : {},
    side: seat ? THREE.DoubleSide : THREE.FrontSide,
    uniforms: { ...LU_, ...maps(), tGalaxy: { value: null }, uSkyBasis: { value: new THREE.Matrix3() },
      ...(seat && { uBody: { value: new THREE.Matrix3() }, uHead: seat.uHead, uL: seat.uL, uTrim: seat.uTrim,
        uGun: seat.uGun, uFd: seat.uFd, uFe: seat.uFe }) },
  });
}
