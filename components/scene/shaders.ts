// GLSL for the Earth surface and atmosphere. Lighting uses a fixed world-space sun direction.

export const earthVertex = /* glsl */ `
  // Phase 3C: the sphere is displaced by the permanent damage map (R = signed height in radii),
  // so craters, trenches and erosion are real geometry that changes the silhouette.
  uniform sampler2D uDamageMap;
  uniform vec4 uDamageInfo; // MAX_DEPTH, MAX_RIM, CRUST_DEPTH, displacement on/off
  varying vec2 vUv;
  varying vec3 vNormalW;
  varying vec3 vEastW;
  varying vec3 vNorthW;
  varying vec3 vPosW;
  varying vec3 vLocal; // planet-local direction: damage is computed here so it rotates with the planet
  float decodeHeight(float r) {
    float b = r * 255.0 - 128.0;
    float q = b / 128.0;
    return b < 0.0 ? -q * q * uDamageInfo.x : b / 127.0 * uDamageInfo.y; // depth: square-root encoded
  }
  void main() {
    vUv = uv;
    vLocal = normalize(position);
    float h = decodeHeight(texture2D(uDamageMap, uv).r) * uDamageInfo.w;
    vec3 displaced = position * (1.0 + h);
    vec3 east = vec3(vLocal.z, 0.0, -vLocal.x);
    east = length(east) > 1e-4 ? normalize(east) : vec3(1.0, 0.0, 0.0);
    vec3 north = cross(vLocal, east);
    mat3 m = mat3(modelMatrix);
    vNormalW = normalize(m * normal);
    vEastW = normalize(m * east);
    vNorthW = normalize(m * north);
    vec4 wp = modelMatrix * vec4(displaced, 1.0);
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
  uniform sampler2D uDamageMap; // permanent damage: r = height, g = char, b = fracture, a = ice
  uniform vec4 uDamageInfo;     // MAX_DEPTH, MAX_RIM, CRUST_DEPTH, displacement on/off
  varying vec2 vUv;
  varying vec3 vNormalW;
  varying vec3 vEastW;
  varying vec3 vNorthW;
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
  float decodeHeight(float r) {
    float b = r * 255.0 - 128.0;
    float q = b / 128.0;
    return b < 0.0 ? -q * q * uDamageInfo.x : b / 127.0 * uDamageInfo.y; // depth: square-root encoded
  }
  // thin network of crack lines (cellular look from two noise iso-lines)
  float crackLines(vec3 p, float scale, float width) {
    float a = 1.0 - smoothstep(0.0, width, abs(vnoise(p * scale) - 0.5));
    float b = 1.0 - smoothstep(0.0, width * 0.8, abs(vnoise(p * scale * 2.3 + 7.1) - 0.5));
    return max(a, b * 0.8);
  }

  void main() {
    // ---- permanent damage map (canonical grid) ----
    vec4 dm = texture2D(uDamageMap, vUv);
    float h = decodeHeight(dm.r);
    float depth = max(-h, 0.0);
    float charM = dm.g;
    float fracM = dm.b;
    float decay = uFx.z; // 1 - integrity: drives progressive deterioration

    // relief lighting: perturb the normal with the height-map slope (displaced geometry gets matching shading)
    vec2 tx = vec2(1.0 / 512.0, 1.0 / 256.0);
    float hE = decodeHeight(texture2D(uDamageMap, vUv + vec2(tx.x, 0.0)).r);
    float hW = decodeHeight(texture2D(uDamageMap, vUv - vec2(tx.x, 0.0)).r);
    float hN = decodeHeight(texture2D(uDamageMap, vUv + vec2(0.0, tx.y)).r);
    float hS = decodeHeight(texture2D(uDamageMap, vUv - vec2(0.0, tx.y)).r);
    float sinT = max(length(vLocal.xz), 0.08);
    float gE = (hE - hW) / (2.0 * tx.x * 6.2831853 * sinT);
    float gN = (hN - hS) / (2.0 * tx.y * 3.1415927);
    vec3 n = normalize(normalize(vNormalW) - (gE * normalize(vEastW) + gN * normalize(vNorthW)) * 1.6 * uDamageInfo.w);
    vec3 v = normalize(cameraPosition - vPosW);
    float ndl = dot(n, uSunDir);

    vec3 day = texture2D(uDay, vUv).rgb;
    vec3 night = texture2D(uNight, vUv).rgb;

    // global deterioration with real integrity loss: dusty, ash-darkened surface (local damage dominates)
    day = mix(day, day * vec3(0.78, 0.6, 0.48), clamp(uDamage * 0.55 + decay * 0.45, 0.0, 0.6));

    float crackN = vnoise(vLocal * 55.0) * 0.6 + vnoise(vLocal * 140.0) * 0.4;
    vec3 dmgEmissive = vec3(0.0);
    float iceMelt = 0.0;

    // ash fallout from a dying planet: grows with real integrity loss, never hides local damage
    day = mix(day, vec3(0.17, 0.14, 0.12) * (0.8 + 0.4 * crackN), decay * decay * 0.3);
    // expensive damage shading only where the map says there is damage (most pixels skip it)
    float mantle = 0.0;
    float fr = 0.0;
    if (charM + fracM + depth * 20.0 + max(h, 0.0) * 40.0 > 0.003) {
      // scorched ground fully REPLACES the healthy texture (no blue ocean / green land underneath)
      vec3 rock = mix(vec3(0.055, 0.048, 0.042), vec3(0.19, 0.15, 0.12), vnoise(vLocal * 90.0));
      rock *= 0.7 + 0.6 * crackN;
      // as integrity falls, fractured ground also chars (damage spreads from where it is, not everywhere)
      float charK = smoothstep(0.06, 0.7, max(charM, fracM * (0.3 + 0.7 * decay)));
      day = mix(day, rock, charK * 0.96);
      // ejecta/ash apron: partial darkening at low char
      day *= 1.0 - smoothstep(0.0, 0.3, charM) * 0.25;
      // raised, fractured crater rims: pale broken rock
      float rimK = smoothstep(0.0015, 0.01, h);
      day = mix(day, vec3(0.2, 0.16, 0.12) * (0.7 + 0.6 * crackN), rimK * 0.55);
      // crater floors darken with depth
      day *= 1.0 - smoothstep(0.004, 0.03, depth) * 0.45;
      // fractures: dark crack network, glowing faintly (more as the planet fails)
      fr = smoothstep(0.08, 0.7, fracM);
      float lines = crackLines(vLocal, 9.0, 0.035) * fr;
      day *= 1.0 - lines * 0.85;
      dmgEmissive += lavaColor(0.3 + 0.3 * decay) * lines * (0.03 + 0.75 * decay * decay + 0.12 * smoothstep(0.6, 1.0, fracM));
      // crust removal: exposed rocky mantle, then the glowing molten interior in the deepest wounds
      float crustK = uDamageInfo.z;
      mantle = smoothstep(crustK * 0.75, crustK * 1.15, depth);
      float strata = smoothstep(0.25, 0.75, vnoise(vLocal * 18.0 + vec3(0.0, depth * 55.0, 0.0)));
      vec3 mantleCol = mix(vec3(0.20, 0.085, 0.045), vec3(0.42, 0.19, 0.08), strata);
      day = mix(day, mantleCol, mantle);
      // deeper layers: glowing lower mantle → molten outer core → white-hot inner core
      float maxD = uDamageInfo.x;
      float lowerK = smoothstep(maxD * 0.28, maxD * 0.4, depth);
      float outerK = smoothstep(maxD * 0.58, maxD * 0.68, depth);
      float innerK = smoothstep(maxD * 0.82, maxD * 0.92, depth);
      float flow = vnoise(vLocal * 22.0 + vec3(uTime * 0.15));
      float coreVein = smoothstep(0.35, 0.75, vnoise(vLocal * 48.0 + vec3(uTime * 0.08)));
      float churn = vnoise(vLocal * 30.0 + vec3(0.0, uTime * 0.35, uTime * 0.2));
      day = mix(day, vec3(0.16, 0.05, 0.02), lowerK);
      day = mix(day, vec3(0.3, 0.07, 0.01), outerK);
      dmgEmissive += lavaColor(0.22 + 0.3 * flow) * mantle * (0.06 + 0.22 * flow * coreVein) * (1.0 - lowerK);
      dmgEmissive += lavaColor(0.35 + 0.25 * flow) * lowerK * (0.35 + 0.55 * coreVein) * (1.0 - outerK);
      float convect = smoothstep(0.3, 0.7, vnoise(vLocal * 14.0 + vec3(uTime * 0.12, -uTime * 0.09, 0.0)));
      dmgEmissive += lavaColor(0.5 + 0.3 * churn) * outerK * (0.55 + 0.35 * churn) * (1.0 - innerK);
      // inner core: convection cells (bright plumes, darker cooler lanes) instead of a flat white disc
      dmgEmissive += mix(vec3(0.75, 0.28, 0.04), vec3(1.0, 0.82, 0.5), convect) * innerK * (0.55 + 0.45 * convect + 0.12 * sin(uTime * 2.3 + churn * 6.0));

    }
    // ---- outflow around deep wounds: lava pours out over land, oceans drain into the hole ----
    // (outside the damage block: the ring of untouched ground around a pit must run this too)
    {
    float crustK = uDamageInfo.z;
    // 8 directions at two distances (4 and 9 texels): finds a deep wound nearby, in any direction,
    // and the direction it lies in (so flows can move away from / into it)
    float nearDeep = 0.0;
    vec2 toWound = vec2(0.0);
    for (int k = 0; k < 8; k++) {
      float ang = float(k) * 0.7853982;
      vec2 dirUv = vec2(cos(ang), sin(ang));
      float dm1 = max(-decodeHeight(texture2D(uDamageMap, vUv + dirUv * tx * 4.0).r), 0.0);
      float dm2 = max(-decodeHeight(texture2D(uDamageMap, vUv + dirUv * tx * 9.0).r), 0.0);
      nearDeep = max(nearDeep, max(dm1, dm2));
      toWound += dirUv * (dm1 + dm2);
    }
    // irregular reach: some flows run further than others (no perfect circles)
    float reach = 0.55 + 0.9 * vnoise(vLocal * 11.0 + vec3(4.0));
    float spill = smoothstep(crustK * 0.6, crustK * 2.0, nearDeep * reach) * (1.0 - smoothstep(crustK * 0.8, crustK * 1.3, depth));
    if (spill > 0.01) {
      // direction pointing away from the wound, in planet-local space
      vec3 eL = vec3(vLocal.z, 0.0, -vLocal.x);
      eL = length(eL) > 1e-4 ? normalize(eL) : vec3(1.0, 0.0, 0.0);
      vec3 nL = cross(vLocal, eL);
      vec3 away = -(toWound.x * eL + toWound.y * nL);
      away = length(away) > 1e-5 ? normalize(away) : eL;
      vec3 pp = vLocal * 55.0;
      float along = dot(pp, away);
      vec3 across = pp - away * along;
      vec3 base0 = texture2D(uDay, vUv).rgb; // undamaged surface: sea or land?
      float waterHere = max(uHasSpecular > 0.5 ? texture2D(uSpecular, vUv).r : 0.0, smoothstep(0.06, -0.02, base0.r - base0.b * 0.6));
      waterHere = smoothstep(0.3, 0.7, waterHere);
      float flowN = vnoise(vLocal * 22.0 + vec3(uTime * 0.15));
      // lava: soft rivers stretched along the flow, creeping outward, hottest near the wound
      float lavaStream = smoothstep(0.58, 0.88, vnoise(across * 0.35 + away * (along * 0.06 - uTime * 0.5)));
      float lavaK = spill * spill * (1.0 - waterHere) * lavaStream;
      day = mix(day, vec3(0.07, 0.045, 0.03), spill * (1.0 - waterHere) * 0.5); // cooled basalt between rivers
      dmgEmissive += lavaColor(0.3 + 0.35 * lavaStream) * lavaK * 1.2;
      // water: the sea drains into the wound as foaming torrents, boiling to steam near the magma
      float waterStream = smoothstep(0.4, 0.8, vnoise(across * 0.4 + away * (along * 0.07 + uTime * 1.1)));
      float foamFine = smoothstep(0.55, 0.85, vnoise(across * 1.1 + away * (along * 0.18 + uTime * 2.2)));
      float waterK = spill * waterHere;
      // mostly dark, churning seawater with thin foam streaks (a white sheet looked like crumpled foil)
      vec3 torrent = mix(vec3(0.012, 0.05, 0.09), vec3(0.3, 0.4, 0.47), waterStream * 0.15 + foamFine * 0.3);
      day = mix(day, torrent, waterK * 0.9);
      dmgEmissive += vec3(0.5, 0.72, 0.9) * waterK * foamFine * 0.03;
      float steam = waterK * smoothstep(crustK * 1.2, crustK * 2.5, nearDeep) * (0.5 + 0.5 * flowN);
      dmgEmissive += vec3(0.85, 0.88, 0.92) * steam * 0.07;
    }
    }
    // cities destroyed wherever the ground is ruined
    night *= 1.0 - smoothstep(0.08, 0.4, max(max(charM, fracM), depth * 25.0));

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
      // (permanent bowl/rim/ejecta come from the damage map; this loop only adds temporary heat)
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
        float fissure = 1.0 - smoothstep(0.0, 0.045, abs(cell - 0.5));
        day = mix(day, vec3(0.04, 0.03, 0.03) + day * 0.15, ms.w);
        night *= 1.0 - ms.w;
        dmgEmissive *= 1.0 - 0.45 * ms.w; // the remnant cools: local wounds stay readable
        dmgEmissive += lavaColor(0.45) * fissure * ms.w * 0.75 + vec3(0.3, 0.04, 0.0) * ms.w * 0.12;
      }
    }

    // absolute freeze: ice spreads from each point; hot ground melts it
    float ice = clamp(dm.a, 0.0, 1.0);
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
    if (ice > 0.002) {
    vec3 iceCol = mix(vec3(0.58, 0.72, 0.88), vec3(0.82, 0.9, 0.97), vnoise(vLocal * 60.0));
    iceCol *= 0.86 + 0.14 * crackN;
    // pressure ridges and fracture lines inside the ice sheet (surface detail, not a flat overlay)
    float iceCracks = crackLines(vLocal, 26.0, 0.03);
    iceCol *= 1.0 - iceCracks * 0.28;
    iceCol += vec3(0.08, 0.1, 0.12) * (1.0 - smoothstep(0.0, 0.02, abs(vnoise(vLocal * 70.0) - 0.5)));
    iceCol = mix(iceCol, iceCol * vec3(0.55, 0.62, 0.7), fr * 0.6); // fractured ground stays visible under ice
    float terrain = dot(day, vec3(0.299, 0.587, 0.114));
    iceCol *= 0.72 + 0.28 * clamp(terrain * 2.2, 0.0, 1.0); // relief and coastlines show through (never brighter than 1)
    iceCol = mix(iceCol, vec3(0.55, 0.75, 0.95), 0.18 * (1.0 - ice)); // bluish thin ice at the margins
    day = mix(day, iceCol, ice * 0.85);
    }
    night *= 1.0 - ice;
    dmgEmissive *= 1.0 - ice * 0.6; // ice dims old embers (structural damage stays)
    dmgEmissive += vec3(0.6, 0.85, 1.0) * frostEdge * 0.6 * uFx.x;

    float dayMix = smoothstep(-0.12, 0.28, ndl);
    vec3 color = day * (max(ndl, 0.0) * 1.15 + 0.015);

    // ocean / ice specular glint
    float oceanMask = uHasSpecular > 0.5
      ? texture2D(uSpecular, vUv).r
      : smoothstep(0.08, 0.0, day.r - day.b * 0.6);
    oceanMask *= smoothstep(-0.006, -0.001, h); // no sea glint on the walls of a hole — it read as shiny foil
    oceanMask = max(oceanMask * (1.0 - ice), ice * 0.7);
    vec3 hv = normalize(uSunDir + v);
    float spec = pow(max(dot(n, hv), 0.0), 60.0) * oceanMask * dayMix;
    color += vec3(1.0, 0.95, 0.85) * spec * 0.55;

    // city lights only on the night side
    color += night * pow(1.0 - dayMix, 1.5) * vec3(1.0, 0.82, 0.55) * 1.6;

    // warm twilight band at the terminator
    color += vec3(1.0, 0.42, 0.15) * exp(-abs(ndl) * 14.0) * 0.08 * day;

    color += dmgEmissive; // emissive: visible on the night side too

    // inner atmospheric rim (Fresnel), brighter on the lit side
    float fres = pow(1.0 - max(dot(n, v), 0.0), 3.0);
    float localAtmo = 1.0 - 0.75 * smoothstep(0.2, 0.8, max(charM, mantle)); // atmosphere torn away over wounds
    color += vec3(0.30, 0.62, 1.0) * fres * (0.15 + 0.85 * smoothstep(-0.25, 0.6, ndl)) * 0.9 * (1.0 - ms.w * 0.8) * (1.0 - 0.5 * decay) * localAtmo;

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
  uniform float uDecay; // 1 - integrity: thinner, dustier atmosphere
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
    float a = rim * sun * uIntensity * (1.0 + uAtmoTint.a * 0.35) * (1.0 - 0.55 * uDecay);
    vec3 col = mix(uColor, uAtmoTint.rgb, clamp(uAtmoTint.a, 0.0, 1.0));
    col = mix(col, vec3(0.75, 0.5, 0.32), uDecay * 0.6 * (1.0 - uAtmoTint.a));
    gl_FragColor = vec4(col * a, a);
    #include <colorspace_fragment>
  }
`;
