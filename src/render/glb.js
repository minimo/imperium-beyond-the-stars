// 同梱の Blender 製 GLB 用。外部ファイルなし、頂点属性は属性ごとに連続配置。
// cockpit.py の量子化した法線には頂点ごとに 2 バイトのパディングがある。
import * as THREE from 'three';

const types = { 5120: Int8Array, 5121: Uint8Array, 5122: Int16Array, 5123: Uint16Array, 5125: Uint32Array, 5126: Float32Array };
const sizes = { SCALAR: 1, VEC2: 2, VEC3: 3, VEC4: 4 };

// build.mjs は deflate-raw で埋め込み、単体の撮影ツールは GLB をそのまま渡す。
export async function unpackGLB(bytes) {
  if (new DataView(bytes.buffer, bytes.byteOffset).getUint32(0, true) === 0x46546c67) return bytes;
  const stream = new Blob([bytes]).stream().pipeThrough(new DecompressionStream('deflate-raw'));
  return new Uint8Array(await new Response(stream).arrayBuffer());
}

export function readGLB(bytes) {
  const length = new DataView(bytes.buffer, bytes.byteOffset).getUint32(12, true);
  const json = JSON.parse(new TextDecoder().decode(bytes.subarray(20, 20 + length)));
  const binary = bytes.byteOffset + 28 + length;
  function attr(index) {
    const a = json.accessors[index], view = json.bufferViews[a.bufferView], Type = types[a.componentType];
    const stride = view.byteStride ? view.byteStride / Type.BYTES_PER_ELEMENT : sizes[a.type];
    const start = binary + (view.byteOffset || 0) + (a.byteOffset || 0);
    return new THREE.BufferAttribute(new Type(bytes.buffer, start, a.count * stride), stride, !!a.normalized);
  }
  return { json, attr };
}
