// GLSL for the Earth surface and atmosphere. Lighting uses a fixed world-space sun direction.

export const earthVertex = /* glsl */ `
  varying vec2 vUv;
  varying vec3 vNormalW;
  varying vec3 vPosW;
  void main() {
    vUv = uv;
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
  varying vec2 vUv;
  varying vec3 vNormalW;
  varying vec3 vPosW;

  void main() {
    vec3 n = normalize(vNormalW);
    vec3 v = normalize(cameraPosition - vPosW);
    float ndl = dot(n, uSunDir);

    vec3 day = texture2D(uDay, vUv).rgb;
    vec3 night = texture2D(uNight, vUv).rgb;

    // scorched tint as the planet loses health (purely visual)
    day = mix(day, day * vec3(0.75, 0.45, 0.32), uDamage * 0.55);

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
