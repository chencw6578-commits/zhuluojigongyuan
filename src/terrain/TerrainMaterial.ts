import * as THREE from 'three';
import { MAX_HEIGHT, MIN_HEIGHT, WORLD_SIZE } from './IslandGenerator';
import { TerrainTexturePack } from './ProceduralTextures';

export interface TerrainUniforms {
  uTime: { value: number };
  uWorldSize: { value: number };
  uMinHeight: { value: number };
  uMaxHeight: { value: number };
  uTerrainMap: { value: THREE.DataTexture };
  uSandTex: { value: THREE.DataTexture };
  uJungleTex: { value: THREE.DataTexture };
  uBasaltTex: { value: THREE.DataTexture };
  uVolcanicTex: { value: THREE.DataTexture };
  uMeadowTex: { value: THREE.DataTexture };
  uDetailNormal: { value: THREE.DataTexture };
  uCalderaCenter: { value: THREE.Vector2 };
  uScanOrigin: { value: THREE.Vector3 };
  uScanRadius: { value: number };
  uScanIntensity: { value: number };
}

export function createTerrainMaterial(
  terrainMap: THREE.DataTexture,
  textures: TerrainTexturePack,
  calderaCenter: THREE.Vector2,
): { material: THREE.MeshStandardMaterial; uniforms: TerrainUniforms } {
  const uniforms: TerrainUniforms = {
    uTime: { value: 0 },
    uWorldSize: { value: WORLD_SIZE },
    uMinHeight: { value: MIN_HEIGHT },
    uMaxHeight: { value: MAX_HEIGHT },
    uTerrainMap: { value: terrainMap },
    uSandTex: { value: textures.sandAlbedo },
    uJungleTex: { value: textures.jungleAlbedo },
    uBasaltTex: { value: textures.basaltAlbedo },
    uVolcanicTex: { value: textures.volcanicAlbedo },
    uMeadowTex: { value: textures.meadowAlbedo },
    uDetailNormal: { value: textures.detailNormal },
    uCalderaCenter: { value: calderaCenter.clone() },
    uScanOrigin: { value: new THREE.Vector3() },
    uScanRadius: { value: 0 },
    uScanIntensity: { value: 0 },
  };

  const material = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    roughness: 0.88,
    metalness: 0.04,
  });

  material.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, uniforms);

    shader.vertexShader =
      `
      varying vec3 vWorldPos;
      varying vec3 vWorldNormal;
      ` +
      shader.vertexShader.replace(
        '#include <begin_vertex>',
        `
        #include <begin_vertex>
        vec4 worldPositionCustom = modelMatrix * vec4(transformed, 1.0);
        vWorldPos = worldPositionCustom.xyz;
        vWorldNormal = normalize(mat3(modelMatrix) * objectNormal);
        `,
      );

    shader.fragmentShader =
      `
      uniform float uTime;
      uniform float uWorldSize;
      uniform float uMinHeight;
      uniform float uMaxHeight;
      uniform sampler2D uTerrainMap;
      uniform sampler2D uSandTex;
      uniform sampler2D uJungleTex;
      uniform sampler2D uBasaltTex;
      uniform sampler2D uVolcanicTex;
      uniform sampler2D uMeadowTex;
      uniform sampler2D uDetailNormal;
      uniform vec2 uCalderaCenter;
      uniform vec3 uScanOrigin;
      uniform float uScanRadius;
      uniform float uScanIntensity;

      varying vec3 vWorldPos;
      varying vec3 vWorldNormal;

      vec3 triplanarSample(sampler2D tex, vec3 worldPos, vec3 worldNormal, float scale) {
        vec3 blend = abs(worldNormal);
        blend = pow(blend, vec3(4.0));
        blend /= max(blend.x + blend.y + blend.z, 0.0001);
        vec3 xProj = texture2D(tex, worldPos.zy * scale).rgb;
        vec3 yProj = texture2D(tex, worldPos.xz * scale).rgb;
        vec3 zProj = texture2D(tex, worldPos.xy * scale).rgb;
        return xProj * blend.x + yProj * blend.y + zProj * blend.z;
      }

      float hash21(vec2 p) {
        p = fract(p * vec2(123.34, 456.21));
        p += dot(p, p + 45.32);
        return fract(p.x * p.y);
      }
      ` +
      shader.fragmentShader
        .replace(
          '#include <color_fragment>',
          `
          #include <color_fragment>
          vec2 mapUv = (vWorldPos.xz + (uWorldSize * 0.5)) / uWorldSize;
          vec4 geoData = texture2D(uTerrainMap, clamp(mapUv, 0.0, 1.0));
          float h = vWorldPos.y;
          float moisture = geoData.g;
          float erosion = geoData.b;
          float bakedAO = geoData.a;

          vec3 nWorld = normalize(vWorldNormal);
          float slope = 1.0 - clamp(nWorld.y, 0.0, 1.0);

          // Macro & micro UVs to break tiling
          vec2 uvNear = vWorldPos.xz * 0.028;
          vec2 uvFar = vWorldPos.xz * 0.0065;

          vec3 sandCol = mix(texture2D(uSandTex, uvNear).rgb, texture2D(uSandTex, uvFar).rgb, 0.45);
          vec3 jungleCol = mix(texture2D(uJungleTex, uvNear * 1.1).rgb, texture2D(uJungleTex, uvFar).rgb, 0.45);
          vec3 meadowCol = mix(texture2D(uMeadowTex, uvNear * 1.2).rgb, texture2D(uMeadowTex, uvFar).rgb, 0.45);
          vec3 volcanicCol = triplanarSample(uVolcanicTex, vWorldPos, nWorld, 0.022);
          // Forced Triplanar Mapping on steep basalt walls -> zero UV stretching!
          vec3 basaltCol = mix(
            triplanarSample(uBasaltTex, vWorldPos, nWorld, 0.024),
            triplanarSample(uBasaltTex, vWorldPos, nWorld, 0.007),
            0.42
          );

          // Height & moisture biome splatting
          float sandMask = 1.0 - smoothstep(2.5, 14.0, h);
          float highlandMask = smoothstep(175.0, 290.0, h);
          float calderaDist = length(vWorldPos.xz - uCalderaCenter);
          float volcanoMask = (1.0 - smoothstep(380.0, 1180.0, calderaDist)) * smoothstep(140.0, 320.0, h);

          // Start with lush jungle floor or meadow depending on elevation & moisture
          vec3 groundCol = mix(meadowCol, jungleCol, smoothstep(0.28, 0.68, moisture) * (1.0 - highlandMask * 0.7));
          groundCol = mix(groundCol, meadowCol * 1.05, highlandMask * 0.75);
          groundCol = mix(groundCol, sandCol, sandMask);
          groundCol = mix(groundCol, volcanicCol, clamp(volcanoMask + smoothstep(420.0, 620.0, h) * 0.65, 0.0, 1.0));

          // Hydraulic erosion gullies expose darker damp mineral sediment
          groundCol = mix(groundCol, basaltCol * 0.78, clamp(erosion * 0.65, 0.0, 0.6));

          // Steep slope blends smoothly into triplanar basalt cliff
          float cliffMask = smoothstep(0.22, 0.46, slope);
          vec3 terrainAlbedo = mix(groundCol, basaltCol, cliffMask);

          // 0-3m Shoreline wetness darkening & wave-wash sheen
          float waveOsc = sin(uTime * 1.6 + vWorldPos.x * 0.04) * 0.45;
          float wetBand = 1.0 - smoothstep(-0.5, 3.2 + waveOsc, h);
          terrainAlbedo *= mix(1.0, 0.56, wetBand);

          // Apply baked cavity AO
          terrainAlbedo *= mix(0.62, 1.04, bakedAO);

          diffuseColor.rgb = terrainAlbedo;
          `,
        )
        .replace(
          '#include <roughnessmap_fragment>',
          `
          #include <roughnessmap_fragment>
          float wetRoughBand = 1.0 - smoothstep(-0.5, 3.2, vWorldPos.y);
          roughnessFactor = mix(roughnessFactor, 0.24, wetRoughBand * 0.85);
          `,
        )
        .replace(
          '#include <emissivemap_fragment>',
          `
          #include <emissivemap_fragment>
          // Caldera molten magma fissures inside the northern crater
          float cDistFrag = length(vWorldPos.xz - uCalderaCenter);
          if (cDistFrag < 320.0) {
            float craterMask = 1.0 - smoothstep(110.0, 310.0, cDistFrag);
            float lowFloor = 1.0 - smoothstep(320.0, 445.0, vWorldPos.y);
            float pulse = 0.82 + 0.18 * sin(uTime * 2.1 + vWorldPos.x * 0.03 + vWorldPos.z * 0.03);
            float crackNoise = sin(vWorldPos.x * 0.09) * cos(vWorldPos.z * 0.09) + 0.5 * sin((vWorldPos.x + vWorldPos.z) * 0.18);
            float fissure = smoothstep(0.45, 0.92, crackNoise);
            float lavaCore = (1.0 - smoothstep(45.0, 125.0, cDistFrag)) * lowFloor;
            float lavaGlow = clamp(lavaCore + fissure * craterMask * lowFloor * 0.85, 0.0, 1.0) * pulse;
            totalEmissiveRadiance += mix(vec3(1.1, 0.22, 0.02), vec3(2.4, 0.85, 0.12), lavaCore) * lavaGlow;
          }

          // Bio-Scanner expanding holographic sonar wave across island terrain
          if (uScanIntensity > 0.001) {
            float scanDist = length(vWorldPos.xz - uScanOrigin.xz);
            float ringDiff = abs(scanDist - uScanRadius);
            float ringMask = smoothstep(75.0, 0.0, ringDiff);
            float gridLine = step(0.92, fract(vWorldPos.x * 0.05)) + step(0.92, fract(vWorldPos.z * 0.05));
            vec3 scanCol = vec3(0.08, 0.95, 0.82);
            totalEmissiveRadiance += scanCol * (ringMask * 1.45 + ringMask * gridLine * 0.65) * uScanIntensity;
          }
          `,
        );
  };

  material.customProgramCacheKey = () => 'nublar-triplanar-terrain-v1';

  return { material, uniforms };
}
