// Custom WebGPU Renderer for AETHER BREACH
// Multi-pass HDR pipeline:
//   1. 2048×2048 Directional Shadow Map (PCF 3×3)
//   2. Dynamic Sky Dome (scattering, clouds, stars, lightning, aurora)
//   3. Instanced Cook-Torrance GGX PBR World & Articulated Creatures
//   4. Transparent Glass / Containment Energy Shells
//   5. Animated Water, Waterfalls & Molten Magma Pass
//   6. Depth-Cleared First-Person Armored Trainer + Weapon Viewmodel Pass
//   7. GPU-Instanced Additive Particles, Beams, Sparks & Shockwaves
//   8. Half-res HDR Bloom Extract + Separable H/V Gaussian Blur
//   9. ACES Filmic Tone Mapping + Lens CA + Vignette + Damage/Capture Pulse + Grain

import { SHADOW_WGSL, SKY_WGSL, PBR_WGSL, WATER_WGSL, VIEWMODEL_WGSL, PARTICLE_WGSL, POST_WGSL, TEXTURED_PBR_WGSL } from './shaders.js';
import { createStandardMeshes } from './geometry.js';
import { createPBRTextureArrays } from './textures.js';
import { m4Create, m4Invert, m4LookAt, m4Mul, m4Ortho, m4Perspective, v3Norm } from '../core/math.js';

export const INSTANCE_FLOATS = 32; // 128 bytes per instance
export const INSTANCE_BYTES = INSTANCE_FLOATS * 4;
const FRAME_BYTES = 1200; // aligned to 16 bytes (actual data 1184 bytes)
const SHADOW_SIZE = 2048;

export class WebGPURenderer {
  constructor(canvas) {
    this.canvas = canvas;
    this.device = null;
    this.context = null;
    this.format = 'bgra8unorm';
    this.hdrFormat = 'rgba16float';
    this.meshes = new Map();
    this.staticBatches = [];   // [{ meshKey, instances: Float32Array, count, buffer }]
    this.staticGlass = [];
    this.staticWater = [];
    this.dynamicMap = new Map(); // meshKey -> { arr: Float32Array, count: number }
    this.glassMap = new Map();
    this.vmMap = new Map();
    this.modelDraws = [];
    this.frameData = new ArrayBuffer(FRAME_BYTES);
    this.frameF32 = new Float32Array(this.frameData);
    this.frameU32 = new Uint32Array(this.frameData);
    this.pointLights = [];
    this.width = 1280;
    this.height = 720;
    this.ready = false;
    this.drawCalls = 0;
    this.instanceCount = 0;
  }

  async init() {
    if (!navigator.gpu) {
      throw new Error('WebGPU is not supported in this browser. Please open in Chrome 113+ or Edge 113+ with hardware acceleration enabled.');
    }
    const adapter = await navigator.gpu.requestAdapter({ powerPreference: 'high-performance' })
      || await navigator.gpu.requestAdapter();
    if (!adapter) {
      throw new Error('No WebGPU-compatible GPU adapter was found on this system.');
    }
    this.device = await adapter.requestDevice();
    this.device.lost.then((info) => console.error('WebGPU device lost:', info.message));

    this.context = this.canvas.getContext('webgpu');
    this.format = navigator.gpu.getPreferredCanvasFormat();
    this.context.configure({
      device: this.device,
      format: this.format,
      alphaMode: 'opaque',
    });

    // Texture arrays
    this.textures = createPBRTextureArrays(this.device);

    // Frame uniform buffer + VM uniform buffer
    this.frameBuffer = this.device.createBuffer({
      size: FRAME_BYTES,
      usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST,
    });
    this.vmBuffer = this.device.createBuffer({
      size: 64,
      usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST,
    });

    // Shadow map
    this.shadowTex = this.device.createTexture({
      size: [SHADOW_SIZE, SHADOW_SIZE],
      format: 'depth32float',
      usage: GPUTextureUsage.RENDER_ATTACHMENT | GPUTextureUsage.TEXTURE_BINDING,
    });
    this.shadowView = this.shadowTex.createView();
    this.shadowSampler = this.device.createSampler({ compare: 'less', magFilter: 'linear', minFilter: 'linear' });

    // Shared samplers + 1x1 white fallback texture for GLB models
    this.linearSampler = this.device.createSampler({ magFilter: 'linear', minFilter: 'linear', addressModeU: 'clamp-to-edge', addressModeV: 'clamp-to-edge' });
    this.modelSampler = this.device.createSampler({ magFilter: 'linear', minFilter: 'linear', addressModeU: 'repeat', addressModeV: 'repeat' });
    this.whiteTex = this.device.createTexture({
      size: [1, 1],
      format: 'rgba8unorm-srgb',
      usage: GPUTextureUsage.TEXTURE_BINDING | GPUTextureUsage.COPY_DST,
    });
    this.device.queue.writeTexture({ texture: this.whiteTex }, new Uint8Array([255, 255, 255, 255]), { bytesPerRow: 4 }, [1, 1, 1]);

    // Build all GPU pipelines
    this._buildPipelines();

    // Dynamic uniform buffer pool for textured GLB Pokémon models & textured city geometry (256-byte aligned slots, up to 512 draws/frame)
    this.maxModelSlots = 512;
    this.modelStride = 256;
    this.modelStage = new Float32Array((this.maxModelSlots * this.modelStride) / 4);
    this.modelUBO = this.device.createBuffer({
      size: this.maxModelSlots * this.modelStride,
      usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST,
    });
    this.modelUniformBG = this.device.createBindGroup({
      layout: this.modelUniformBGL,
      entries: [{ binding: 0, resource: { buffer: this.modelUBO, offset: 0, size: 128 } }],
    });

    // Standard reusable meshes
    const std = createStandardMeshes();
    for (const [k, m] of Object.entries(std)) this.uploadMesh(k, m);

    // Pre-allocate dynamic instance buffers (shared per-pass pool)
    this.dynInstanceBuffer = this._createInstanceBuffer(4096);
    this.glassInstanceBuffer = this._createInstanceBuffer(512);
    this.vmInstanceBuffer = this._createInstanceBuffer(256);
    this.particleBuffer = this.device.createBuffer({
      size: 4096 * 48, // 4096 particles * 12 floats
      usage: GPUBufferUsage.VERTEX | GPUBufferUsage.COPY_DST,
    });

    // Temporary CPU staging arrays
    this.dynStage = new Float32Array(4096 * INSTANCE_FLOATS);
    this.glassStage = new Float32Array(512 * INSTANCE_FLOATS);
    this.vmStage = new Float32Array(256 * INSTANCE_FLOATS);

    this.resize();
    this.ready = true;
  }

  _createInstanceBuffer(maxInstances) {
    return this.device.createBuffer({
      size: maxInstances * INSTANCE_BYTES,
      usage: GPUBufferUsage.VERTEX | GPUBufferUsage.COPY_DST,
    });
  }

  _buildPipelines() {
    const d = this.device;

    const vertexBuffers = [
      {
        arrayStride: 48,
        stepMode: 'vertex',
        attributes: [
          { shaderLocation: 0, offset: 0, format: 'float32x3' },
          { shaderLocation: 1, offset: 12, format: 'float32x3' },
          { shaderLocation: 2, offset: 24, format: 'float32x2' },
          { shaderLocation: 3, offset: 32, format: 'float32x4' },
        ],
      },
      {
        arrayStride: INSTANCE_BYTES,
        stepMode: 'instance',
        attributes: [
          { shaderLocation: 4, offset: 0, format: 'float32x4' },
          { shaderLocation: 5, offset: 16, format: 'float32x4' },
          { shaderLocation: 6, offset: 32, format: 'float32x4' },
          { shaderLocation: 7, offset: 48, format: 'float32x4' },
          { shaderLocation: 8, offset: 64, format: 'float32x4' },
          { shaderLocation: 9, offset: 80, format: 'float32x4' },
          { shaderLocation: 10, offset: 96, format: 'float32x4' },
          { shaderLocation: 11, offset: 112, format: 'float32x4' },
        ],
      },
    ];

    // 1. Frame bind group (uniform only)
    this.frameOnlyBGL = d.createBindGroupLayout({
      entries: [{ binding: 0, visibility: GPUShaderStage.VERTEX | GPUShaderStage.FRAGMENT, buffer: { type: 'uniform' } }],
    });
    this.frameOnlyBG = d.createBindGroup({
      layout: this.frameOnlyBGL,
      entries: [{ binding: 0, resource: { buffer: this.frameBuffer } }],
    });

    // 2. PBR Frame bind group (uniform + shadow map)
    this.pbrFrameBGL = d.createBindGroupLayout({
      entries: [
        { binding: 0, visibility: GPUShaderStage.VERTEX | GPUShaderStage.FRAGMENT, buffer: { type: 'uniform' } },
        { binding: 1, visibility: GPUShaderStage.FRAGMENT, texture: { sampleType: 'depth' } },
        { binding: 2, visibility: GPUShaderStage.FRAGMENT, sampler: { type: 'comparison' } },
      ],
    });
    this.pbrFrameBG = d.createBindGroup({
      layout: this.pbrFrameBGL,
      entries: [
        { binding: 0, resource: { buffer: this.frameBuffer } },
        { binding: 1, resource: this.shadowView },
        { binding: 2, resource: this.shadowSampler },
      ],
    });

    // 3. PBR texture arrays bind group
    this.texBGL = d.createBindGroupLayout({
      entries: [
        { binding: 0, visibility: GPUShaderStage.FRAGMENT, sampler: { type: 'filtering' } },
        { binding: 1, visibility: GPUShaderStage.FRAGMENT, texture: { sampleType: 'float', viewDimension: '2d-array' } },
        { binding: 2, visibility: GPUShaderStage.FRAGMENT, texture: { sampleType: 'float', viewDimension: '2d-array' } },
        { binding: 3, visibility: GPUShaderStage.FRAGMENT, texture: { sampleType: 'float', viewDimension: '2d-array' } },
      ],
    });
    this.texBG = d.createBindGroup({
      layout: this.texBGL,
      entries: [
        { binding: 0, resource: this.textures.sampler },
        { binding: 1, resource: this.textures.albedoView },
        { binding: 2, resource: this.textures.normalView },
        { binding: 3, resource: this.textures.ormView },
      ],
    });

    // Shadow pipeline
    const shMod = d.createShaderModule({ code: SHADOW_WGSL });
    this.shadowPipeline = d.createRenderPipeline({
      layout: d.createPipelineLayout({ bindGroupLayouts: [this.frameOnlyBGL] }),
      vertex: { module: shMod, entryPoint: 'vsShadow', buffers: vertexBuffers },
      primitive: { topology: 'triangle-list', cullMode: 'back' },
      depthStencil: { format: 'depth32float', depthWriteEnabled: true, depthCompare: 'less' },
    });

    // Sky pipeline
    const skyMod = d.createShaderModule({ code: SKY_WGSL });
    this.skyPipeline = d.createRenderPipeline({
      layout: d.createPipelineLayout({ bindGroupLayouts: [this.frameOnlyBGL] }),
      vertex: { module: skyMod, entryPoint: 'vsSky' },
      fragment: { module: skyMod, entryPoint: 'fsSky', targets: [{ format: this.hdrFormat }] },
      primitive: { topology: 'triangle-list' },
      depthStencil: { format: 'depth24plus', depthWriteEnabled: false, depthCompare: 'less-equal' },
    });

    // Opaque PBR pipeline
    const pbrMod = d.createShaderModule({ code: PBR_WGSL });
    const pbrLayout = d.createPipelineLayout({ bindGroupLayouts: [this.pbrFrameBGL, this.texBGL] });
    this.pbrPipeline = d.createRenderPipeline({
      layout: pbrLayout,
      vertex: { module: pbrMod, entryPoint: 'vsPBR', buffers: vertexBuffers },
      fragment: { module: pbrMod, entryPoint: 'fsPBR', targets: [{ format: this.hdrFormat }] },
      primitive: { topology: 'triangle-list', cullMode: 'back' },
      depthStencil: { format: 'depth24plus', depthWriteEnabled: true, depthCompare: 'less' },
    });

    // Textured GLB Model PBR pipeline (for authentic Pokemon-3D-api GLB creatures!)
    this.modelTexBGL = d.createBindGroupLayout({
      entries: [
        { binding: 0, visibility: GPUShaderStage.FRAGMENT, sampler: { type: 'filtering' } },
        { binding: 1, visibility: GPUShaderStage.FRAGMENT, texture: { sampleType: 'float' } },
      ],
    });
    this.modelUniformBGL = d.createBindGroupLayout({
      entries: [
        { binding: 0, visibility: GPUShaderStage.VERTEX | GPUShaderStage.FRAGMENT, buffer: { type: 'uniform', hasDynamicOffset: true, minBindingSize: 128 } },
      ],
    });
    const mdlMod = d.createShaderModule({ code: TEXTURED_PBR_WGSL });
    this.modelPipeline = d.createRenderPipeline({
      layout: d.createPipelineLayout({ bindGroupLayouts: [this.pbrFrameBGL, this.modelTexBGL, this.modelUniformBGL] }),
      vertex: {
        module: mdlMod,
        entryPoint: 'vsModel',
        buffers: [{
          arrayStride: 48,
          stepMode: 'vertex',
          attributes: [
            { shaderLocation: 0, offset: 0, format: 'float32x3' },
            { shaderLocation: 1, offset: 12, format: 'float32x3' },
            { shaderLocation: 2, offset: 24, format: 'float32x2' },
            { shaderLocation: 3, offset: 32, format: 'float32x4' },
          ],
        }],
      },
      fragment: { module: mdlMod, entryPoint: 'fsModel', targets: [{ format: this.hdrFormat }] },
      primitive: { topology: 'triangle-list', cullMode: 'none' },
      depthStencil: { format: 'depth24plus', depthWriteEnabled: true, depthCompare: 'less' },
    });

    // Double-sided alpha glass / energy shell PBR pipeline
    this.glassPipeline = d.createRenderPipeline({
      layout: pbrLayout,
      vertex: { module: pbrMod, entryPoint: 'vsPBR', buffers: vertexBuffers },
      fragment: {
        module: pbrMod,
        entryPoint: 'fsPBR',
        targets: [{
          format: this.hdrFormat,
          blend: {
            color: { srcFactor: 'src-alpha', dstFactor: 'one-minus-src-alpha', operation: 'add' },
            alpha: { srcFactor: 'one', dstFactor: 'one-minus-src-alpha', operation: 'add' },
          },
        }],
      },
      primitive: { topology: 'triangle-list', cullMode: 'none' },
      depthStencil: { format: 'depth24plus', depthWriteEnabled: false, depthCompare: 'less' },
    });

    // Water / waterfall / lava pipeline
    const wMod = d.createShaderModule({ code: WATER_WGSL });
    this.waterPipeline = d.createRenderPipeline({
      layout: d.createPipelineLayout({ bindGroupLayouts: [this.frameOnlyBGL] }),
      vertex: { module: wMod, entryPoint: 'vsWater', buffers: vertexBuffers },
      fragment: {
        module: wMod,
        entryPoint: 'fsWater',
        targets: [{
          format: this.hdrFormat,
          blend: {
            color: { srcFactor: 'src-alpha', dstFactor: 'one-minus-src-alpha', operation: 'add' },
            alpha: { srcFactor: 'one', dstFactor: 'one-minus-src-alpha', operation: 'add' },
          },
        }],
      },
      primitive: { topology: 'triangle-list', cullMode: 'none' },
      depthStencil: { format: 'depth24plus', depthWriteEnabled: false, depthCompare: 'less' },
    });

    // Viewmodel pipeline
    this.vmBGL = d.createBindGroupLayout({
      entries: [{ binding: 0, visibility: GPUShaderStage.VERTEX, buffer: { type: 'uniform' } }],
    });
    this.vmBG = d.createBindGroup({
      layout: this.vmBGL,
      entries: [{ binding: 0, resource: { buffer: this.vmBuffer } }],
    });
    const vmMod = d.createShaderModule({ code: VIEWMODEL_WGSL });
    this.vmPipeline = d.createRenderPipeline({
      layout: d.createPipelineLayout({ bindGroupLayouts: [this.frameOnlyBGL, this.vmBGL] }),
      vertex: { module: vmMod, entryPoint: 'vsVM', buffers: vertexBuffers },
      fragment: { module: vmMod, entryPoint: 'fsVM', targets: [{ format: this.hdrFormat }] },
      primitive: { topology: 'triangle-list', cullMode: 'back' },
      depthStencil: { format: 'depth24plus', depthWriteEnabled: true, depthCompare: 'less' },
    });

    // Particle pipeline (additive HDR glow sprites!)
    const ptMod = d.createShaderModule({ code: PARTICLE_WGSL });
    this.particlePipeline = d.createRenderPipeline({
      layout: d.createPipelineLayout({ bindGroupLayouts: [this.frameOnlyBGL] }),
      vertex: {
        module: ptMod,
        entryPoint: 'vsParticle',
        buffers: [{
          arrayStride: 48,
          stepMode: 'instance',
          attributes: [
            { shaderLocation: 0, offset: 0, format: 'float32x4' },
            { shaderLocation: 1, offset: 16, format: 'float32x4' },
            { shaderLocation: 2, offset: 32, format: 'float32x4' },
          ],
        }],
      },
      fragment: {
        module: ptMod,
        entryPoint: 'fsParticle',
        targets: [{
          format: this.hdrFormat,
          blend: {
            color: { srcFactor: 'one', dstFactor: 'one', operation: 'add' },
            alpha: { srcFactor: 'one', dstFactor: 'one', operation: 'add' },
          },
        }],
      },
      primitive: { topology: 'triangle-list', cullMode: 'none' },
      depthStencil: { format: 'depth24plus', depthWriteEnabled: false, depthCompare: 'less' },
    });

    // Post-process pipelines
    this.postBGL = d.createBindGroupLayout({
      entries: [
        { binding: 0, visibility: GPUShaderStage.FRAGMENT, buffer: { type: 'uniform' } },
        { binding: 1, visibility: GPUShaderStage.FRAGMENT, sampler: { type: 'filtering' } },
        { binding: 2, visibility: GPUShaderStage.FRAGMENT, texture: { sampleType: 'float' } },
        { binding: 3, visibility: GPUShaderStage.FRAGMENT, texture: { sampleType: 'float' } },
      ],
    });
    const postMod = d.createShaderModule({ code: POST_WGSL });
    const postLayout = d.createPipelineLayout({ bindGroupLayouts: [this.postBGL] });
    const makePost = (entry, fmt) => d.createRenderPipeline({
      layout: postLayout,
      vertex: { module: postMod, entryPoint: 'vsFS' },
      fragment: { module: postMod, entryPoint: entry, targets: [{ format: fmt }] },
      primitive: { topology: 'triangle-list' },
    });
    this.brightPipe = makePost('fsBright', this.hdrFormat);
    this.blurHPipe  = makePost('fsBlurH', this.hdrFormat);
    this.blurVPipe  = makePost('fsBlurV', this.hdrFormat);
    this.compPipe   = makePost('fsComposite', this.format);
  }

  resize() {
    const isMobile = (window.matchMedia?.('(pointer: coarse)')?.matches || (navigator.maxTouchPoints > 0 && window.innerWidth <= 1024));
    const dpr = Math.min(window.devicePixelRatio || 1, isMobile ? 1.0 : 1.5);
    const w = Math.max(320, Math.floor(window.innerWidth * dpr));
    const h = Math.max(200, Math.floor(window.innerHeight * dpr));
    if (this.canvas.width === w && this.canvas.height === h && this.hdrTex) return;
    this.canvas.width = w;
    this.canvas.height = h;
    this.width = w;
    this.height = h;

    this.hdrTex?.destroy();
    this.depthTex?.destroy();
    this.bloomA?.destroy();
    this.bloomB?.destroy();

    this.hdrTex = this.device.createTexture({
      size: [w, h],
      format: this.hdrFormat,
      usage: GPUTextureUsage.RENDER_ATTACHMENT | GPUTextureUsage.TEXTURE_BINDING,
    });
    this.hdrView = this.hdrTex.createView();

    this.depthTex = this.device.createTexture({
      size: [w, h],
      format: 'depth24plus',
      usage: GPUTextureUsage.RENDER_ATTACHMENT,
    });
    this.depthView = this.depthTex.createView();

    const bw = Math.max(2, Math.floor(w * 0.5));
    const bh = Math.max(2, Math.floor(h * 0.5));
    const makeBloom = () => this.device.createTexture({
      size: [bw, bh],
      format: this.hdrFormat,
      usage: GPUTextureUsage.RENDER_ATTACHMENT | GPUTextureUsage.TEXTURE_BINDING,
    });
    this.bloomA = makeBloom();
    this.bloomB = makeBloom();
    this.bloomAView = this.bloomA.createView();
    this.bloomBView = this.bloomB.createView();

    // Post-process bind groups
    const makeBG = (t2, t3) => this.device.createBindGroup({
      layout: this.postBGL,
      entries: [
        { binding: 0, resource: { buffer: this.frameBuffer } },
        { binding: 1, resource: this.linearSampler },
        { binding: 2, resource: t2 },
        { binding: 3, resource: t3 },
      ],
    });
    this.bgBright = makeBG(this.hdrView, this.hdrView);
    this.bgBlurH  = makeBG(this.bloomAView, this.bloomAView);
    this.bgBlurV  = makeBG(this.bloomBView, this.bloomBView);
    this.bgComp   = makeBG(this.hdrView, this.bloomAView);

    // Update viewmodel projection (tight 58° FOV so weapon looks crisp & heroic)
    const vmProj = m4Perspective(58 * Math.PI / 180, w / h, 0.04, 15.0);
    this.device.queue.writeBuffer(this.vmBuffer, 0, vmProj);
  }

  uploadMesh(key, meshData) {
    const existing = this.meshes.get(key);
    if (existing) { existing.vb.destroy(); existing.ib.destroy(); }
    const vb = this.device.createBuffer({
      size: Math.max(48, meshData.vertices.byteLength),
      usage: GPUBufferUsage.VERTEX | GPUBufferUsage.COPY_DST,
    });
    this.device.queue.writeBuffer(vb, 0, meshData.vertices);
    const ib = this.device.createBuffer({
      size: Math.max(4, meshData.indices.byteLength),
      usage: GPUBufferUsage.INDEX | GPUBufferUsage.COPY_DST,
    });
    this.device.queue.writeBuffer(ib, 0, meshData.indices);
    this.meshes.set(key, { vb, ib, indexCount: meshData.indexCount });
  }

  clearStatic() {
    for (const b of this.staticBatches) b.buffer.destroy();
    for (const b of this.staticGlass) b.buffer.destroy();
    for (const b of this.staticWater) b.buffer.destroy();
    this.staticBatches = [];
    this.staticGlass = [];
    this.staticWater = [];
  }

  // Register static world instances grouped by meshKey
  setStaticBatches(opaqueGroups, glassGroups, waterGroups) {
    this.clearStatic();
    const upload = (groups, target) => {
      for (const [meshKey, list] of groups.entries()) {
        if (!list.length || !this.meshes.has(meshKey)) continue;
        const arr = new Float32Array(list.length * INSTANCE_FLOATS);
        for (let i = 0; i < list.length; i++) arr.set(list[i], i * INSTANCE_FLOATS);
        const buffer = this.device.createBuffer({
          size: arr.byteLength,
          usage: GPUBufferUsage.VERTEX | GPUBufferUsage.COPY_DST,
        });
        this.device.queue.writeBuffer(buffer, 0, arr);
        target.push({ meshKey, buffer, count: list.length });
      }
    };
    upload(opaqueGroups, this.staticBatches);
    upload(glassGroups, this.staticGlass);
    upload(waterGroups, this.staticWater);
  }

  beginFrame() {
    this.dynamicMap.clear();
    this.glassMap.clear();
    this.vmMap.clear();
    this.modelDraws.length = 0;
    this.pointLights.length = 0;
  }

  drawModel(model, matrix, fx = [0, 0, 0, 0.2], emissiveBoost = 1.0) {
    if (!model || !model.parts?.length) return;
    this.modelDraws.push({ model, matrix, fx, emissiveBoost });
  }

  addLight(x, y, z, radius, r, g, b, intensity = 1.0) {
    if (this.pointLights.length >= 24) return;
    this.pointLights.push({ x, y, z, radius, r, g, b, intensity });
  }

  _push(map, meshKey, matrix, tint, mat, emis, fx) {
    let list = map.get(meshKey);
    if (!list) { list = []; map.set(meshKey, list); }
    const d = new Float32Array(INSTANCE_FLOATS);
    d.set(matrix, 0);
    d[16] = tint[0]; d[17] = tint[1]; d[18] = tint[2]; d[19] = tint[3] ?? 0.0;
    d[20] = mat[0];  d[21] = mat[1];  d[22] = mat[2];  d[23] = mat[3] ?? 1.0;
    d[24] = emis[0]; d[25] = emis[1]; d[26] = emis[2]; d[27] = emis[3] ?? 0.0;
    if (fx) {
      d[28] = fx[0]; d[29] = fx[1]; d[30] = fx[2]; d[31] = fx[3];
    }
    list.push(d);
  }

  draw(meshKey, matrix, tint = [1, 1, 1, 0], mat = [0, 0.5, 0, 1], emis = [0, 0, 0, 0], fx = [0, 0, 0, 0]) {
    this._push(this.dynamicMap, meshKey, matrix, tint, mat, emis, fx);
  }

  drawGlass(meshKey, matrix, tint = [0.6, 0.9, 1, 0.5], mat = [15, 0.1, 0.1, 1], emis = [0.1, 0.25, 0.35, 3], fx = [0, 0, 0, 0.8]) {
    this._push(this.glassMap, meshKey, matrix, tint, mat, emis, fx);
  }

  drawViewmodel(meshKey, matrix, tint = [0.2, 0.22, 0.25, 1], mat = [12, 0.35, 0.7, 1], emis = [0, 0, 0, 0], fx = [0, 0, 0, 0]) {
    this._push(this.vmMap, meshKey, matrix, tint, mat, emis, fx);
  }

  _packDynamic(map, stage, gpuBuf) {
    const draws = [];
    let offset = 0;
    const maxInst = Math.floor(stage.length / INSTANCE_FLOATS);
    for (const [meshKey, list] of map.entries()) {
      if (!this.meshes.has(meshKey) || !list.length) continue;
      const first = offset;
      const count = Math.min(list.length, maxInst - offset);
      if (count <= 0) break;
      for (let i = 0; i < count; i++) {
        stage.set(list[i], offset * INSTANCE_FLOATS);
        offset++;
      }
      draws.push({ meshKey, first, count });
    }
    if (offset > 0) {
      this.device.queue.writeBuffer(gpuBuf, 0, stage, 0, offset * INSTANCE_FLOATS);
    }
    return draws;
  }

  render(camera, env, particleSystem, postFx = { damage: 0, hit: 0, capture: 0, speed: 0 }, time = 0) {
    if (!this.ready) return;
    this.resize();
    this.drawCalls = 0;
    this.instanceCount = 0;

    // Build matrices
    const view = camera.view;
    const proj = camera.proj;
    const vp = m4Mul(proj, view, m4Create());
    const invVP = m4Invert(vp, m4Create()) || m4Create();

    // Directional shadow frustum centered near player
    const sunDir = v3Norm(env.sunDir);
    const centerX = Math.round(camera.pos[0] / 4) * 4;
    const centerZ = Math.round(camera.pos[2] / 4) * 4;
    const lightEye = [centerX + sunDir[0] * 65, 55 * Math.max(0.35, sunDir[1]), centerZ + sunDir[2] * 65];
    const lightView = m4LookAt(lightEye, [centerX, 0, centerZ], [0, 1, 0]);
    const lightProj = m4Ortho(-48, 48, -48, 48, 4, 150);
    const lightVP = m4Mul(lightProj, lightView);

    // Pack frame uniforms
    const f = this.frameF32;
    f.set(vp, 0);
    f.set(invVP, 16);
    f.set(lightVP, 32);
    f.set(view, 48);
    f[64] = camera.pos[0]; f[65] = camera.pos[1]; f[66] = camera.pos[2]; f[67] = time;
    f[68] = sunDir[0]; f[69] = sunDir[1]; f[70] = sunDir[2]; f[71] = env.sunIntensity;
    f[72] = env.sunColor[0]; f[73] = env.sunColor[1]; f[74] = env.sunColor[2]; f[75] = env.fogDensity;
    f[76] = env.fogColor[0]; f[77] = env.fogColor[1]; f[78] = env.fogColor[2]; f[79] = env.fogHeightFalloff ?? 0.08;
    f[80] = env.ambientSky[0]; f[81] = env.ambientSky[1]; f[82] = env.ambientSky[2]; f[83] = env.exposure ?? 1.08;
    f[84] = env.ambientGround[0]; f[85] = env.ambientGround[1]; f[86] = env.ambientGround[2]; f[87] = env.wetness ?? 0.35;
    f[88] = env.biomeIndex ?? 0; f[89] = env.thunder ?? 0; f[90] = env.bloom ?? 0.48; f[91] = this.width / this.height;
    f[92] = postFx.damage ?? 0; f[93] = postFx.hit ?? 0; f[94] = postFx.capture ?? 0; f[95] = postFx.speed ?? 0;
    f[96] = this.width; f[97] = this.height; f[98] = 1 / this.width; f[99] = 1 / this.height;

    const lCount = Math.min(this.pointLights.length, 24);
    this.frameU32[100] = lCount;
    for (let i = 0; i < lCount; i++) {
      const l = this.pointLights[i];
      const o = 104 + i * 8;
      f[o] = l.x; f[o + 1] = l.y; f[o + 2] = l.z; f[o + 3] = l.radius;
      f[o + 4] = l.r; f[o + 5] = l.g; f[o + 6] = l.b; f[o + 7] = l.intensity;
    }
    this.device.queue.writeBuffer(this.frameBuffer, 0, this.frameData);

    // Pack dynamic instances
    const dynDraws   = this._packDynamic(this.dynamicMap, this.dynStage, this.dynInstanceBuffer);
    const glassDraws = this._packDynamic(this.glassMap, this.glassStage, this.glassInstanceBuffer);
    const vmDraws    = this._packDynamic(this.vmMap, this.vmStage, this.vmInstanceBuffer);

    // Upload particles
    const pCount = particleSystem ? particleSystem.upload(this.device, this.particleBuffer) : 0;

    const enc = this.device.createCommandEncoder();

    // PASS 1: Shadow Map
    {
      const pass = enc.beginRenderPass({
        colorAttachments: [],
        depthStencilAttachment: {
          view: this.shadowView,
          depthClearValue: 1.0,
          depthLoadOp: 'clear',
          depthStoreOp: 'store',
        },
      });
      pass.setPipeline(this.shadowPipeline);
      pass.setBindGroup(0, this.frameOnlyBG);
      for (const b of this.staticBatches) {
        const m = this.meshes.get(b.meshKey);
        pass.setVertexBuffer(0, m.vb);
        pass.setVertexBuffer(1, b.buffer);
        pass.setIndexBuffer(m.ib, 'uint32');
        pass.drawIndexed(m.indexCount, b.count);
      }
      if (dynDraws.length) {
        pass.setVertexBuffer(1, this.dynInstanceBuffer);
        for (const dr of dynDraws) {
          const m = this.meshes.get(dr.meshKey);
          pass.setVertexBuffer(0, m.vb);
          pass.setIndexBuffer(m.ib, 'uint32');
          pass.drawIndexed(m.indexCount, dr.count, 0, 0, dr.first);
        }
      }
      pass.end();
    }

    // PASS 2: Main HDR Scene (Sky + Opaque PBR + Static/Dynamic Glass + Water + Particles)
    {
      const pass = enc.beginRenderPass({
        colorAttachments: [{
          view: this.hdrView,
          loadOp: 'clear',
          clearValue: { r: env.fogColor[0], g: env.fogColor[1], b: env.fogColor[2], a: 1 },
          storeOp: 'store',
        }],
        depthStencilAttachment: {
          view: this.depthView,
          depthClearValue: 1.0,
          depthLoadOp: 'clear',
          depthStoreOp: 'store',
        },
      });

      // Sky Dome
      pass.setPipeline(this.skyPipeline);
      pass.setBindGroup(0, this.frameOnlyBG);
      pass.draw(3);

      // Opaque PBR
      pass.setPipeline(this.pbrPipeline);
      pass.setBindGroup(0, this.pbrFrameBG);
      pass.setBindGroup(1, this.texBG);
      for (const b of this.staticBatches) {
        const m = this.meshes.get(b.meshKey);
        pass.setVertexBuffer(0, m.vb);
        pass.setVertexBuffer(1, b.buffer);
        pass.setIndexBuffer(m.ib, 'uint32');
        pass.drawIndexed(m.indexCount, b.count);
        this.drawCalls++; this.instanceCount += b.count;
      }
      if (dynDraws.length) {
        pass.setVertexBuffer(1, this.dynInstanceBuffer);
        for (const dr of dynDraws) {
          const m = this.meshes.get(dr.meshKey);
          pass.setVertexBuffer(0, m.vb);
          pass.setIndexBuffer(m.ib, 'uint32');
          pass.drawIndexed(m.indexCount, dr.count, 0, 0, dr.first);
          this.drawCalls++; this.instanceCount += dr.count;
        }
      }

      // Dynamic textured GLB models (real 3D Pokémon!)
      if (this.modelDraws.length) {
        let slot = 0;
        const floatStride = this.modelStride / 4;
        const pending = [];
        for (const md of this.modelDraws) {
          for (const part of md.model.parts) {
            if (slot >= this.maxModelSlots) break;
            const o = slot * floatStride;
            this.modelStage.set(md.matrix, o);
            this.modelStage[o + 16] = part.baseCol[0];
            this.modelStage[o + 17] = part.baseCol[1];
            this.modelStage[o + 18] = part.baseCol[2];
            this.modelStage[o + 19] = part.baseCol[3];
            this.modelStage[o + 20] = part.rough;
            this.modelStage[o + 21] = part.metal;
            this.modelStage[o + 22] = part.hasTex;
            this.modelStage[o + 23] = md.emissiveBoost;
            this.modelStage[o + 24] = part.emissive[0];
            this.modelStage[o + 25] = part.emissive[1];
            this.modelStage[o + 26] = part.emissive[2];
            this.modelStage[o + 27] = 1.0;
            this.modelStage[o + 28] = md.fx[0];
            this.modelStage[o + 29] = md.fx[1];
            this.modelStage[o + 30] = md.fx[2];
            this.modelStage[o + 31] = md.fx[3];
            pending.push({ part, offset: slot * this.modelStride });
            slot++;
          }
        }
        if (slot > 0) {
          this.device.queue.writeBuffer(this.modelUBO, 0, this.modelStage, 0, slot * floatStride);
          pass.setPipeline(this.modelPipeline);
          pass.setBindGroup(0, this.pbrFrameBG);
          for (const p of pending) {
            pass.setBindGroup(1, p.part.texBG);
            pass.setBindGroup(2, this.modelUniformBG, [p.offset]);
            pass.setVertexBuffer(0, p.part.vb);
            pass.setIndexBuffer(p.part.ib, 'uint32');
            pass.drawIndexed(p.part.indexCount);
            this.drawCalls++;
            this.instanceCount++;
          }
        }
      }

      // Water / waterfalls / magma
      if (this.staticWater.length) {
        pass.setPipeline(this.waterPipeline);
        pass.setBindGroup(0, this.frameOnlyBG);
        for (const b of this.staticWater) {
          const m = this.meshes.get(b.meshKey);
          pass.setVertexBuffer(0, m.vb);
          pass.setVertexBuffer(1, b.buffer);
          pass.setIndexBuffer(m.ib, 'uint32');
          pass.drawIndexed(m.indexCount, b.count);
          this.drawCalls++;
        }
      }

      // Transparent Glass / Energy Containment Shells
      if (this.staticGlass.length || glassDraws.length) {
        pass.setPipeline(this.glassPipeline);
        pass.setBindGroup(0, this.pbrFrameBG);
        pass.setBindGroup(1, this.texBG);
        for (const b of this.staticGlass) {
          const m = this.meshes.get(b.meshKey);
          pass.setVertexBuffer(0, m.vb);
          pass.setVertexBuffer(1, b.buffer);
          pass.setIndexBuffer(m.ib, 'uint32');
          pass.drawIndexed(m.indexCount, b.count);
          this.drawCalls++;
        }
        if (glassDraws.length) {
          pass.setVertexBuffer(1, this.glassInstanceBuffer);
          for (const dr of glassDraws) {
            const m = this.meshes.get(dr.meshKey);
            pass.setVertexBuffer(0, m.vb);
            pass.setIndexBuffer(m.ib, 'uint32');
            pass.drawIndexed(m.indexCount, dr.count, 0, 0, dr.first);
            this.drawCalls++;
          }
        }
      }

      // GPU-instanced additive particles
      if (pCount > 0) {
        pass.setPipeline(this.particlePipeline);
        pass.setBindGroup(0, this.frameOnlyBG);
        pass.setVertexBuffer(0, this.particleBuffer);
        pass.draw(6, pCount);
        this.drawCalls++;
      }

      pass.end();
    }

    // PASS 3: Depth-cleared First-Person Viewmodel
    if (vmDraws.length) {
      const pass = enc.beginRenderPass({
        colorAttachments: [{ view: this.hdrView, loadOp: 'load', storeOp: 'store' }],
        depthStencilAttachment: {
          view: this.depthView,
          depthClearValue: 1.0,
          depthLoadOp: 'clear',
          depthStoreOp: 'store',
        },
      });
      pass.setPipeline(this.vmPipeline);
      pass.setBindGroup(0, this.frameOnlyBG);
      pass.setBindGroup(1, this.vmBG);
      pass.setVertexBuffer(1, this.vmInstanceBuffer);
      for (const dr of vmDraws) {
        const m = this.meshes.get(dr.meshKey);
        pass.setVertexBuffer(0, m.vb);
        pass.setIndexBuffer(m.ib, 'uint32');
        pass.drawIndexed(m.indexCount, dr.count, 0, 0, dr.first);
      }
      pass.end();
    }

    // PASS 4: Bloom Bright Extract
    {
      const pass = enc.beginRenderPass({
        colorAttachments: [{ view: this.bloomAView, loadOp: 'clear', clearValue: { r: 0, g: 0, b: 0, a: 1 }, storeOp: 'store' }],
      });
      pass.setPipeline(this.brightPipe);
      pass.setBindGroup(0, this.bgBright);
      pass.draw(3);
      pass.end();
    }
    // PASS 5: Blur H
    {
      const pass = enc.beginRenderPass({
        colorAttachments: [{ view: this.bloomBView, loadOp: 'clear', clearValue: { r: 0, g: 0, b: 0, a: 1 }, storeOp: 'store' }],
      });
      pass.setPipeline(this.blurHPipe);
      pass.setBindGroup(0, this.bgBlurH);
      pass.draw(3);
      pass.end();
    }
    // PASS 6: Blur V
    {
      const pass = enc.beginRenderPass({
        colorAttachments: [{ view: this.bloomAView, loadOp: 'clear', clearValue: { r: 0, g: 0, b: 0, a: 1 }, storeOp: 'store' }],
      });
      pass.setPipeline(this.blurVPipe);
      pass.setBindGroup(0, this.bgBlurV);
      pass.draw(3);
      pass.end();
    }
    // PASS 7: Final ACES Filmic Composite to Swapchain
    {
      const pass = enc.beginRenderPass({
        colorAttachments: [{
          view: this.context.getCurrentTexture().createView(),
          loadOp: 'clear',
          clearValue: { r: 0, g: 0, b: 0, a: 1 },
          storeOp: 'store',
        }],
      });
      pass.setPipeline(this.compPipe);
      pass.setBindGroup(0, this.bgComp);
      pass.draw(3);
      pass.end();
    }

    this.device.queue.submit([enc.finish()]);
  }
}
