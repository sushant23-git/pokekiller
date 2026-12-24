// Custom WGSL Shader Suite for AETHER BREACH WebGPU Engine
// Includes:
//  1. Directional Shadow Map pass (with foliage sway)
//  2. Dynamic Sky Dome (Rayleigh/Mie scattering, clouds, sun, lightning, aurora)
//  3. Cook-Torrance GGX PBR World & Creature Shader (Normal map, ORM, PCF shadows,
//     multi-point lights, hemisphere GI, volumetric height fog, wet clearcoat, rim FX, capture beam glow)
//  4. Animated Water & Waterfall Shader (Gerstner ripples, Fresnel, foam, absorption, caustics)
//  5. First-Person Viewmodel PBR Shader (depth-cleared near rig, metallic specular, emissive core)
//  6. GPU Instanced Particle & Beam Shader (soft glowing sprites, additive sparks, shockwave rings)
//  7. HDR Bloom Extract + Separable Blur + ACES Filmic Composite (vignette, CA, damage, grain, speed lines)

export const FRAME_UNIFORM_STRUCT = /* wgsl */ `
struct PointLight {
  posRadius : vec4f,   // xyz = world pos, w = radius
  colorInt  : vec4f,   // rgb = color, w = intensity
};

struct FrameUniforms {
  viewProj       : mat4x4f,
  invViewProj    : mat4x4f,
  lightViewProj  : mat4x4f,
  view           : mat4x4f,
  camPos         : vec4f,  // xyz = cam pos, w = time
  sunDir         : vec4f,  // xyz = normalized toward sun, w = sunIntensity
  sunColor       : vec4f,  // rgb = sun color, w = fogDensity
  fogColor       : vec4f,  // rgb = fog color, w = fogHeightFalloff
  ambientSky     : vec4f,  // rgb = sky GI, w = exposure
  ambientGround  : vec4f,  // rgb = ground bounce GI, w = wetness
  biomeFlags     : vec4f,  // x = biomeIndex, y = thunderFlash, z = bloomStrength, w = screenAspect
  postFx         : vec4f,  // x = damagePulse, y = hitPulse, z = capturePulse, w = speedPulse
  resolution     : vec4f,  // xy = viewport size, zw = 1 / size
  lightCount     : vec4u,  // x = active point light count
  lights         : array<PointLight, 24>,
};
`;

export const SHADOW_WGSL = /* wgsl */ `
${FRAME_UNIFORM_STRUCT}
@group(0) @binding(0) var<uniform> frame : FrameUniforms;

struct VIn {
  @location(0) pos    : vec3f,
  @location(1) normal : vec3f,
  @location(2) uv     : vec2f,
  @location(3) color  : vec4f,
  @location(4) m0     : vec4f,
  @location(5) m1     : vec4f,
  @location(6) m2     : vec4f,
  @location(7) m3     : vec4f,
  @location(8) tint   : vec4f,
  @location(9) mat    : vec4f,
  @location(10) emis  : vec4f,
  @location(11) fx    : vec4f,
};

@vertex
fn vsShadow(v : VIn) -> @builtin(position) vec4f {
  let model = mat4x4f(v.m0, v.m1, v.m2, v.m3);
  var lp = v.pos;
  if (abs(v.emis.w - 2.0) < 0.2) {
    let t = frame.camPos.w;
    lp.x += sin(t * 1.9 + v.pos.y * 0.8 + v.m3.x * 0.3) * 0.08 * clamp(v.pos.y, 0.0, 2.0);
  }
  let wp = model * vec4f(lp, 1.0);
  return frame.lightViewProj * wp;
}
`;

export const SKY_WGSL = /* wgsl */ `
${FRAME_UNIFORM_STRUCT}
@group(0) @binding(0) var<uniform> frame : FrameUniforms;

struct VSOut {
  @builtin(position) pos : vec4f,
  @location(0) uv : vec2f,
};

@vertex
fn vsSky(@builtin(vertex_index) idx : u32) -> VSOut {
  var p = array<vec2f, 3>(vec2f(-1.0, -1.0), vec2f(3.0, -1.0), vec2f(-1.0, 3.0));
  var o : VSOut;
  o.pos = vec4f(p[idx], 0.9999, 1.0);
  o.uv = p[idx];
  return o;
}

fn hash21(p : vec2f) -> f32 {
  var q = fract(p * vec2f(123.34, 456.21));
  q += dot(q, q + 45.32);
  return fract(q.x * q.y);
}

fn vnoise(p : vec2f) -> f32 {
  let i = floor(p);
  let f = fract(p);
  let u = f * f * (3.0 - 2.0 * f);
  return mix(
    mix(hash21(i), hash21(i + vec2f(1.0, 0.0)), u.x),
    mix(hash21(i + vec2f(0.0, 1.0)), hash21(i + vec2f(1.0, 1.0)), u.x),
    u.y
  );
}

fn fbm(p : vec2f) -> f32 {
  var v = 0.0;
  var a = 0.5;
  var q = p;
  for (var i = 0; i < 4; i++) {
    v += a * vnoise(q);
    q = q * 2.04 + vec2f(1.7, 9.2);
    a *= 0.5;
  }
  return v;
}

@fragment
fn fsSky(in : VSOut) -> @location(0) vec4f {
  let worldFar = frame.invViewProj * vec4f(in.uv.x, in.uv.y, 1.0, 1.0);
  let rd = normalize(worldFar.xyz / worldFar.w - frame.camPos.xyz);
  let t = frame.camPos.w;
  let biome = frame.biomeFlags.x;

  let sunDir = normalize(frame.sunDir.xyz);
  let elev = clamp(rd.y, -0.25, 1.0);
  let horizonT = pow(1.0 - max(elev, 0.0), 2.8);

  var zenith = frame.ambientSky.rgb * 0.52;
  var horizon = frame.fogColor.rgb * 1.15;

  // Atmospheric gradient
  var col = mix(zenith, horizon, horizonT);

  // Subtle Rayleigh sun scattering + Mie halo + crisp disk
  let cosS = max(dot(rd, sunDir), 0.0);
  col += frame.sunColor.rgb * pow(cosS, 8.0) * 0.28 * frame.sunDir.w;
  col += frame.sunColor.rgb * pow(cosS, 96.0) * 1.2 * frame.sunDir.w;
  col += frame.sunColor.rgb * smoothstep(0.9990, 0.9996, cosS) * 4.5 * frame.sunDir.w;

  // Volumetric-feeling layered sky clouds
  if (rd.y > 0.02) {
    let cuv = rd.xz / (rd.y + 0.18) * 1.35 + vec2f(t * 0.018, t * 0.008);
    let c1 = fbm(cuv);
    let c2 = fbm(cuv * 2.3 - vec2f(t * 0.022, 0.0));
    let cloud = smoothstep(0.42, 0.78, c1 * 0.7 + c2 * 0.35);
    let lit = mix(col * 0.45, frame.sunColor.rgb * 1.15 + frame.ambientSky.rgb * 0.5, pow(cosS, 2.0) * 0.65 + 0.25);
    col = mix(col, lit, cloud * smoothstep(0.02, 0.28, rd.y) * 0.78);

    // Stars in dim/night biomes or high altitude
    let starNoise = hash21(floor(rd.xz / (rd.y + 0.2) * 190.0));
    if (starNoise > 0.9965 && cloud < 0.35) {
      let twinkle = 0.6 + 0.4 * sin(t * 3.0 + starNoise * 120.0);
      col += vec3f(0.85, 0.92, 1.0) * twinkle * 0.45 * smoothstep(0.08, 0.5, rd.y);
    }
  }

  // Aurora shimmer for Frozen Sector (biome ~ 4) or Legendary Sanctum
  if (biome > 3.5 && rd.y > 0.05) {
    let auv = rd.xz / (rd.y + 0.25);
    let wave = sin(auv.x * 2.2 + t * 0.35 + fbm(auv * 1.4 + t * 0.08) * 3.0);
    let band = exp(-abs(wave) * 4.5) * smoothstep(0.05, 0.35, rd.y) * (1.0 - smoothstep(0.55, 0.98, rd.y));
    let aCol = mix(vec3f(0.1, 0.95, 0.72), vec3f(0.42, 0.38, 1.0), sin(auv.y * 1.8 + t * 0.2) * 0.5 + 0.5);
    col += aCol * band * 0.65;
  }

  // Lightning flash pulse
  col += vec3f(0.7, 0.85, 1.35) * frame.biomeFlags.y * 0.45;

  // Below horizon blend
  if (rd.y < 0.0) {
    col = mix(horizon, frame.ambientGround.rgb * 0.4, clamp(-rd.y * 4.0, 0.0, 1.0));
  }

  return vec4f(max(col, vec3f(0.0)), 1.0);
}
`;

export const PBR_WGSL = /* wgsl */ `
${FRAME_UNIFORM_STRUCT}
@group(0) @binding(0) var<uniform> frame : FrameUniforms;
@group(0) @binding(1) var shadowMap : texture_depth_2d;
@group(0) @binding(2) var shadowSamp : sampler_comparison;

@group(1) @binding(0) var texSamp : sampler;
@group(1) @binding(1) var albedoArr : texture_2d_array<f32>;
@group(1) @binding(2) var normalArr : texture_2d_array<f32>;
@group(1) @binding(3) var ormArr : texture_2d_array<f32>;

struct VIn {
  @location(0) pos    : vec3f,
  @location(1) normal : vec3f,
  @location(2) uv     : vec2f,
  @location(3) color  : vec4f,
  @location(4) m0     : vec4f,
  @location(5) m1     : vec4f,
  @location(6) m2     : vec4f,
  @location(7) m3     : vec4f,
  @location(8) tint   : vec4f,
  @location(9) mat    : vec4f,
  @location(10) emis  : vec4f,
  @location(11) fx    : vec4f,
};

struct VSOut {
  @builtin(position) clipPos : vec4f,
  @location(0) worldPos : vec3f,
  @location(1) normal   : vec3f,
  @location(2) uv       : vec2f,
  @location(3) vColor   : vec4f,
  @location(4) tint     : vec4f,
  @location(5) mat      : vec4f,
  @location(6) emis     : vec4f,
  @location(7) fx       : vec4f,
  @location(8) shadowCoord : vec4f,
};

@vertex
fn vsPBR(v : VIn) -> VSOut {
  let model = mat4x4f(v.m0, v.m1, v.m2, v.m3);
  var lp = v.pos;
  let t = frame.camPos.w;

  // Foliage wind sway (mode == 2)
  if (abs(v.emis.w - 2.0) < 0.2) {
    let sway = sin(t * 1.9 + v.pos.y * 0.8 + v.m3.x * 0.31 + v.m3.z * 0.17);
    lp.x += sway * 0.09 * clamp(v.pos.y * 0.5, 0.0, 1.8);
    lp.z += cos(t * 1.4 + v.m3.z * 0.23) * 0.06 * clamp(v.pos.y * 0.5, 0.0, 1.8);
  }

  let wp = model * vec4f(lp, 1.0);
  let nMat = mat3x3f(v.m0.xyz, v.m1.xyz, v.m2.xyz);
  let wn = normalize(nMat * v.normal);

  var o : VSOut;
  o.clipPos = frame.viewProj * wp;
  o.worldPos = wp.xyz;
  o.normal = wn;
  o.uv = v.uv * max(v.mat.w, 0.001);
  o.vColor = v.color;
  o.tint = v.tint;
  o.mat = v.mat;
  o.emis = v.emis;
  o.fx = v.fx;
  o.shadowCoord = frame.lightViewProj * wp;
  return o;
}

const PI : f32 = 3.14159265359;

fn distributionGGX(N : vec3f, H : vec3f, roughness : f32) -> f32 {
  let a = roughness * roughness;
  let a2 = a * a;
  let NdotH = max(dot(N, H), 0.0);
  let denom = (NdotH * NdotH * (a2 - 1.0) + 1.0);
  return a2 / max(PI * denom * denom, 0.0001);
}

fn geometrySchlickGGX(NdotV : f32, roughness : f32) -> f32 {
  let r = roughness + 1.0;
  let k = (r * r) / 8.0;
  return NdotV / (NdotV * (1.0 - k) + k);
}

fn geometrySmith(N : vec3f, V : vec3f, L : vec3f, roughness : f32) -> f32 {
  return geometrySchlickGGX(max(dot(N, V), 0.001), roughness) *
         geometrySchlickGGX(max(dot(N, L), 0.001), roughness);
}

fn fresnelSchlick(cosTheta : f32, F0 : vec3f) -> vec3f {
  return F0 + (1.0 - F0) * pow(clamp(1.0 - cosTheta, 0.0, 1.0), 5.0);
}

fn perturbNormal(N : vec3f, wp : vec3f, uv : vec2f, mapN : vec3f) -> vec3f {
  let dp1 = dpdx(wp);
  let dp2 = dpdy(wp);
  let duv1 = dpdx(uv);
  let duv2 = dpdy(uv);
  let dp2perp = cross(dp2, N);
  let dp1perp = cross(N, dp1);
  let T = dp2perp * duv1.x + dp1perp * duv2.x;
  let B = dp2perp * duv1.y + dp1perp * duv2.y;
  let invmax = inverseSqrt(max(max(dot(T, T), dot(B, B)), 1e-6));
  return normalize(T * (invmax * mapN.x) + B * (invmax * mapN.y) + N * mapN.z);
}

fn sampleShadow(sc : vec4f, ndotl : f32) -> f32 {
  let proj = sc.xyz / max(sc.w, 0.0001);
  let suv = vec2f(proj.x * 0.5 + 0.5, 0.5 - proj.y * 0.5);
  if (suv.x < 0.0 || suv.x > 1.0 || suv.y < 0.0 || suv.y > 1.0 || proj.z > 1.0 || proj.z < 0.0) {
    return 1.0;
  }
  let bias = max(0.0028 * (1.0 - ndotl), 0.0007);
  let depth = proj.z - bias;
  let texel = 1.0 / 2048.0;
  var sum = 0.0;
  for (var x = -1; x <= 1; x++) {
    for (var y = -1; y <= 1; y++) {
      sum += textureSampleCompareLevel(shadowMap, shadowSamp, suv + vec2f(f32(x), f32(y)) * texel * 1.35, depth);
    }
  }
  return sum / 9.0;
}

@fragment
fn fsPBR(in : VSOut) -> @location(0) vec4f {
  let layer = i32(clamp(round(in.mat.x), 0.0, 15.0));
  let uv = in.uv;
  let texAlb = textureSample(albedoArr, texSamp, uv, layer).rgb;
  let texNrm = textureSample(normalArr, texSamp, uv, layer).xyz * 2.0 - 1.0;
  let orm = textureSample(ormArr, texSamp, uv, layer);

  // Blend textured albedo with instance tint & vertex color
  var albedo = mix(texAlb * in.tint.rgb, in.tint.rgb * (0.62 + 0.38 * texAlb), clamp(in.tint.a, 0.0, 1.0));
  albedo *= in.vColor.rgb;

  let ao = clamp(orm.r * in.vColor.a, 0.15, 1.0);
  var roughness = clamp(orm.g * 0.55 + in.mat.y * 0.45, 0.06, 0.98);
  var metallic = clamp(max(orm.b * 0.5, in.mat.z), 0.0, 1.0);
  let emMask = orm.a;

  // Wetness / clearcoat puddle modulation on horizontal surfaces
  let worldUp = max(in.normal.y, 0.0);
  if (abs(in.emis.w - 1.0) < 0.2) {
    roughness = min(roughness, 0.14);
  } else if (frame.ambientGround.w > 0.05 && worldUp > 0.85) {
    let puddle = smoothstep(0.45, 0.75, sin(in.worldPos.x * 0.42) * cos(in.worldPos.z * 0.37) + 0.5 * sin(in.worldPos.x * 0.19 - in.worldPos.z * 0.29));
    roughness = mix(roughness, 0.09, puddle * frame.ambientGround.w * 0.85);
    albedo *= 1.0 - 0.24 * puddle * frame.ambientGround.w;
  }

  let Nbase = normalize(in.normal);
  let strengthN = select(0.75, 0.38, in.tint.a > 0.6);
  let N = perturbNormal(Nbase, in.worldPos, uv, vec3f(texNrm.xy * strengthN, max(texNrm.z, 0.35)));
  let V = normalize(frame.camPos.xyz - in.worldPos);
  let NdotV = max(dot(N, V), 0.001);

  let F0 = mix(vec3f(0.04), albedo, metallic);

  // Directional Sun / Moon light
  let Lsun = normalize(frame.sunDir.xyz);
  let Hsun = normalize(V + Lsun);
  let NdotL = max(dot(N, Lsun), 0.0);
  let shadow = sampleShadow(in.shadowCoord, max(dot(Nbase, Lsun), 0.0));
  let radiance = frame.sunColor.rgb * frame.sunDir.w * (1.0 + frame.biomeFlags.y * 0.9);

  let D = distributionGGX(N, Hsun, roughness);
  let G = geometrySmith(N, V, Lsun, roughness);
  let F = fresnelSchlick(max(dot(Hsun, V), 0.0), F0);
  let spec = (D * G * F) / max(4.0 * NdotV * NdotL + 0.0001, 0.001);
  let kD = (vec3f(1.0) - F) * (1.0 - metallic);
  var Lo = (kD * albedo / PI + spec) * radiance * NdotL * shadow;

  // Dynamic Point Lights (up to 24 — explosions, crystals, magma, lab tubes, muzzle flashes, Pokémon attacks!)
  let count = min(frame.lightCount.x, 24u);
  for (var i = 0u; i < count; i++) {
    let pl = frame.lights[i];
    let toL = pl.posRadius.xyz - in.worldPos;
    let distSq = dot(toL, toL);
    let r = max(pl.posRadius.w, 0.1);
    if (distSq > r * r) { continue; }
    let dist = sqrt(distSq);
    let L = toL / max(dist, 0.001);
    let atten = pow(clamp(1.0 - dist / r, 0.0, 1.0), 2.0) * pl.colorInt.w;
    let ndl = max(dot(N, L), 0.0);
    if (ndl <= 0.0) { continue; }
    let H = normalize(V + L);
    let pD = distributionGGX(N, H, roughness);
    let pG = geometrySmith(N, V, L, roughness);
    let pF = fresnelSchlick(max(dot(H, V), 0.0), F0);
    let pSpec = (pD * pG * pF) / max(4.0 * NdotV * ndl + 0.0001, 0.001);
    let pkD = (vec3f(1.0) - pF) * (1.0 - metallic);
    Lo += (pkD * albedo / PI + pSpec) * pl.colorInt.rgb * atten * ndl;
  }

  // Hemisphere Ambient GI + procedural fake-IBL specular reflection from sky/horizon
  let hemiT = N.y * 0.5 + 0.5;
  let irr = mix(frame.ambientGround.rgb, frame.ambientSky.rgb, hemiT);
  let R = reflect(-V, N);
  let envCol = mix(frame.ambientGround.rgb * 0.7, frame.ambientSky.rgb * 1.15 + frame.sunColor.rgb * pow(max(dot(R, Lsun), 0.0), 12.0) * 0.8, clamp(R.y * 0.5 + 0.5, 0.0, 1.0));
  let Fenv = fresnelSchlick(NdotV, F0);
  let ambient = ((1.0 - Fenv) * (1.0 - metallic) * albedo * irr * 0.88 + Fenv * envCol * (1.0 - roughness * 0.72) * 0.85) * ao;

  // Emissive contribution (material map + instance emissive)
  var color = ambient + Lo + in.emis.rgb * (0.65 + 0.55 * emMask);
  // Extra magma/crystal map emissive glow
  if (layer == 8 || layer == 9) {
    color += albedo * emMask * 2.2;
  }

  // Rim highlight for creatures & interactive props (fx.w > 0)
  let rimPow = pow(1.0 - NdotV, 3.2);
  if (in.fx.w > 0.01) {
    color += mix(vec3f(0.55, 0.85, 1.0), frame.sunColor.rgb, 0.35) * rimPow * in.fx.w * 0.75;
  }

  // Hit flash (white-hot impact feedback)
  if (in.fx.x > 0.01) {
    color = mix(color, vec3f(3.2, 2.8, 2.4), clamp(in.fx.x, 0.0, 1.0));
  }

  // Status tint overlay (Burn=orange, Shock=yellow-cyan, Freeze=ice-blue, Poison=violet)
  if (in.fx.y > 0.05) {
    let sIdx = floor(in.fx.y);
    let sAmt = fract(in.fx.y);
    var sCol = vec3f(1.0, 0.45, 0.1);
    if (sIdx == 1.0) { sCol = vec3f(0.3, 0.9, 1.0); }
    else if (sIdx == 2.0) { sCol = vec3f(0.45, 0.8, 1.0); }
    else if (sIdx == 3.0) { sCol = vec3f(0.75, 0.25, 1.0); }
    color += sCol * (rimPow * 1.4 + 0.22) * sAmt * 1.8;
  }

  // Capture energy glow (red/white containment scan!)
  if (in.fx.z > 0.01) {
    let scan = 0.5 + 0.5 * sin(in.worldPos.y * 18.0 - frame.camPos.w * 14.0);
    color = mix(color, vec3f(2.8, 0.45, 0.55) + vec3f(0.8, 1.5, 2.2) * scan, clamp(in.fx.z, 0.0, 1.0));
  }

  // Distance + height exponential volumetric fog + sun in-scattering
  let dist = length(in.worldPos - frame.camPos.xyz);
  let hFall = exp(-max(in.worldPos.y - 1.0, 0.0) * frame.fogColor.w);
  let fogAmt = clamp(1.0 - exp(-dist * frame.sunColor.w * (0.45 + 0.55 * hFall)), 0.0, 0.92);
  let sunScat = pow(max(dot(-V, Lsun), 0.0), 6.0) * 0.35 * frame.sunDir.w;
  let fogCol = frame.fogColor.rgb + frame.sunColor.rgb * sunScat;
  color = mix(color, fogCol, fogAmt);

  // Subtle transparency for glass/energy mode (mode == 3)
  var alpha = 1.0;
  if (abs(in.emis.w - 3.0) < 0.2) {
    alpha = clamp(0.28 + rimPow * 0.65, 0.15, 0.88);
  }

  return vec4f(max(color, vec3f(0.0)), alpha);
}
`;

export const WATER_WGSL = /* wgsl */ `
${FRAME_UNIFORM_STRUCT}
@group(0) @binding(0) var<uniform> frame : FrameUniforms;

struct VIn {
  @location(0) pos    : vec3f,
  @location(1) normal : vec3f,
  @location(2) uv     : vec2f,
  @location(3) color  : vec4f,
  @location(4) m0     : vec4f,
  @location(5) m1     : vec4f,
  @location(6) m2     : vec4f,
  @location(7) m3     : vec4f,
  @location(8) tint   : vec4f,
  @location(9) mat    : vec4f,
  @location(10) emis  : vec4f,
  @location(11) fx    : vec4f,
};

struct VSOut {
  @builtin(position) clipPos : vec4f,
  @location(0) worldPos : vec3f,
  @location(1) normal   : vec3f,
  @location(2) uv       : vec2f,
  @location(3) tint     : vec4f,
  @location(4) mode     : f32,
};

@vertex
fn vsWater(v : VIn) -> VSOut {
  let model = mat4x4f(v.m0, v.m1, v.m2, v.m3);
  var wp = model * vec4f(v.pos, 1.0);
  let t = frame.camPos.w;
  // Gentle waves on horizontal water planes (mode < 0.5)
  if (v.emis.w < 0.5) {
    wp.y += sin(wp.x * 1.1 + t * 1.8) * 0.035 + cos(wp.z * 0.9 - t * 1.45) * 0.03;
  }
  var o : VSOut;
  o.clipPos = frame.viewProj * wp;
  o.worldPos = wp.xyz;
  o.normal = normalize((mat3x3f(v.m0.xyz, v.m1.xyz, v.m2.xyz)) * v.normal);
  o.uv = v.uv;
  o.tint = v.tint;
  o.mode = v.emis.w; // 0 = pool/river water, 1 = waterfall, 2 = molten magma
  return o;
}

@fragment
fn fsWater(in : VSOut) -> @location(0) vec4f {
  let t = frame.camPos.w;
  let wp = in.worldPos;
  let V = normalize(frame.camPos.xyz - wp);

  // Magma river mode
  if (in.mode > 1.5) {
    let flow = sin(wp.x * 0.9 + t * 0.6) * cos(wp.z * 0.7 - t * 0.5)
             + 0.5 * sin(wp.x * 2.1 - wp.z * 1.7 + t * 1.1);
    let heat = smoothstep(-0.7, 1.1, flow);
    let crust = vec3f(0.11, 0.06, 0.05);
    let molten = mix(vec3f(1.8, 0.25, 0.02), vec3f(4.2, 1.85, 0.35), pow(heat, 1.6));
    let col = mix(crust, molten, smoothstep(0.18, 0.82, heat));
    let dist = length(wp - frame.camPos.xyz);
    let fogAmt = clamp(1.0 - exp(-dist * frame.sunColor.w * 0.55), 0.0, 0.88);
    return vec4f(mix(col, frame.fogColor.rgb, fogAmt), 0.98);
  }

  // Waterfall mode (vertical scrolling foam)
  if (in.mode > 0.5) {
    let s1 = sin(in.uv.x * 38.0 + sin(in.uv.y * 8.0 + t * 7.0) * 1.6);
    let s2 = sin(in.uv.y * 22.0 + t * 11.5);
    let foam = clamp(0.42 + 0.35 * s1 + 0.3 * s2, 0.0, 1.0);
    let base = mix(vec3f(0.14, 0.44, 0.58), vec3f(1.15, 1.32, 1.42), pow(foam, 1.4));
    let rim = pow(1.0 - max(abs(dot(in.normal, V)), 0.0), 2.0);
    let dist = length(wp - frame.camPos.xyz);
    let fogAmt = clamp(1.0 - exp(-dist * frame.sunColor.w), 0.0, 0.9);
    return vec4f(mix(base + rim * 0.35, frame.fogColor.rgb, fogAmt), 0.72 + foam * 0.2);
  }

  // Lake/Stream water with animated dual normal ripples, Fresnel sky reflection & caustics
  let w1 = sin(wp.x * 2.4 + wp.z * 1.1 + t * 2.1);
  let w2 = cos(wp.x * 1.7 - wp.z * 2.8 - t * 1.7);
  let w3 = sin(wp.x * 5.2 + wp.z * 4.4 + t * 3.1) * 0.35;
  let N = normalize(vec3f((w1 + w3) * 0.14, 1.0, (w2 - w3) * 0.14));
  let R = reflect(-V, N);
  let Lsun = normalize(frame.sunDir.xyz);
  let H = normalize(V + Lsun);

  let fresnel = 0.04 + 0.96 * pow(clamp(1.0 - max(dot(N, V), 0.0), 0.0, 1.0), 4.0);
  let skyRef = mix(frame.fogColor.rgb, frame.ambientSky.rgb * 1.45, clamp(R.y * 0.65 + 0.25, 0.0, 1.0));
  let sunGlint = pow(max(dot(N, H), 0.0), 180.0) * frame.sunColor.rgb * 5.5 * frame.sunDir.w;
  let caustic = pow(clamp(0.5 + 0.5 * (w1 * w2), 0.0, 1.0), 3.0) * 0.28;
  let deepCol = in.tint.rgb * 0.38 + vec3f(0.05, 0.28, 0.34) * caustic;

  var col = mix(deepCol, skyRef, fresnel * 0.85) + sunGlint;
  let dist = length(wp - frame.camPos.xyz);
  let fogAmt = clamp(1.0 - exp(-dist * frame.sunColor.w), 0.0, 0.9);
  col = mix(col, frame.fogColor.rgb, fogAmt);
  return vec4f(col, mix(0.68, 0.94, fresnel));
}
`;

export const VIEWMODEL_WGSL = /* wgsl */ `
${FRAME_UNIFORM_STRUCT}
@group(0) @binding(0) var<uniform> frame : FrameUniforms;

struct VMUniforms {
  proj : mat4x4f,
};
@group(1) @binding(0) var<uniform> vm : VMUniforms;

struct VIn {
  @location(0) pos    : vec3f,
  @location(1) normal : vec3f,
  @location(2) uv     : vec2f,
  @location(3) color  : vec4f,
  @location(4) m0     : vec4f,
  @location(5) m1     : vec4f,
  @location(6) m2     : vec4f,
  @location(7) m3     : vec4f,
  @location(8) tint   : vec4f,
  @location(9) mat    : vec4f,
  @location(10) emis  : vec4f,
  @location(11) fx    : vec4f,
};

struct VSOut {
  @builtin(position) clipPos : vec4f,
  @location(0) vPos   : vec3f,
  @location(1) normal : vec3f,
  @location(2) uv     : vec2f,
  @location(3) tint   : vec4f,
  @location(4) mat    : vec4f,
  @location(5) emis   : vec4f,
  @location(6) fx     : vec4f,
};

@vertex
fn vsVM(v : VIn) -> VSOut {
  let model = mat4x4f(v.m0, v.m1, v.m2, v.m3);
  let vp = model * vec4f(v.pos, 1.0);
  let nMat = mat3x3f(v.m0.xyz, v.m1.xyz, v.m2.xyz);
  var o : VSOut;
  o.clipPos = vm.proj * vp;
  o.vPos = vp.xyz;
  o.normal = normalize(nMat * v.normal);
  o.uv = v.uv;
  o.tint = v.tint * v.color;
  o.mat = v.mat;
  o.emis = v.emis;
  o.fx = v.fx;
  return o;
}

@fragment
fn fsVM(in : VSOut) -> @location(0) vec4f {
  let N = normalize(in.normal);
  let V = normalize(-in.vPos);
  let NdotV = max(dot(N, V), 0.001);

  let albedo = in.tint.rgb;
  let roughness = clamp(in.mat.y, 0.08, 0.95);
  let metallic = clamp(in.mat.z, 0.0, 1.0);

  // Subtle brushed metal micro-variation
  let micro = 0.94 + 0.06 * sin(in.uv.x * 90.0 + in.uv.y * 40.0);

  // Key + fill + rim tactical lighting in view space (matches world atmosphere!)
  let L1 = normalize(vec3f(0.55, 0.85, 0.45));
  let L2 = normalize(vec3f(-0.7, 0.25, 0.35));
  let H1 = normalize(V + L1);
  let diff1 = max(dot(N, L1), 0.0);
  let diff2 = max(dot(N, L2), 0.0) * 0.45;
  let specPow = mix(128.0, 12.0, roughness);
  let spec = pow(max(dot(N, H1), 0.0), specPow) * mix(0.25, 1.65, metallic + (1.0 - roughness) * 0.5);
  let rim = pow(1.0 - NdotV, 3.0);

  let amb = mix(frame.ambientGround.rgb, frame.ambientSky.rgb, N.y * 0.5 + 0.5) * 0.82;
  let keyCol = mix(vec3f(1.0, 0.98, 0.94), frame.sunColor.rgb, 0.45) * 1.15;
  let fillCol = frame.ambientSky.rgb * 0.9;

  var col = albedo * micro * (amb + keyCol * diff1 * (1.0 - metallic * 0.45) + fillCol * diff2);
  col += mix(vec3f(1.0), albedo, metallic) * keyCol * spec;
  col += frame.ambientSky.rgb * rim * 0.42;
  col += in.emis.rgb * (1.0 + sin(frame.camPos.w * 7.0) * 0.1 * in.fx.z);

  return vec4f(max(col, vec3f(0.0)), 1.0);
}
`;

export const PARTICLE_WGSL = /* wgsl */ `
${FRAME_UNIFORM_STRUCT}
@group(0) @binding(0) var<uniform> frame : FrameUniforms;

struct PIn {
  @builtin(vertex_index) vid : u32,
  @location(0) posSize : vec4f,  // xyz = pos, w = size
  @location(1) color   : vec4f,  // rgba HDR
  @location(2) extra   : vec4f,  // x = shape (0=glow,1=ring,2=spark,3=smoke,4=beam), y = angle, z = stretch, w = softness
};

struct VSOut {
  @builtin(position) clipPos : vec4f,
  @location(0) uv    : vec2f,
  @location(1) color : vec4f,
  @location(2) shape : f32,
  @location(3) soft  : f32,
};

@vertex
fn vsParticle(in : PIn) -> VSOut {
  var quad = array<vec2f, 6>(
    vec2f(-1.0, -1.0), vec2f(1.0, -1.0), vec2f(1.0, 1.0),
    vec2f(-1.0, -1.0), vec2f(1.0, 1.0), vec2f(-1.0, 1.0)
  );
  let q = quad[in.vid];
  let ca = cos(in.extra.y);
  let sa = sin(in.extra.y);
  let rq = vec2f(q.x * ca - q.y * sa, q.x * sa + q.y * ca);

  // Camera right and up vectors from view matrix rows
  let right = vec3f(frame.view[0].x, frame.view[1].x, frame.view[2].x);
  let up    = vec3f(frame.view[0].y, frame.view[1].y, frame.view[2].y);

  let sz = in.posSize.w;
  let stretch = max(in.extra.z, 1.0);
  let wp = in.posSize.xyz + right * (rq.x * sz) + up * (rq.y * sz * stretch);

  var o : VSOut;
  o.clipPos = frame.viewProj * vec4f(wp, 1.0);
  o.uv = q;
  o.color = in.color;
  o.shape = in.extra.x;
  o.soft = in.extra.w;
  return o;
}

@fragment
fn fsParticle(in : VSOut) -> @location(0) vec4f {
  let d = length(in.uv);
  if (d > 1.0 && in.shape < 1.5) { discard; }
  var alpha = 0.0;
  if (in.shape < 0.5) {
    // Soft glowing orb / muzzle / spore
    alpha = pow(clamp(1.0 - d, 0.0, 1.0), mix(1.4, 3.0, in.soft));
  } else if (in.shape < 1.5) {
    // Shockwave ring
    alpha = exp(-abs(d - 0.72) * 10.5) * smoothstep(1.0, 0.85, d);
  } else if (in.shape < 2.5) {
    // Crisp spark / energy bolt
    let core = exp(-d * d * 8.0);
    let streak = exp(-abs(in.uv.x) * 7.0) * (1.0 - abs(in.uv.y));
    alpha = clamp(core + streak * 0.75, 0.0, 1.0);
  } else {
    // Fluffy smoke / mist / steam
    alpha = pow(clamp(1.0 - d, 0.0, 1.0), 1.6) * 0.55;
  }
  let a = alpha * in.color.a;
  if (a < 0.004) { discard; }
  return vec4f(in.color.rgb * a, a);
}
`;

export const POST_WGSL = /* wgsl */ `
${FRAME_UNIFORM_STRUCT}
@group(0) @binding(0) var<uniform> frame : FrameUniforms;
@group(0) @binding(1) var samp : sampler;
@group(0) @binding(2) var hdrTex : texture_2d<f32>;
@group(0) @binding(3) var bloomTex : texture_2d<f32>;

struct VSOut {
  @builtin(position) pos : vec4f,
  @location(0) uv : vec2f,
};

@vertex
fn vsFS(@builtin(vertex_index) idx : u32) -> VSOut {
  var p = array<vec2f, 3>(vec2f(-1.0, -1.0), vec2f(3.0, -1.0), vec2f(-1.0, 3.0));
  var o : VSOut;
  o.pos = vec4f(p[idx], 0.0, 1.0);
  o.uv = vec2f(p[idx].x * 0.5 + 0.5, 0.5 - p[idx].y * 0.5);
  return o;
}

@fragment
fn fsBright(in : VSOut) -> @location(0) vec4f {
  let c = textureSample(hdrTex, samp, in.uv).rgb;
  let lum = dot(c, vec3f(0.2126, 0.7152, 0.0722));
  let knee = max(lum - 0.88, 0.0) / max(lum, 0.001);
  return vec4f(c * clamp(knee, 0.0, 1.6), 1.0);
}

@fragment
fn fsBlurH(in : VSOut) -> @location(0) vec4f {
  let tx = 2.0 / max(frame.resolution.x * 0.5, 1.0);
  var col = textureSample(hdrTex, samp, in.uv).rgb * 0.227027;
  col += textureSample(hdrTex, samp, in.uv + vec2f(tx * 1.3846, 0.0)).rgb * 0.316216;
  col += textureSample(hdrTex, samp, in.uv - vec2f(tx * 1.3846, 0.0)).rgb * 0.316216;
  col += textureSample(hdrTex, samp, in.uv + vec2f(tx * 3.2308, 0.0)).rgb * 0.070270;
  col += textureSample(hdrTex, samp, in.uv - vec2f(tx * 3.2308, 0.0)).rgb * 0.070270;
  return vec4f(col, 1.0);
}

@fragment
fn fsBlurV(in : VSOut) -> @location(0) vec4f {
  let ty = 2.0 / max(frame.resolution.y * 0.5, 1.0);
  var col = textureSample(hdrTex, samp, in.uv).rgb * 0.227027;
  col += textureSample(hdrTex, samp, in.uv + vec2f(0.0, ty * 1.3846)).rgb * 0.316216;
  col += textureSample(hdrTex, samp, in.uv - vec2f(0.0, ty * 1.3846)).rgb * 0.316216;
  col += textureSample(hdrTex, samp, in.uv + vec2f(0.0, ty * 3.2308)).rgb * 0.070270;
  col += textureSample(hdrTex, samp, in.uv - vec2f(0.0, ty * 3.2308)).rgb * 0.070270;
  return vec4f(col, 1.0);
}

fn acesFilm(x : vec3f) -> vec3f {
  let a = 2.51;
  let b = 0.03;
  let c = 2.43;
  let d = 0.59;
  let e = 0.14;
  return clamp((x * (a * x + b)) / (x * (c * x + d) + e), vec3f(0.0), vec3f(1.0));
}

fn grain(uv : vec2f, t : f32) -> f32 {
  return fract(sin(dot(uv * 913.7 + fract(t) * 100.0, vec2f(12.9898, 78.233))) * 43758.5453) - 0.5;
}

@fragment
fn fsComposite(in : VSOut) -> @location(0) vec4f {
  let center = in.uv - vec2f(0.5);
  let r2 = dot(center, center);

  // Subtle bodycam lens chromatic aberration (amplified on damage/speed dash)
  let ca = (0.0012 + frame.postFx.x * 0.006 + frame.postFx.w * 0.0035) * r2 * 2.5;
  let rC = textureSample(hdrTex, samp, in.uv + center * ca).r;
  let gC = textureSample(hdrTex, samp, in.uv).g;
  let bC = textureSample(hdrTex, samp, in.uv - center * ca).b;
  var col = vec3f(rC, gC, bC);

  let bloom = textureSample(bloomTex, samp, in.uv).rgb;
  col += bloom * frame.biomeFlags.z;

  // Exposure + ACES Filmic Tone Mapping
  col *= frame.ambientSky.w;
  col = acesFilm(col);

  // Slight filmic contrast + saturation boost for vibrant AAA creature look
  let lum = dot(col, vec3f(0.2126, 0.7152, 0.0722));
  col = mix(vec3f(lum), col, 1.16);

  // Vignette
  let vig = smoothstep(0.95, 0.22, r2 * 1.45);
  col *= mix(0.56, 1.0, vig);

  // Damage red pulse vignette
  if (frame.postFx.x > 0.01) {
    let edge = smoothstep(0.08, 0.6, r2);
    col = mix(col, vec3f(0.92, 0.08, 0.06), edge * frame.postFx.x * 0.65);
  }

  // Capture energy pulse (cyan/gold halo)
  if (frame.postFx.z > 0.01) {
    let edge = smoothstep(0.15, 0.62, r2);
    col += vec3f(0.15, 0.75, 0.95) * edge * frame.postFx.z * 0.28;
  }

  // Subtle bodycam film grain
  col += grain(in.uv, frame.camPos.w) * 0.022;

  return vec4f(clamp(col, vec3f(0.0), vec3f(1.0)), 1.0);
}
`;

// Real 3D Textured GLB Model PBR Shader (for authentic Pokémon 3D models from Pokemon-3D-api/assets!)
// Reuses exact same HDR lighting, PCF shadow map, GGX specular, hemisphere GI, fog, hit flash, status & capture scan!
export const TEXTURED_PBR_WGSL = /* wgsl */ `
${FRAME_UNIFORM_STRUCT}
@group(0) @binding(0) var<uniform> frame : FrameUniforms;
@group(0) @binding(1) var shadowMap : texture_depth_2d;
@group(0) @binding(2) var shadowSamp : sampler_comparison;

@group(1) @binding(0) var modelSamp : sampler;
@group(1) @binding(1) var baseColorTex : texture_2d<f32>;

struct VIn {
  @location(0) pos    : vec3f,
  @location(1) normal : vec3f,
  @location(2) uv     : vec2f,
  @location(3) color  : vec4f,
};

struct ModelUniforms {
  model    : mat4x4f,
  baseCol  : vec4f,  // rgb = factor, a = alpha
  pbr      : vec4f,  // x = roughness, y = metallic, z = hasTex, w = emissiveBoost
  emissive : vec4f,  // rgb = emissive factor, w = doubleSided/rim
  fx       : vec4f,  // x = hitFlash, y = statusOverlay, z = captureScan, w = rimBoost
};
@group(2) @binding(0) var<uniform> mdl : ModelUniforms;

struct VSOut {
  @builtin(position) clipPos : vec4f,
  @location(0) worldPos : vec3f,
  @location(1) normal   : vec3f,
  @location(2) uv       : vec2f,
  @location(3) vColor   : vec4f,
  @location(4) shadowCoord : vec4f,
};

@vertex
fn vsModel(v : VIn) -> VSOut {
  let wp = mdl.model * vec4f(v.pos, 1.0);
  let nMat = mat3x3f(mdl.model[0].xyz, mdl.model[1].xyz, mdl.model[2].xyz);
  let wn = normalize(nMat * v.normal);
  var o : VSOut;
  o.clipPos = frame.viewProj * wp;
  o.worldPos = wp.xyz;
  o.normal = wn;
  o.uv = v.uv;
  o.vColor = v.color;
  o.shadowCoord = frame.lightViewProj * wp;
  return o;
}

const PI_M : f32 = 3.14159265359;

fn mDistGGX(N : vec3f, H : vec3f, roughness : f32) -> f32 {
  let a = roughness * roughness;
  let a2 = a * a;
  let NdotH = max(dot(N, H), 0.0);
  let denom = NdotH * NdotH * (a2 - 1.0) + 1.0;
  return a2 / max(PI_M * denom * denom, 0.0001);
}

fn mGeomSchlick(NdotV : f32, roughness : f32) -> f32 {
  let r = roughness + 1.0;
  let k = (r * r) / 8.0;
  return NdotV / (NdotV * (1.0 - k) + k);
}

fn mFresnel(cosTheta : f32, F0 : vec3f) -> vec3f {
  return F0 + (1.0 - F0) * pow(clamp(1.0 - cosTheta, 0.0, 1.0), 5.0);
}

fn mShadow(sc : vec4f, ndotl : f32) -> f32 {
  let proj = sc.xyz / max(sc.w, 0.0001);
  let suv = vec2f(proj.x * 0.5 + 0.5, 0.5 - proj.y * 0.5);
  if (suv.x < 0.0 || suv.x > 1.0 || suv.y < 0.0 || suv.y > 1.0 || proj.z > 1.0 || proj.z < 0.0) {
    return 1.0;
  }
  let bias = max(0.0028 * (1.0 - ndotl), 0.0008);
  let depth = proj.z - bias;
  let texel = 1.0 / 2048.0;
  var sum = 0.0;
  for (var x = -1; x <= 1; x++) {
    for (var y = -1; y <= 1; y++) {
      sum += textureSampleCompareLevel(shadowMap, shadowSamp, suv + vec2f(f32(x), f32(y)) * texel * 1.25, depth);
    }
  }
  return sum / 9.0;
}

@fragment
fn fsModel(in : VSOut, @builtin(front_facing) front : bool) -> @location(0) vec4f {
  let tCol = textureSample(baseColorTex, modelSamp, in.uv);
  let hasTex = mdl.pbr.z > 0.5;
  var albedo = select(mdl.baseCol.rgb, tCol.rgb * mdl.baseCol.rgb, hasTex) * in.vColor.rgb;
  let alpha = select(mdl.baseCol.a, tCol.a * mdl.baseCol.a, hasTex) * in.vColor.a;
  if (alpha < 0.12) { discard; }

  let roughness = clamp(mdl.pbr.x, 0.14, 0.96);
  let metallic  = clamp(mdl.pbr.y, 0.0, 1.0);

  let Nraw = normalize(in.normal);
  let N = select(-Nraw, Nraw, front);
  let V = normalize(frame.camPos.xyz - in.worldPos);
  let NdotV = max(dot(N, V), 0.001);
  let F0 = mix(vec3f(0.04), albedo, metallic);

  let Lsun = normalize(frame.sunDir.xyz);
  let Hsun = normalize(V + Lsun);
  let NdotL = max(dot(N, Lsun), 0.0);
  let shadow = mShadow(in.shadowCoord, NdotL);
  let radiance = frame.sunColor.rgb * frame.sunDir.w * (1.0 + frame.biomeFlags.y * 0.9);

  let D = mDistGGX(N, Hsun, roughness);
  let G = mGeomSchlick(NdotV, roughness) * mGeomSchlick(NdotL, roughness);
  let F = mFresnel(max(dot(Hsun, V), 0.0), F0);
  let spec = (D * G * F) / max(4.0 * NdotV * NdotL + 0.0001, 0.001);
  let kD = (vec3f(1.0) - F) * (1.0 - metallic);
  var Lo = (kD * albedo / PI_M + spec) * radiance * NdotL * (0.35 + 0.65 * shadow);

  let count = min(frame.lightCount.x, 24u);
  for (var i = 0u; i < count; i++) {
    let pl = frame.lights[i];
    let toL = pl.posRadius.xyz - in.worldPos;
    let distSq = dot(toL, toL);
    let r = max(pl.posRadius.w, 0.1);
    if (distSq > r * r) { continue; }
    let dist = sqrt(distSq);
    let L = toL / max(dist, 0.001);
    let atten = pow(clamp(1.0 - dist / r, 0.0, 1.0), 2.0) * pl.colorInt.w;
    let ndl = max(dot(N, L), 0.0);
    if (ndl <= 0.0) { continue; }
    let H = normalize(V + L);
    let pD = mDistGGX(N, H, roughness);
    let pG = mGeomSchlick(NdotV, roughness) * mGeomSchlick(ndl, roughness);
    let pF = mFresnel(max(dot(H, V), 0.0), F0);
    let pSpec = (pD * pG * pF) / max(4.0 * NdotV * ndl + 0.0001, 0.001);
    Lo += ((vec3f(1.0) - pF) * (1.0 - metallic) * albedo / PI_M + pSpec) * pl.colorInt.rgb * atten * ndl;
  }

  // Rich ambient bounce + slight vibrancy so real Pokémon textures pop crisply in every biome!
  let hemiT = N.y * 0.5 + 0.5;
  let irr = mix(frame.ambientGround.rgb, frame.ambientSky.rgb, hemiT) * 1.18 + vec3f(0.18, 0.20, 0.22);
  let rimPow = pow(1.0 - NdotV, 2.8);
  let satLum = dot(albedo, vec3f(0.2126, 0.7152, 0.0722));
  let vividAlbedo = clamp(mix(vec3f(satLum), albedo, 1.18), vec3f(0.0), vec3f(1.2));
  var color = vividAlbedo * irr * (1.0 - metallic * 0.3) + Lo + mdl.emissive.rgb * mdl.pbr.w;

  // Rim highlight (stronger for Shinies & bosses!)
  let rimCol = select(vec3f(0.65, 0.88, 1.0), vec3f(1.5, 1.25, 0.45), mdl.fx.w > 0.85);
  color += rimCol * rimPow * (0.28 + mdl.fx.w * 0.72);

  // Hit flash
  if (mdl.fx.x > 0.01) {
    color = mix(color, vec3f(3.0, 2.7, 2.3), clamp(mdl.fx.x, 0.0, 1.0));
  }
  // Status overlay
  if (mdl.fx.y > 0.05) {
    let sIdx = floor(mdl.fx.y);
    let sAmt = fract(mdl.fx.y);
    var sCol = vec3f(1.0, 0.45, 0.1);
    if (sIdx == 1.0) { sCol = vec3f(0.3, 0.9, 1.0); }
    else if (sIdx == 2.0) { sCol = vec3f(0.45, 0.8, 1.0); }
    else if (sIdx == 3.0) { sCol = vec3f(0.75, 0.25, 1.0); }
    color += sCol * (rimPow * 1.4 + 0.25) * sAmt * 1.75;
  }
  // Capture scan energy glow
  if (mdl.fx.z > 0.01) {
    let scan = 0.5 + 0.5 * sin(in.worldPos.y * 18.0 - frame.camPos.w * 14.0);
    color = mix(color, vec3f(2.6, 0.45, 0.55) + vec3f(0.8, 1.5, 2.2) * scan, clamp(mdl.fx.z, 0.0, 1.0));
  }

  // Atmospheric volumetric fog
  let dist = length(in.worldPos - frame.camPos.xyz);
  let hFall = exp(-max(in.worldPos.y - 1.0, 0.0) * frame.fogColor.w);
  let fogAmt = clamp(1.0 - exp(-dist * frame.sunColor.w * (0.45 + 0.55 * hFall)), 0.0, 0.88);
  color = mix(color, frame.fogColor.rgb, fogAmt);

  return vec4f(max(color, vec3f(0.0)), alpha);
}
`;

