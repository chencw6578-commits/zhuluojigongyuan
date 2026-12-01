import * as THREE from 'three';
import { MAX_HEIGHT, MIN_HEIGHT, WORLD_SIZE } from './IslandGenerator';

export interface WaterSystem {
  mesh: THREE.Mesh;
  uniforms: {
    uTime: { value: number };
    uSunDirection: { value: THREE.Vector3 };
    uSunColor: { value: THREE.Color };
    uSkyColor: { value: THREE.Color };
    uHorizonColor: { value: THREE.Color };
    uFogColor: { value: THREE.Color };
    uFogDensity: { value: number };
    uTerrainMap: { value: THREE.DataTexture };
    uWorldSize: { value: number };
    uMinHeight: { value: number };
    uMaxHeight: { value: number };
    uWaveCount: { value: number };
    uBreachCenter: { value: THREE.Vector2 };
    uBreachAge: { value: number };
  };
  update: (time: number, sunDir: THREE.Vector3, sunCol: THREE.Color, skyCol: THREE.Color, fogCol: THREE.Color, fogDensity: number) => void;
  triggerBreach: (x: number, z: number) => void;
  setWaveCount: (count: number) => void;
  dispose: () => void;
}

export function createWaterSystem(terrainMap: THREE.DataTexture): WaterSystem {
  const geometry = new THREE.PlaneGeometry(14000, 14000, 220, 220);
  geometry.rotateX(-Math.PI / 2);

  const uniforms = {
    uTime: { value: 0 },
    uSunDirection: { value: new THREE.Vector3(0.5, 0.4, -0.6).normalize() },
    uSunColor: { value: new THREE.Color(0xfff1d6) },
    uSkyColor: { value: new THREE.Color(0x4b87c2) },
    uHorizonColor: { value: new THREE.Color(0x9bc4df) },
    uFogColor: { value: new THREE.Color(0x9bc4df) },
    uFogDensity: { value: 0.00018 },
    uTerrainMap: { value: terrainMap },
    uWorldSize: { value: WORLD_SIZE },
    uMinHeight: { value: MIN_HEIGHT },
    uMaxHeight: { value: MAX_HEIGHT },
    uWaveCount: { value: 4 },
    uBreachCenter: { value: new THREE.Vector2(2500, 2100) },
    uBreachAge: { value: 99.0 },
  };

  const material = new THREE.ShaderMaterial({
    uniforms,
    transparent: true,
    depthWrite: true,
    vertexShader: `
      uniform float uTime;
      uniform float uWaveCount;
      uniform sampler2D uTerrainMap;
      uniform float uWorldSize;
      uniform float uMinHeight;
      uniform float uMaxHeight;

      varying vec3 vWorldPos;
      varying vec3 vNormal;
      varying float vDepth;
      varying float vCrest;

      vec3 gerstnerWave(vec4 wave, vec3 p, inout vec3 tangent, inout vec3 binormal) {
        float steepness = wave.z;
        float wavelength = wave.w;
        float k = 6.2831853 / wavelength;
        float c = sqrt(9.8 / k);
        vec2 d = normalize(wave.xy);
        float f = k * (dot(d, p.xz) - c * uTime);
        float a = steepness / k;

        tangent += vec3(
          -d.x * d.x * (steepness * sin(f)),
          d.x * (steepness * cos(f)),
          -d.x * d.y * (steepness * sin(f))
        );
        binormal += vec3(
          -d.x * d.y * (steepness * sin(f)),
          d.y * (steepness * cos(f)),
          -d.y * d.y * (steepness * sin(f))
        );
        return vec3(
          d.x * (a * cos(f)),
          a * sin(f),
          d.y * (a * cos(f))
        );
      }

      void main() {
        vec4 worldBase = modelMatrix * vec4(position, 1.0);
        vec2 mapUv = (worldBase.xz + uWorldSize * 0.5) / uWorldSize;
        float terrainH = uMinHeight;
        if (mapUv.x >= 0.0 && mapUv.x <= 1.0 && mapUv.y >= 0.0 && mapUv.y <= 1.0) {
          float hNorm = texture2D(uTerrainMap, mapUv).r;
          terrainH = mix(uMinHeight, uMaxHeight, hNorm);
        }
        float depth = max(0.0, -terrainH);
        vDepth = depth;

        // Dampen ocean swells inside shallow lagoon & shoreline
        float swellScale = smoothstep(0.0, 14.0, depth);
        vec3 p = worldBase.xyz;
        vec3 tangent = vec3(1.0, 0.0, 0.0);
        vec3 binormal = vec3(0.0, 0.0, 1.0);
        vec3 disp = vec3(0.0);

        disp += gerstnerWave(vec4(0.85, 0.52, 0.16 * swellScale, 92.0), p, tangent, binormal);
        if (uWaveCount >= 2.0) {
          disp += gerstnerWave(vec4(-0.42, 0.91, 0.12 * swellScale, 54.0), p, tangent, binormal);
        }
        if (uWaveCount >= 3.0) {
          disp += gerstnerWave(vec4(0.31, -0.95, 0.08 * swellScale, 28.0), p, tangent, binormal);
        }
        if (uWaveCount >= 4.0) {
          disp += gerstnerWave(vec4(-0.78, -0.62, 0.05 * swellScale, 15.0), p, tangent, binormal);
        }

        vec3 displaced = p + disp;
        vWorldPos = displaced;
        vNormal = normalize(cross(binormal, tangent));
        vCrest = clamp(disp.y * 0.35, 0.0, 1.0);

        gl_Position = projectionMatrix * viewMatrix * vec4(displaced, 1.0);
      }
    `,
    fragmentShader: `
      uniform float uTime;
      uniform vec3 uSunDirection;
      uniform vec3 uSunColor;
      uniform vec3 uSkyColor;
      uniform vec3 uHorizonColor;
      uniform vec3 uFogColor;
      uniform float uFogDensity;
      uniform sampler2D uTerrainMap;
      uniform float uWorldSize;
      uniform float uMinHeight;
      uniform float uMaxHeight;
      uniform vec2 uBreachCenter;
      uniform float uBreachAge;

      varying vec3 vWorldPos;
      varying vec3 vNormal;
      varying float vDepth;
      varying float vCrest;

      float microWave(vec2 p, float t) {
        return sin(p.x * 0.45 + t * 1.8) * cos(p.y * 0.42 - t * 1.4) * 0.5
             + sin((p.x - p.y) * 0.95 + t * 2.6) * 0.25;
      }

      void main() {
        // Re-sample high-precision terrain depth per fragment for sharp shorelines
        vec2 mapUv = (vWorldPos.xz + uWorldSize * 0.5) / uWorldSize;
        float terrainH = uMinHeight;
        if (mapUv.x >= 0.0 && mapUv.x <= 1.0 && mapUv.y >= 0.0 && mapUv.y <= 1.0) {
          terrainH = mix(uMinHeight, uMaxHeight, texture2D(uTerrainMap, mapUv).r);
        }
        float depth = vWorldPos.y - terrainH;
        if (depth < -0.2) discard;

        // Micro capillary normal ripple
        float m1 = microWave(vWorldPos.xz, uTime);
        float m2 = microWave(vWorldPos.xz + vec2(0.8, 0.5), uTime);
        vec3 rippleOffset = vec3((m1 - m2) * 0.14, 0.0, (m2 - m1) * 0.14);
        vec3 N = normalize(vNormal + rippleOffset);
        vec3 V = normalize(cameraPosition - vWorldPos);
        vec3 L = normalize(uSunDirection);

        // Beer-Lambert depth absorption: turquoise shallows -> emerald reef -> deep abyssal blue
        vec3 shallowCol = vec3(0.09, 0.64, 0.59);
        vec3 midCol     = vec3(0.03, 0.34, 0.45);
        vec3 deepCol    = vec3(0.015, 0.09, 0.19);
        float shallowT  = exp(-max(0.0, depth) * 0.14);
        float midT      = exp(-max(0.0, depth) * 0.035);
        vec3 waterBody  = mix(deepCol, midCol, midT);
        waterBody       = mix(waterBody, shallowCol, shallowT);

        // Subsurface wave-crest scattering when backlit by sun
        float sss = pow(max(0.0, dot(V, -L)), 3.0) * vCrest;
        waterBody += vec3(0.05, 0.38, 0.36) * sss * 0.85;

        // Fresnel sky reflection
        float fresnel = 0.03 + 0.97 * pow(1.0 - max(0.0, dot(N, V)), 4.5);
        vec3 R = reflect(-V, N);
        vec3 skyRefl = mix(uHorizonColor, uSkyColor, smoothstep(0.0, 0.48, max(0.0, R.y)));

        vec3 col = mix(waterBody, skyRefl, fresnel * 0.82);

        // Crisp Sun Specular Glint
        vec3 H = normalize(L + V);
        float spec = pow(max(0.0, dot(N, H)), 320.0) * 2.2;
        float broadSpec = pow(max(0.0, dot(N, H)), 38.0) * 0.22;
        col += uSunColor * (spec + broadSpec);

        // Animated Shoreline Breaking Foam + Wave Crest Whitecaps
        float shoreWave = sin(depth * 2.6 - uTime * 3.1 + sin(vWorldPos.x * 0.06) * 1.5);
        float shoreFoam = (1.0 - smoothstep(0.0, 3.6, depth)) * (0.55 + 0.45 * shoreWave);
        float crestFoam = smoothstep(0.24, 0.42, vCrest) * 0.45;
        float foam = clamp(shoreFoam + crestFoam, 0.0, 1.0);
        col = mix(col, vec3(0.92, 0.96, 0.98), foam * 0.82);

        // Mosasaurus breach expanding shockwave ring
        if (uBreachAge < 7.5) {
          float bDist = length(vWorldPos.xz - uBreachCenter);
          float ringR = uBreachAge * 38.0;
          float ring = smoothstep(14.0, 0.0, abs(bDist - ringR)) * (1.0 - uBreachAge / 7.5);
          col = mix(col, vec3(0.95, 0.98, 1.0), ring * 0.9);
        }

        // Exponential distance fog matching atmosphere
        float viewDist = length(cameraPosition - vWorldPos);
        float fogFactor = 1.0 - exp(-uFogDensity * uFogDensity * viewDist * viewDist);
        col = mix(col, uFogColor, clamp(fogFactor, 0.0, 1.0));

        // Shore transparency feathering
        float alpha = clamp(smoothstep(0.0, 1.6, depth) * 0.94 + foam * 0.5, 0.25, 0.98);
        gl_FragColor = vec4(col, alpha);
      }
    `,
  });

  const mesh = new THREE.Mesh(geometry, material);
  mesh.position.y = 0;
  mesh.receiveShadow = false;
  mesh.frustumCulled = false;

  return {
    mesh,
    uniforms,
    update: (time, sunDir, sunCol, skyCol, fogCol, fogDensity) => {
      uniforms.uTime.value = time;
      uniforms.uSunDirection.value.copy(sunDir);
      uniforms.uSunColor.value.copy(sunCol);
      uniforms.uSkyColor.value.copy(skyCol);
      uniforms.uHorizonColor.value.copy(fogCol);
      uniforms.uFogColor.value.copy(fogCol);
      uniforms.uFogDensity.value = fogDensity;
      uniforms.uBreachAge.value += 0.016;
    },
    triggerBreach: (x, z) => {
      uniforms.uBreachCenter.value.set(x, z);
      uniforms.uBreachAge.value = 0;
    },
    setWaveCount: (count) => {
      uniforms.uWaveCount.value = count;
    },
    dispose: () => {
      geometry.dispose();
      material.dispose();
    },
  };
}
