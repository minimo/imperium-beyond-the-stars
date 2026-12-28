// art/fighter/fighter.blend → fighter.glb。メートル単位、x=左 y=上 z=前。
// Blender で適用済みの外板・天蓋・遠景用メッシュと、目・噴射口の位置を共有する。
import * as THREE from 'three';
import { readGLB, unpackGLB } from './glb.js';
import GLB from '../assets/fighter/fighter.glb';

const { json, attr } = readGLB(await unpackGLB(GLB));
const nodes = Object.fromEntries(json.nodes.map(n => [n.name, n]));
// 目と噴射口の位置、ノズルの径に応じた噴射の強さを Blender 側に持つ。
export const LEN = 12;
export const fighterEye = style => nodes[style + '.Eye'].translation;
const jets = new Map();
for (const n of json.nodes) {
  if (!n.extras?.power) continue;
  const [style] = n.name.split('.');
  if (!jets.has(style)) jets.set(style, []);
  jets.get(style).push({ at: n.translation, power: n.extras.power });
}
export const fighterJets = style => jets.get(style);

// 艦船用の属性に変換。1=灯火、2=噴射口、6=塗装・金属、7=風防。
// Faction のみ Blender の見本色を出撃時に所属国の色に置き換える。
const paints = json.materials.map(m => {
  const p = m.pbrMetallicRoughness;
  const kind = m.name === 'Visor' ? 7 : m.name === 'Ion' || m.name === 'Core' ? 2 : m.emissiveFactor ? 1 : 6;
  const strength = m.extensions?.KHR_materials_emissive_strength?.emissiveStrength ?? 1;
  const emission = m.emissiveFactor?.map(x => x * strength);
  return { color: p.baseColorFactor, emission, surface: [p.roughnessFactor, p.metallicFactor, m.name.startsWith('Faction.') ? 1 : 0], kind };
});

// 材質ごとのプリミティブを他の艦と同じ非インデックス形式にまとめる。
// 多数の機体を所属国の様式・距離ごとに 1 回の描画で済ませるため、機体ごとにメッシュを作らない。
export function fighterGeometry(style, detail, length = LEN) {
  const names = detail === 'far' ? ['Distance'] : detail === 'seat' ? ['Airframe'] : ['Airframe', 'Canopy'];
  const parts = names.flatMap(name => json.meshes[nodes[style + '.' + name].mesh].primitives);
  const count = parts.reduce((n, p) => n + json.accessors[p.indices].count, 0);
  const g = new THREE.BufferGeometry();
  function buffer(name, size) {
    const a = new THREE.BufferAttribute(new Float32Array(count * size), size);
    g.setAttribute(name, a);
    return a;
  }
  const pos = buffer('position', 3), normal = buffer('normal', 3);
  const color = buffer('aC', 3), surface = buffer('aM', 3), kind = buffer('aK', 1);
  // xy は 4 m で反復する塗装、zw は機体ごとに固有の遮蔽。遠景では確保しない。
  const maps = detail === 'far' ? null : buffer('aSkin', 4);
  let i = 0;
  for (const p of parts) {
    const xyz = attr(p.attributes.POSITION), n = attr(p.attributes.NORMAL), m = paints[p.material];
    const uv = maps && attr(p.attributes.TEXCOORD_0), ao = maps && attr(p.attributes.TEXCOORD_1);
    const c = maps && m.emission || m.color;
    for (const j of attr(p.indices).array) {
      pos.setXYZ(i, xyz.getX(j), xyz.getY(j), xyz.getZ(j));
      normal.setXYZ(i, n.getX(j), n.getY(j), n.getZ(j));
      color.setXYZ(i, c[0], c[1], c[2]);
      if (maps) maps.setXYZW(i, uv.getX(j), uv.getY(j), ao.getX(j), ao.getY(j));
      surface.setXYZ(i, ...m.surface);
      kind.setX(i++, m.kind);
    }
  }
  if (detail === 'seat') {
    const [x, y, z] = fighterEye(style);
    g.translate(-x, -y, -z);
  } else g.scale(length / LEN, length / LEN, length / LEN);
  g.computeBoundingSphere();
  return g;
}
