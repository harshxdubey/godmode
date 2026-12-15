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
  // Persistent damage (see DamageField.ts). MAX_CRATERS comes from material defines.
  uniform vec4 uCraters[MAX_CRATERS];    // xyz = local dir, w = radius (radians)
  uniform vec4 uCraterInfo[MAX_CRATERS]; // x = birth time, y = cooling time constant, z = strength
  uniform int uCraterCount;
  uniform float uTime;
  uniform sampler2D uScarMap;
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

  void main() {
    vec3 n = normalize(vNormalW);
    vec3 v = normalize(cameraPosition - vPosW);
    float ndl = dot(n, uSunDir);

    vec3 day = texture2D(uDay, vUv).rgb;
    vec3 night = texture2D(uNight, vUv).rgb;

    // scorched tint as the planet loses health (purely visual)
    day = mix(day, day * vec3(0.75, 0.45, 0.32), uDamage * 0.55);

    // ---- persistent damage ----
    float scar = clamp(texture2D(uScarMap, vUv).r, 0.0, 1.0);
    float crackN = vnoise(vLocal * 55.0) * 0.6 + vnoise(vLocal * 140.0) * 0.4;
    day *= 1.0 - scar * (0.72 + 0.2 * crackN);           // baked char (cooled craters)
    night *= 1.0 - smoothstep(0.05, 0.4, scar);          // cities destroyed there
    vec3 dmgEmissive = vec3(0.0);
    for (int i = 0; i < MAX_CRATERS; i++) {
      if (i >= uCraterCount) break;
      vec4 c = uCraters[i];
      vec4 info = uCraterInfo[i];
      float age = max(uTime - info.x, 0.0);
      float r = c.w;
      float d = acos(clamp(dot(vLocal, c.xyz), -1.0, 1.0));
      float reach = max(r * 2.6, age < 2.2 ? age * 0.26 + 0.06 : 0.0);
      if (d > reach) continue;
      float t = d / r;
      float wob = (vnoise(vLocal * 38.0 + float(i)) - 0.5) * 0.22;   // irregular edges
      float tw = t + wob;
      float bowl = 1.0 - smoothstep(0.45, 1.0, tw);
      float rim = exp(-pow((tw - 1.02) / 0.16, 2.0));
      float ejecta = step(1.0, tw) * (1.0 - smoothstep(1.0, 2.3, tw)) * (0.55 + 0.45 * crackN);
      day *= mix(1.0, 0.08, bowl * info.z);
      day *= 1.0 - 0.45 * ejecta * info.z;
      day += vec3(0.10, 0.07, 0.05) * rim * info.z;
      // molten core, cooling over time (y = cooling time constant)
      float heat = exp(-age / info.y);
      float core = 1.0 - smoothstep(0.0, 0.75, tw);
      float veins = smoothstep(0.35, 0.75, crackN);
      dmgEmissive += lavaColor(heat) * core * (0.35 + 0.65 * veins) * heat * 2.6 * info.z;
      dmgEmissive += vec3(0.45, 0.06, 0.0) * core * veins * 0.08 * (1.0 - heat); // faint embers
      // impact flash on the surface (brief, concentrated)
      dmgEmissive += vec3(1.0, 0.82, 0.55) * exp(-age * 9.0) * (1.0 - smoothstep(0.0, 2.0, t)) * 3.0;
      // shockwave: a thin, fading ring of heated air travelling along the surface
      if (age < 2.2) {
        float k = age / 2.2;
        float wr = age * 0.26 + 0.02;
        float ring = exp(-pow((d - wr) / (0.010 + age * 0.006), 2.0)) * (1.0 - k) * (1.0 - k);
        float inner = smoothstep(wr, wr * 0.6, d) * (1.0 - k) * 0.12; // brief heat haze behind the front
        dmgEmissive += vec3(1.0, 0.5, 0.18) * (ring * 0.55 + inner);
      }
    }

    float dayMix = smoothstep(-0.12, 0.28, ndl);
    vec3 color = day * (max(ndl, 0.0) * 1.15 + 0.015);

    // ocean specular glint
    float oceanMask = uHasSpecular > 0.5
      ? texture2D(uSpecular, vUv).r
      : smoothstep(0.08, 0.0, day.r - day.b * 0.6);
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
    color += vec3(0.30, 0.62, 1.0) * fres * (0.15 + 0.85 * smoothstep(-0.25, 0.6, ndl)) * 0.9;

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
    float a = rim * sun * uIntensity;
    gl_FragColor = vec4(uColor * a, a);
    #include <colorspace_fragment>
  }
`;
