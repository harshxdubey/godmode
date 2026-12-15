// GLSL for the Earth surface and atmosphere. Lighting uses a fixed world-space sun direction.

export const earthVertex = /* glsl */ `
  varying vec2 vUv;
  varying vec3 vNormalW;
  varying vec3 vPosW;
  varying vec3 vLocal; // planet-local direction: damage is computed here so it rotates with the planet
  void main() {
    vUv = uv;
    vLocal = normalize(position);
    vNormalW = normalize(mat3(modelMatrix) * normal);
    vec4 wp = modelMatrix * vec4(position, 1.0);
    vPosW = wp.xyz;
    gl_Position = projectionMatrix * viewMatrix * wp;
  }
`;

export const earthFragment = /* glsl */ `
  uniform sampler2D uDay;
  uniform sampler2D uNight;
  uniform sampler2D uSpecular;
  uniform float uHasSpecular;
  uniform vec3 uSunDir;
  uniform float uDamage;      // 0..1, display-only (derived from engine health)
  // Persistent damage (see DamageField.ts). MAX_* come from material defines.
  uniform vec4 uCraters[MAX_CRATERS];    // xyz = local dir, w = radius (radians)
  uniform vec4 uCraterInfo[MAX_CRATERS]; // x = birth, y = cooling constant, z = strength, w = quench time
  uniform int uCraterCount;
  uniform vec4 uBurns[MAX_BURNS];
  uniform vec4 uBurnInfo[MAX_BURNS];
  uniform int uBurnCount;
  uniform vec4 uFreeze[MAX_FREEZE];      // xyz = local dir, w = final radius
  uniform vec4 uFreezeInfo[MAX_FREEZE];  // x = birth, y = spread seconds, z = strength
  uniform int uFreezeCount;
  uniform vec4 uMelt;       // meltdown epicentre xyz, w = spread angle
  uniform vec4 uMeltState;  // x heat, y crack persistence, z instability, w shatter
  uniform vec4 uFx;         // x flash scale
  uniform float uTime;
  uniform sampler2D uScarMap; // r = char, g = ice
  varying vec2 vUv;
  varying vec3 vNormalW;
  varying vec3 vPosW;
  varying vec3 vLocal;

  float hash3(vec3 p) { return fract(sin(dot(p, vec3(127.1, 311.7, 74.7))) * 43758.5453); }
  float vnoise(vec3 p) {
    vec3 i = floor(p); vec3 f = fract(p); f = f * f * (3.0 - 2.0 * f);
    return mix(mix(mix(hash3(i), hash3(i + vec3(1,0,0)), f.x), mix(hash3(i + vec3(0,1,0)), hash3(i + vec3(1,1,0)), f.x), f.y),
               mix(mix(hash3(i + vec3(0,0,1)), hash3(i + vec3(1,0,1)), f.x), mix(hash3(i + vec3(0,1,1)), hash3(i + vec3(1,1,1)), f.x), f.y), f.z);
  }
  vec3 lavaColor(float h) {
    vec3 c = mix(vec3(0.35, 0.02, 0.0), vec3(1.0, 0.32, 0.03), smoothstep(0.0, 0.5, h));
    return mix(c, vec3(1.0, 0.85, 0.45), smoothstep(0.6, 1.0, h));
  }
  float quenchK(float q) { return q > 0.0 ? exp(-max(uTime - q, 0.0) * 2.5) : 1.0; }

  void main() {
    vec3 n = normalize(vNormalW);
    vec3 v = normalize(cameraPosition - vPosW);
    float ndl = dot(n, uSunDir);

    vec3 day = texture2D(uDay, vUv).rgb;
    vec3 night = texture2D(uNight, vUv).rgb;

    // scorched tint as the planet loses health (purely visual)
    day = mix(day, day * vec3(0.75, 0.45, 0.32), uDamage * 0.55);

    // ---- persistent damage ----
    vec4 scarS = texture2D(uScarMap, vUv);
    float scar = clamp(scarS.r, 0.0, 1.0);
    float crackN = vnoise(vLocal * 55.0) * 0.6 + vnoise(vLocal * 140.0) * 0.4;
    day *= 1.0 - scar * (0.72 + 0.2 * crackN);           // baked char (cooled craters, trails)
    night *= 1.0 - smoothstep(0.05, 0.4, scar);          // cities destroyed there
    vec3 dmgEmissive = vec3(0.0);
    float iceMelt = 0.0;

    for (int i = 0; i < MAX_CRATERS; i++) {
      if (i >= uCraterCount) break;
      vec4 c = uCraters[i];
      vec4 info = uCraterInfo[i];
      float age = max(uTime - info.x, 0.0);
      float r = c.w;
      float reach = max(r * 2.6, age < 2.2 ? age * 0.26 + 0.06 : 0.0);
      float cd = dot(vLocal, c.xyz);
      if (cd < cos(reach)) continue;
      float d = acos(clamp(cd, -1.0, 1.0));
      float t = d / r;
      float wob = (vnoise(vLocal * 38.0 + float(i)) - 0.5) * 0.22;   // irregular edges
      float tw = t + wob;
      float bowl = 1.0 - smoothstep(0.45, 1.0, tw);
      float rim = exp(-pow((tw - 1.02) / 0.16, 2.0));
      float ejecta = step(1.0, tw) * (1.0 - smoothstep(1.0, 2.3, tw)) * (0.55 + 0.45 * crackN);
      day *= mix(1.0, 0.08, bowl * info.z);
      day *= 1.0 - 0.45 * ejecta * info.z;
      day += vec3(0.10, 0.07, 0.05) * rim * info.z;
      // molten core, cooling over time (y = cooling constant); frozen craters cool at once
      float heat = exp(-age / info.y) * quenchK(info.w);
      float core = 1.0 - smoothstep(0.0, 0.75, tw);
      float veins = smoothstep(0.35, 0.75, crackN);
      dmgEmissive += lavaColor(heat) * core * (0.35 + 0.65 * veins) * heat * 2.6 * info.z;
      dmgEmissive += vec3(0.45, 0.06, 0.0) * core * veins * 0.08 * (1.0 - heat); // faint embers
      iceMelt = max(iceMelt, heat * (1.0 - smoothstep(r * 1.1, r * 2.4, d)));
      // impact flash on the surface (brief, concentrated); small meteors get smaller flashes/rings
      float big = clamp(r / 0.075, 0.25, 1.0);
      dmgEmissive += vec3(1.0, 0.82, 0.55) * exp(-age * 9.0) * (1.0 - smoothstep(0.0, 2.0, t)) * 3.0 * uFx.x * big;
      // shockwave: a thin, fading ring travelling along the surface
      if (age < 2.2) {
        float k = age / 2.2;
        float wr = age * 0.26 + 0.02;
        float ring = exp(-pow((d - wr) / (0.010 + age * 0.006), 2.0)) * (1.0 - k) * (1.0 - k);
        float inner = smoothstep(wr, wr * 0.6, d) * (1.0 - k) * 0.12;
        dmgEmissive += vec3(1.0, 0.5, 0.18) * (ring * 0.55 + inner) * big * big;
      }
    }

    // laser trails / tidal scars: small overlapping molten spots
    for (int i = 0; i < MAX_BURNS; i++) {
      if (i >= uBurnCount) break;
      vec4 b = uBurns[i];
      float cd = dot(vLocal, b.xyz);
      if (cd < cos(b.w * 2.2)) continue;
      vec4 info = uBurnInfo[i];
      float age = max(uTime - info.x, 0.0);
      float d = acos(clamp(cd, -1.0, 1.0));
      float t = d / b.w + (vnoise(vLocal * 70.0 + float(i)) - 0.5) * 0.35;
      float core = 1.0 - smoothstep(0.25, 1.0, t);
      float glow = 1.0 - smoothstep(0.0, 2.2, t);
      day *= mix(1.0, 0.22, core * info.z);
      float heat = exp(-age / info.y) * quenchK(info.w);
      dmgEmissive += lavaColor(heat) * core * heat * 2.4 * info.z;
      dmgEmissive += vec3(1.0, 0.35, 0.08) * glow * heat * heat * 0.35 * info.z;
      iceMelt = max(iceMelt, heat * glow);
    }

    // core meltdown: spreading lava cracks, molten pools, heating; instability; shattered remnant
    vec4 ms = uMeltState;
    if (ms.x + ms.y + ms.z + ms.w > 0.001) {
      float dEpi = acos(clamp(dot(vLocal, uMelt.xyz), -1.0, 1.0));
      float spread = 1.0 - smoothstep(uMelt.w - 0.3, uMelt.w, dEpi);
      float n1 = vnoise(vLocal * 6.0);
      float n2 = vnoise(vLocal * 15.0 + 3.1);
      float ridge = 1.0 - smoothstep(0.0, 0.022, abs(n1 - 0.5));
      float ridge2 = 1.0 - smoothstep(0.0, 0.016, abs(n2 - 0.5));
      float crack = max(ridge, ridge2 * 0.7);
      float pool = smoothstep(0.7, 0.78, vnoise(vLocal * 3.2 + vec3(uTime * 0.03)));
      float meltHeat = spread * ms.x;
      float crackAmt = clamp(crack * max(meltHeat, max(ms.y, ms.z)), 0.0, 1.0);
      day *= 1.0 - crackAmt * 0.8;
      day = mix(day, day * vec3(0.8, 0.42, 0.28), meltHeat * 0.6);
      day = mix(day, vec3(0.05, 0.02, 0.01), pool * meltHeat * 0.9);
      float flick = 0.75 + 0.25 * sin(uTime * 7.0 + n1 * 30.0);
      dmgEmissive += lavaColor(0.3 + 0.3 * meltHeat) * crack * (meltHeat * 1.3 + ms.z * 1.0 * flick + ms.y * spread * 0.18);
      float poolVein = smoothstep(0.45, 0.8, vnoise(vLocal * 40.0 + vec3(uTime * 0.2)));
      dmgEmissive += lavaColor(0.2 + 0.3 * poolVein) * pool * meltHeat * (0.35 + 0.6 * poolVein);
      dmgEmissive += vec3(0.35, 0.05, 0.0) * meltHeat * 0.06;
      iceMelt = max(iceMelt, meltHeat);
      if (ms.w > 0.0) {
        float cell = vnoise(vLocal * 4.0);
        float fissure = 1.0 - smoothstep(0.0, 0.08, abs(cell - 0.5));
        day = mix(day, vec3(0.04, 0.03, 0.03) + day * 0.15, ms.w);
        night *= 1.0 - ms.w;
        dmgEmissive += lavaColor(0.55) * fissure * ms.w * 1.6 + vec3(0.3, 0.04, 0.0) * ms.w * 0.2;
      }
    }

    // absolute freeze: ice spreads from each point; hot ground melts it
    float ice = clamp(scarS.g, 0.0, 1.0);
    float frostEdge = 0.0;
    for (int i = 0; i < MAX_FREEZE; i++) {
      if (i >= uFreezeCount) break;
      vec4 f = uFreeze[i];
      float cd = dot(vLocal, f.xyz);
      if (cd < cos(min(f.w * 1.15, 3.1))) continue;
      vec4 info = uFreezeInfo[i];
      float age = uTime - info.x;
      if (age < 0.0) continue;
      float r = f.w * smoothstep(0.0, 1.0, age / info.y);
      float d = acos(clamp(cd, -1.0, 1.0)) + (vnoise(vLocal * 22.0 + float(i)) - 0.5) * 0.06;
      ice = max(ice, (1.0 - smoothstep(r * 0.6, r, d)) * info.z);
      frostEdge = max(frostEdge, exp(-pow((d - r) / 0.012, 2.0)) * (1.0 - smoothstep(info.y * 0.9, info.y * 1.3, age)));
    }
    ice *= 1.0 - clamp(iceMelt, 0.0, 1.0);
    vec3 iceCol = mix(vec3(0.58, 0.72, 0.88), vec3(0.82, 0.9, 0.97), vnoise(vLocal * 60.0));
    iceCol *= 0.86 + 0.14 * crackN;
    float terrain = dot(day, vec3(0.299, 0.587, 0.114));
    iceCol *= 0.72 + 0.28 * clamp(terrain * 2.2, 0.0, 1.0); // relief and coastlines show through (never brighter than 1)
    iceCol = mix(iceCol, vec3(0.55, 0.75, 0.95), 0.18 * (1.0 - ice)); // bluish thin ice at the margins
    day = mix(day, iceCol, ice * 0.85);
    night *= 1.0 - ice;
    dmgEmissive += vec3(0.6, 0.85, 1.0) * frostEdge * 0.6 * uFx.x;

    float dayMix = smoothstep(-0.12, 0.28, ndl);
    vec3 color = day * (max(ndl, 0.0) * 1.15 + 0.015);

    // ocean / ice specular glint
    float oceanMask = uHasSpecular > 0.5
      ? texture2D(uSpecular, vUv).r
      : smoothstep(0.08, 0.0, day.r - day.b * 0.6);
    oceanMask = max(oceanMask * (1.0 - ice), ice * 0.7);
    vec3 h = normalize(uSunDir + v);
    float spec = pow(max(dot(n, h), 0.0), 60.0) * oceanMask * dayMix;
    color += vec3(1.0, 0.95, 0.85) * spec * 0.55;

    // city lights only on the night side
    color += night * pow(1.0 - dayMix, 1.5) * vec3(1.0, 0.82, 0.55) * 1.6;

    // warm twilight band at the terminator
    color += vec3(1.0, 0.42, 0.15) * exp(-abs(ndl) * 14.0) * 0.08 * day;

    color += dmgEmissive; // emissive: visible on the night side too

    // inner atmospheric rim (Fresnel), brighter on the lit side
    float fres = pow(1.0 - max(dot(n, v), 0.0), 3.0);
    color += vec3(0.30, 0.62, 1.0) * fres * (0.15 + 0.85 * smoothstep(-0.25, 0.6, ndl)) * 0.9 * (1.0 - ms.w * 0.8);

    gl_FragColor = vec4(color, 1.0);
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
  }
`;

export const atmosphereVertex = /* glsl */ `
  varying vec3 vNormalW;
  varying vec3 vPosW;
  void main() {
    vNormalW = normalize(mat3(modelMatrix) * normal);
    vec4 wp = modelMatrix * vec4(position, 1.0);
    vPosW = wp.xyz;
    gl_Position = projectionMatrix * viewMatrix * wp;
  }
`;

// Rendered on the BACK side of a slightly larger sphere with additive blending.
export const atmosphereFragment = /* glsl */ `
  uniform vec3 uSunDir;
  uniform vec3 uColor;
  uniform vec4 uAtmoTint; // rgb + amount (ice: pale blue-white, meltdown: orange-red)
  uniform float uIntensity;
  uniform float uLimb;
  varying vec3 vNormalW;
  varying vec3 vPosW;
  void main() {
    vec3 n = normalize(vNormalW);
    vec3 v = normalize(cameraPosition - vPosW);
    // Back faces of the shell: dot(n,v) is 0 at the shell's outer edge and about -uLimb
    // where it lines up with the planet's limb. Peak at the limb, fade to 0 outward.
    float x = clamp(-dot(n, v) / uLimb, 0.0, 1.0);
    float rim = pow(x, 3.0);
    float sun = 0.12 + 0.88 * smoothstep(-0.35, 0.55, dot(n, uSunDir));
    float a = rim * sun * uIntensity * (1.0 + uAtmoTint.a * 0.35);
    vec3 col = mix(uColor, uAtmoTint.rgb, clamp(uAtmoTint.a, 0.0, 1.0));
    gl_FragColor = vec4(col * a, a);
    #include <colorspace_fragment>
  }
`;
