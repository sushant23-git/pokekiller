// Native Zero-Dependency WebGPU GLB (glTF 2.0) Loader
// Loads uncompressed binary .glb models with embedded WebP/PNG textures,
// walks full node hierarchy, auto-grounds (minY -> 0), centers X/Z,
// and normalizes scale to match AETHER BREACH creature heights!

import { m4Create, m4Mul, m4Copy } from '../core/math.js';

const COMP_TYPE_READER = {
  5120: { ctor: Int8Array, size: 1, norm: 127 },
  5121: { ctor: Uint8Array, size: 1, norm: 255 },
  5122: { ctor: Int16Array, size: 2, norm: 32767 },
  5123: { ctor: Uint16Array, size: 2, norm: 65535 },
  5125: { ctor: Uint32Array, size: 4, norm: 1 },
  5126: { ctor: Float32Array, size: 4, norm: 1 },
};
const TYPE_COMPS = { SCALAR: 1, VEC2: 2, VEC3: 3, VEC4: 4, MAT2: 4, MAT3: 9, MAT4: 16 };

function mat4FromTRS(t = [0, 0, 0], q = [0, 0, 0, 1], s = [1, 1, 1]) {
  const [x, y, z, w] = q;
  const x2 = x + x, y2 = y + y, z2 = z + z;
  const xx = x * x2, xy = x * y2, xz = x * z2;
  const yy = y * y2, yz = y * z2, zz = z * z2;
  const wx = w * x2, wy = w * y2, wz = w * z2;
  const out = new Float32Array(16);
  out[0] = (1 - (yy + zz)) * s[0];
  out[1] = (xy + wz) * s[0];
  out[2] = (xz - wy) * s[0];
  out[3] = 0;
  out[4] = (xy - wz) * s[1];
  out[5] = (1 - (xx + zz)) * s[1];
  out[6] = (yz + wx) * s[1];
  out[7] = 0;
  out[8] = (xz + wy) * s[2];
  out[9] = (yz - wx) * s[2];
  out[10] = (1 - (xx + yy)) * s[2];
  out[11] = 0;
  out[12] = t[0]; out[13] = t[1]; out[14] = t[2]; out[15] = 1;
  return out;
}

function readAccessor(json, binBuf, accIdx) {
  const acc = json.accessors[accIdx];
  const bv = json.bufferViews[acc.bufferView];
  const info = COMP_TYPE_READER[acc.componentType];
  const numComp = TYPE_COMPS[acc.type];
  const byteOffset = (bv.byteOffset || 0) + (acc.byteOffset || 0);
  const stride = bv.byteStride || numComp * info.size;
  const count = acc.count;
  const out = new Float32Array(count * numComp);
  const dv = new DataView(binBuf, byteOffset, stride * (count - 1) + numComp * info.size);

  for (let i = 0; i < count; i++) {
    const base = i * stride;
    for (let c = 0; c < numComp; c++) {
      const off = base + c * info.size;
      let val = 0;
      switch (acc.componentType) {
        case 5126: val = dv.getFloat32(off, true); break;
        case 5125: val = dv.getUint32(off, true); break;
        case 5123: val = dv.getUint16(off, true); break;
        case 5122: val = dv.getInt16(off, true); break;
        case 5121: val = dv.getUint8(off); break;
        case 5120: val = dv.getInt8(off); break;
      }
      out[i * numComp + c] = acc.normalized ? val / info.norm : val;
    }
  }
  return { data: out, count, numComp };
}

function readIndices(json, binBuf, accIdx) {
  const acc = json.accessors[accIdx];
  const bv = json.bufferViews[acc.bufferView];
  const byteOffset = (bv.byteOffset || 0) + (acc.byteOffset || 0);
  const count = acc.count;
  const out = new Uint32Array(count);
  const dv = new DataView(binBuf);
  if (acc.componentType === 5125) {
    for (let i = 0; i < count; i++) out[i] = dv.getUint32(byteOffset + i * 4, true);
  } else if (acc.componentType === 5123) {
    for (let i = 0; i < count; i++) out[i] = dv.getUint16(byteOffset + i * 2, true);
  } else {
    for (let i = 0; i < count; i++) out[i] = dv.getUint8(byteOffset + i);
  }
  return out;
}

function computeNormals(positions, indices) {
  const vCount = positions.length / 3;
  const nrm = new Float32Array(positions.length);
  for (let i = 0; i < indices.length; i += 3) {
    const a = indices[i] * 3, b = indices[i + 1] * 3, c = indices[i + 2] * 3;
    const ax = positions[a], ay = positions[a + 1], az = positions[a + 2];
    const ux = positions[b] - ax, uy = positions[b + 1] - ay, uz = positions[b + 2] - az;
    const vx = positions[c] - ax, vy = positions[c + 1] - ay, vz = positions[c + 2] - az;
    const nx = uy * vz - uz * vy;
    const ny = uz * vx - ux * vz;
    const nz = ux * vy - uy * vx;
    nrm[a] += nx; nrm[a + 1] += ny; nrm[a + 2] += nz;
    nrm[b] += nx; nrm[b + 1] += ny; nrm[b + 2] += nz;
    nrm[c] += nx; nrm[c + 1] += ny; nrm[c + 2] += nz;
  }
  for (let i = 0; i < vCount; i++) {
    const o = i * 3;
    const l = Math.hypot(nrm[o], nrm[o + 1], nrm[o + 2]) || 1;
    nrm[o] /= l; nrm[o + 1] /= l; nrm[o + 2] /= l;
  }
  return nrm;
}

function srgbToLinear(c) {
  return c <= 0.04045 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4);
}

export async function loadGLBModel(renderer, url, targetHeight = 2.0) {
  const res = await fetch(url);
  if (!res.ok) throw new Error(`HTTP ${res.status} for ${url}`);
  const arrayBuf = await res.arrayBuffer();
  const dv = new DataView(arrayBuf);
  const magic = dv.getUint32(0, true);
  if (magic !== 0x46546c67) throw new Error(`Invalid GLB magic in ${url}`);

  let offset = 12;
  let json = null;
  let binBuf = null;
  while (offset < arrayBuf.byteLength) {
    const chunkLen = dv.getUint32(offset, true);
    const chunkType = dv.getUint32(offset + 4, true);
    const chunkStart = offset + 8;
    if (chunkType === 0x4e4f534a) {
      const txt = new TextDecoder().decode(new Uint8Array(arrayBuf, chunkStart, chunkLen));
      json = JSON.parse(txt);
    } else if (chunkType === 0x004e4942) {
      binBuf = arrayBuf.slice(chunkStart, chunkStart + chunkLen);
    }
    offset = chunkStart + chunkLen;
  }
  if (!json || !binBuf) throw new Error(`Missing JSON/BIN chunk in ${url}`);

  const device = renderer.device;

  // Decode embedded textures
  const gpuTextures = [];
  if (json.images) {
    for (const img of json.images) {
      try {
        const bv = json.bufferViews[img.bufferView];
        const slice = new Uint8Array(binBuf, bv.byteOffset || 0, bv.byteLength);
        const blob = new Blob([slice], { type: img.mimeType || 'image/webp' });
        const bmp = await createImageBitmap(blob, { colorSpaceConversion: 'none' });
        const tex = device.createTexture({
          size: [bmp.width, bmp.height],
          format: 'rgba8unorm-srgb',
          usage: GPUTextureUsage.TEXTURE_BINDING | GPUTextureUsage.COPY_DST | GPUTextureUsage.RENDER_ATTACHMENT,
        });
        device.queue.copyExternalImageToTexture({ source: bmp }, { texture: tex }, [bmp.width, bmp.height]);
        bmp.close?.();
        gpuTextures.push(tex);
      } catch (e) {
        console.warn('GLB texture decode failed:', url, e);
        gpuTextures.push(null);
      }
    }
  }

  // Walk scene hierarchy to collect mesh primitives + world matrices
  const rawPrims = [];
  let minX = Infinity, minY = Infinity, minZ = Infinity;
  let maxX = -Infinity, maxY = -Infinity, maxZ = -Infinity;

  const visitNode = (nodeIdx, parentMat) => {
    const node = json.nodes[nodeIdx];
    let local;
    if (node.matrix) {
      local = new Float32Array(node.matrix);
    } else {
      local = mat4FromTRS(node.translation, node.rotation, node.scale);
    }
    const world = m4Mul(parentMat, local, m4Create());

    if (node.mesh !== undefined) {
      const mesh = json.meshes[node.mesh];
      for (const prim of mesh.primitives) {
        if (prim.attributes.POSITION === undefined) continue;
        const posAcc = readAccessor(json, binBuf, prim.attributes.POSITION);
        const count = posAcc.count;
        const indices = prim.indices !== undefined
          ? readIndices(json, binBuf, prim.indices)
          : Uint32Array.from({ length: count }, (_, i) => i);

        // Apply world matrix to positions
        const wPos = new Float32Array(count * 3);
        for (let i = 0; i < count; i++) {
          const x = posAcc.data[i * 3], y = posAcc.data[i * 3 + 1], z = posAcc.data[i * 3 + 2];
          const wx = world[0] * x + world[4] * y + world[8] * z + world[12];
          const wy = world[1] * x + world[5] * y + world[9] * z + world[13];
          const wz = world[2] * x + world[6] * y + world[10] * z + world[14];
          wPos[i * 3] = wx; wPos[i * 3 + 1] = wy; wPos[i * 3 + 2] = wz;
          if (wx < minX) minX = wx; if (wy < minY) minY = wy; if (wz < minZ) minZ = wz;
          if (wx > maxX) maxX = wx; if (wy > maxY) maxY = wy; if (wz > maxZ) maxZ = wz;
        }

        // Normals
        let wNrm;
        if (prim.attributes.NORMAL !== undefined) {
          const nAcc = readAccessor(json, binBuf, prim.attributes.NORMAL);
          wNrm = new Float32Array(count * 3);
          for (let i = 0; i < count; i++) {
            const x = nAcc.data[i * 3], y = nAcc.data[i * 3 + 1], z = nAcc.data[i * 3 + 2];
            const nx = world[0] * x + world[4] * y + world[8] * z;
            const ny = world[1] * x + world[5] * y + world[9] * z;
            const nz = world[2] * x + world[6] * y + world[10] * z;
            const l = Math.hypot(nx, ny, nz) || 1;
            wNrm[i * 3] = nx / l; wNrm[i * 3 + 1] = ny / l; wNrm[i * 3 + 2] = nz / l;
          }
        } else {
          wNrm = computeNormals(wPos, indices);
        }

        // UVs + optional KHR_texture_transform
        const matDef = prim.material !== undefined ? json.materials?.[prim.material] : null;
        const pbr = matDef?.pbrMetallicRoughness || {};
        const bcInfo = pbr.baseColorTexture;
        const texTransform = bcInfo?.extensions?.KHR_texture_transform;
        const uvOff = texTransform?.offset || [0, 0];
        const uvScale = texTransform?.scale || [1, 1];
        const uvs = prim.attributes.TEXCOORD_0 !== undefined
          ? readAccessor(json, binBuf, prim.attributes.TEXCOORD_0).data
          : new Float32Array(count * 2);

        // Vertex color
        const vCol = prim.attributes.COLOR_0 !== undefined
          ? readAccessor(json, binBuf, prim.attributes.COLOR_0)
          : null;

        // Material properties
        const bcFactor = pbr.baseColorFactor || [1, 1, 1, 1];
        const rough = pbr.roughnessFactor ?? 0.65;
        const metal = pbr.metallicFactor ?? 0.05;
        const emFactor = matDef?.emissiveFactor || [0, 0, 0];

        let tex = null;
        if (bcInfo !== undefined && json.textures?.[bcInfo.index]) {
          const tDef = json.textures[bcInfo.index];
          const imgIdx = tDef.source
            ?? tDef.extensions?.EXT_texture_webp?.source
            ?? tDef.extensions?.KHR_texture_basisu?.source;
          if (imgIdx !== undefined) tex = gpuTextures[imgIdx] || null;
        }

        // FBX/Phong exports often set metallicFactor=0.4 on organic fur/skin/shells — keep vibrant diffuse!
        const safeMetal = matDef?.extras?.fromFBX ? Math.min(metal, 0.08) : Math.min(metal, 0.18);
        const safeRough = Math.max(0.32, Math.min(rough, 0.85));

        rawPrims.push({
          wPos, wNrm, uvs, uvOff, uvScale, vCol, indices, count, tex,
          baseCol: bcFactor,
          rough: safeRough,
          metal: safeMetal,
          emissive: emFactor,
        });
      }
    }

    if (node.children) {
      for (const ch of node.children) visitNode(ch, world);
    }
  };

  const sceneIdx = json.scene ?? 0;
  const rootNodes = json.scenes?.[sceneIdx]?.nodes || [0];
  const ident = m4Create();
  for (const r of rootNodes) visitNode(r, ident);

  if (!rawPrims.length || !isFinite(minY)) throw new Error(`No geometry in ${url}`);

  // Normalize: center X/Z, plant bottom at y=0, scale height to targetHeight!
  const cx = (minX + maxX) * 0.5;
  const cz = (minZ + maxZ) * 0.5;
  const sizeX = maxX - minX;
  const sizeY = maxY - minY;
  const sizeZ = maxZ - minZ;
  const normScale = targetHeight / Math.max(sizeY, sizeX * 0.55, sizeZ * 0.55, 0.001);

  const parts = [];
  for (const p of rawPrims) {
    const verts = new Float32Array(p.count * 12);
    for (let i = 0; i < p.count; i++) {
      const o = i * 12;
      verts[o]     = (p.wPos[i * 3] - cx) * normScale;
      verts[o + 1] = (p.wPos[i * 3 + 1] - minY) * normScale;
      verts[o + 2] = (p.wPos[i * 3 + 2] - cz) * normScale;
      verts[o + 3] = p.wNrm[i * 3];
      verts[o + 4] = p.wNrm[i * 3 + 1];
      verts[o + 5] = p.wNrm[i * 3 + 2];
      verts[o + 6] = p.uvs[i * 2] * p.uvScale[0] + p.uvOff[0];
      verts[o + 7] = p.uvs[i * 2 + 1] * p.uvScale[1] + p.uvOff[1];
      if (p.vCol) {
        const nc = p.vCol.numComp;
        verts[o + 8]  = p.vCol.data[i * nc];
        verts[o + 9]  = p.vCol.data[i * nc + 1];
        verts[o + 10] = p.vCol.data[i * nc + 2];
        verts[o + 11] = nc >= 4 ? p.vCol.data[i * nc + 3] : 1.0;
      } else {
        verts[o + 8] = 1; verts[o + 9] = 1; verts[o + 10] = 1; verts[o + 11] = 1;
      }
    }

    const vb = device.createBuffer({ size: verts.byteLength, usage: GPUBufferUsage.VERTEX | GPUBufferUsage.COPY_DST });
    device.queue.writeBuffer(vb, 0, verts);
    const ib = device.createBuffer({ size: p.indices.byteLength, usage: GPUBufferUsage.INDEX | GPUBufferUsage.COPY_DST });
    device.queue.writeBuffer(ib, 0, p.indices);

    const texView = (p.tex || renderer.whiteTex).createView();
    const texBG = device.createBindGroup({
      layout: renderer.modelTexBGL,
      entries: [
        { binding: 0, resource: renderer.modelSampler },
        { binding: 1, resource: texView },
      ],
    });

    parts.push({
      vb, ib,
      indexCount: p.indices.length,
      texBG,
      hasTex: p.tex ? 1 : 0,
      baseCol: [p.baseCol[0], p.baseCol[1], p.baseCol[2], p.baseCol[3]],
      rough: p.rough,
      metal: p.metal,
      emissive: p.emissive,
    });
  }

  const hasAnyTex = parts.some((p) => p.hasTex > 0);
  console.log(`[GLB] ${url} loaded: ${parts.length} parts, textured=${hasAnyTex}, h=${(sizeY * normScale).toFixed(2)}m`);
  return {
    parts,
    height: sizeY * normScale,
    radius: Math.max(sizeX, sizeZ) * normScale * 0.45,
  };
}
