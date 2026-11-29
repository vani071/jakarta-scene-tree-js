import * as THREE from 'three';
import type { SharedAtmosphereUniforms } from './types';

export type GlassStyleId = 'sapphire' | 'champagne' | 'obsidian' | 'emerald';

export interface MaterialLibrary {
  glass: Record<GlassStyleId, THREE.MeshPhysicalMaterial>;
  glassList: THREE.MeshPhysicalMaterial[];
  lobbyGlass: THREE.MeshPhysicalMaterial;
  monasMarble: THREE.MeshPhysicalMaterial;
  monasMarbleDark: THREE.MeshStandardMaterial;
  monasGoldFlame: THREE.MeshPhysicalMaterial;
  monasBronze: THREE.MeshPhysicalMaterial;
  stoneLight: THREE.MeshStandardMaterial;
  stoneDark: THREE.MeshStandardMaterial;
  steelDark: THREE.MeshStandardMaterial;
  aluminum: THREE.MeshPhysicalMaterial;
  bronze: THREE.MeshPhysicalMaterial;
  louverMetal: THREE.MeshStandardMaterial;
  concretePlaza: THREE.MeshStandardMaterial;
  gardenPaver: THREE.MeshStandardMaterial;
  pedestrianPathway: THREE.MeshPhysicalMaterial;
  crosswalkStripe: THREE.MeshStandardMaterial;
  asphaltRoad: THREE.MeshStandardMaterial;
  seawallGranite: THREE.MeshStandardMaterial;
  parkGrass: THREE.MeshStandardMaterial;
  palmBark: THREE.MeshStandardMaterial;
  woodBark: THREE.MeshStandardMaterial;
  palmFrond: THREE.MeshStandardMaterial;
  treeFoliage: THREE.MeshStandardMaterial;
  hedgeFoliage: THREE.MeshStandardMaterial;
  distantBlock: THREE.MeshStandardMaterial;
  beaconRed: THREE.MeshStandardMaterial;
  crownAccent: THREE.MeshStandardMaterial;
  streetlampGlow: THREE.MeshStandardMaterial;
  fountainMist: THREE.MeshBasicMaterial;
  water: THREE.MeshPhysicalMaterial;
  contactShadow: THREE.MeshBasicMaterial;
  updateWindowGlow: (glowFactor: number, elapsedSec: number) => void;
  dispose: () => void;
}

function createSeededRandom(seed: number): () => number {
  let s = seed >>> 0;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

/**
 * Converts a grayscale heightfield canvas into a crisp linear Tangent-Space Normal Map using a 3x3 Sobel filter.
 */
function heightCanvasToNormalTexture(
  heightCanvas: HTMLCanvasElement,
  strength: number,
  maxAnisotropy: number,
  disposables: THREE.Texture[]
): THREE.DataTexture {
  const w = heightCanvas.width;
  const h = heightCanvas.height;
  const ctx = heightCanvas.getContext('2d')!;
  const src = ctx.getImageData(0, 0, w, h).data;
  const out = new Uint8Array(w * h * 4);
  const inv255 = 1 / 255;

  // Fast direct-indexed Sobel filter (avoids per-pixel closure & modulo overhead during preprocessing)
  for (let y = 0; y < h; y++) {
    const yPrev = (y === 0 ? h - 1 : y - 1) * w;
    const yCurr = y * w;
    const yNext = (y === h - 1 ? 0 : y + 1) * w;

    for (let x = 0; x < w; x++) {
      const xPrev = x === 0 ? w - 1 : x - 1;
      const xNext = x === w - 1 ? 0 : x + 1;

      const tl = src[(yPrev + xPrev) << 2] * inv255;
      const t = src[(yPrev + x) << 2] * inv255;
      const tr = src[(yPrev + xNext) << 2] * inv255;
      const l = src[(yCurr + xPrev) << 2] * inv255;
      const r = src[(yCurr + xNext) << 2] * inv255;
      const bl = src[(yNext + xPrev) << 2] * inv255;
      const b = src[(yNext + x) << 2] * inv255;
      const br = src[(yNext + xNext) << 2] * inv255;

      const dX = tr + 2 * r + br - (tl + 2 * l + bl);
      const dY = bl + 2 * b + br - (tl + 2 * t + tr);

      const nx = -dX * strength;
      const ny = dY * strength;
      const invLen = 1 / Math.sqrt(nx * nx + ny * ny + 1.0);

      const idx = (yCurr + x) << 2;
      out[idx] = ((nx * invLen * 0.5 + 0.5) * 255) | 0;
      out[idx + 1] = ((ny * invLen * 0.5 + 0.5) * 255) | 0;
      out[idx + 2] = ((invLen * 0.5 + 0.5) * 255) | 0;
      out[idx + 3] = 255;
    }
  }

  const tex = new THREE.DataTexture(out, w, h, THREE.RGBAFormat);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.generateMipmaps = true;
  tex.minFilter = THREE.LinearMipmapLinearFilter;
  tex.magFilter = THREE.LinearFilter;
  tex.anisotropy = maxAnisotropy;
  tex.needsUpdate = true;
  disposables.push(tex);
  return tex;
}

/**
 * Injects AAA world-space macro-variation (eliminates visible tiling across plazas, grass, marble, and stone)
 * plus optional damp-asphalt specular sheen that reflects the live sky & golden-hour horizon.
 */
function injectAaaMacroDetail(
  material: THREE.MeshStandardMaterial,
  sharedUniforms: SharedAtmosphereUniforms,
  options: {
    scale?: number;
    colorVariation?: number;
    roughVariation?: number;
    dampSheen?: boolean;
    key: string;
  }
): void {
  const scale = options.scale ?? 0.045;
  const colorVar = options.colorVariation ?? 0.14;
  const roughVar = options.roughVariation ?? 0.12;
  const dampSheen = Boolean(options.dampSheen);

  material.onBeforeCompile = (shader) => {
    shader.uniforms.uSkyHorizon = sharedUniforms.uSkyHorizon;
    shader.uniforms.uSkyZenith = sharedUniforms.uSkyZenith;
    shader.uniforms.uCityGlow = sharedUniforms.uCityGlow;
    shader.uniforms.uNightFactor = sharedUniforms.uNightFactor;
    shader.uniforms.uRainWetness = sharedUniforms.uRainWetness;
    shader.uniforms.uSnowCover = sharedUniforms.uSnowCover;

    shader.vertexShader =
      /* glsl */ `
      varying vec3 vAaaWorldPos;
      varying float vAaaWorldUp;
      ` + shader.vertexShader;

    shader.vertexShader = shader.vertexShader.replace(
      '#include <begin_vertex>',
      /* glsl */ `
      #include <begin_vertex>
      vec4 _aaaWp = vec4( transformed, 1.0 );
      #ifdef USE_INSTANCING
        _aaaWp = instanceMatrix * _aaaWp;
      #endif
      vAaaWorldPos = ( modelMatrix * _aaaWp ).xyz;
      vec3 _aaaWn = objectNormal;
      #ifdef USE_INSTANCING
        _aaaWn = mat3( instanceMatrix ) * _aaaWn;
      #endif
      vAaaWorldUp = normalize( mat3( modelMatrix ) * _aaaWn ).y;
      `
    );

    shader.fragmentShader =
      /* glsl */ `
      uniform vec3 uSkyHorizon;
      uniform vec3 uSkyZenith;
      uniform vec3 uCityGlow;
      uniform float uNightFactor;
      uniform float uRainWetness;
      uniform float uSnowCover;
      varying vec3 vAaaWorldPos;
      varying float vAaaWorldUp;

      float aaaHash(vec2 p) {
        return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453123);
      }

      float aaaNoise(vec2 p) {
        vec2 i = floor(p);
        vec2 f = fract(p);
        vec2 u = f * f * (3.0 - 2.0 * f);
        return mix(
          mix(aaaHash(i), aaaHash(i + vec2(1.0, 0.0)), u.x),
          mix(aaaHash(i + vec2(0.0, 1.0)), aaaHash(i + vec2(1.0, 1.0)), u.x),
          u.y
        );
      }

      float aaaFbm(vec2 p) {
        float v = 0.0;
        v += 0.55 * aaaNoise(p);
        v += 0.30 * aaaNoise(p * 2.17 + vec2(11.3, 4.7));
        v += 0.15 * aaaNoise(p * 4.61 + vec2(3.9, 17.2));
        return v;
      }
      ` + shader.fragmentShader;

    shader.fragmentShader = shader.fragmentShader.replace(
      '#include <color_fragment>',
      /* glsl */ `
      #include <color_fragment>
      float _aaaMacro = aaaFbm(vAaaWorldPos.xz * ${scale.toFixed(4)} + vAaaWorldPos.y * 0.02);
      float _aaaMicro = aaaNoise(vAaaWorldPos.xz * ${(scale * 5.2).toFixed(4)});
      float _aaaTone = 1.0 + (_aaaMacro - 0.5) * ${(colorVar * 2.0).toFixed(3)} + (_aaaMicro - 0.5) * ${(colorVar * 0.65).toFixed(3)};
      diffuseColor.rgb *= _aaaTone;
      // Rain darkening on porous ground/stone/asphalt
      diffuseColor.rgb *= (1.0 - uRainWetness * 0.24 * smoothstep(0.25, 0.75, vAaaWorldUp));
      // Soft drifted snow dusting on upward-facing lawns, pavers, roofs, and roads
      if (uSnowCover > 0.01) {
        float _snowNoise = aaaFbm(vAaaWorldPos.xz * 0.065 + vec2(7.1, 13.4));
        float _snowMask = smoothstep(0.68 - uSnowCover * 0.52, 0.96 - uSnowCover * 0.36, _snowNoise)
          * smoothstep(0.45, 0.85, vAaaWorldUp) * uSnowCover * 0.74;
        diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.84, 0.89, 0.96), _snowMask);
      }
      `
    );

    shader.fragmentShader = shader.fragmentShader.replace(
      '#include <roughnessmap_fragment>',
      /* glsl */ `
      #include <roughnessmap_fragment>
      {
        float _aaaR = aaaFbm(vAaaWorldPos.xz * ${(scale * 1.4).toFixed(4)} + vec2(21.4, 9.1));
        ${
          dampSheen
            ? /* glsl */ `
          // AAA damp tropical boulevard sheen patches that expand into rain-slicked reflections
          float dampPatch = mix(smoothstep(0.58, 0.78, _aaaR), smoothstep(0.22, 0.58, _aaaR), uRainWetness);
          roughnessFactor = mix(roughnessFactor, 0.11, dampPatch * (0.68 + 0.28 * uRainWetness));
          diffuseColor.rgb *= (1.0 - dampPatch * 0.22);
        `
            : /* glsl */ `
          roughnessFactor = clamp(roughnessFactor + (_aaaR - 0.5) * ${(roughVar * 2.0).toFixed(3)}, 0.12, 0.98);
          float _wetPuddle = smoothstep(0.42, 0.74, _aaaR) * uRainWetness * smoothstep(0.5, 0.85, vAaaWorldUp);
          roughnessFactor = mix(roughnessFactor, 0.18, _wetPuddle * 0.75);
        `
        }
      }
      `
    );

    shader.fragmentShader = shader.fragmentShader.replace(
      '#include <lights_fragment_end>',
      /* glsl */ `
      #include <lights_fragment_end>
      {
        float _upMask = smoothstep(0.45, 0.85, vAaaWorldUp);
        float _puddleNoise = aaaFbm(vAaaWorldPos.xz * ${(scale * 1.4).toFixed(4)} + vec2(21.4, 9.1));
        ${
          dampSheen
            ? /* glsl */ `
          float _dampMask = mix(smoothstep(0.58, 0.78, _puddleNoise), smoothstep(0.22, 0.58, _puddleNoise), uRainWetness) * _upMask;
          float _bounceGain = 0.45 + 0.52 * uRainWetness;
        `
            : /* glsl */ `
          float _dampMask = smoothstep(0.42, 0.74, _puddleNoise) * uRainWetness * _upMask;
          float _bounceGain = 0.42;
        `
        }
        if (_dampMask > 0.005) {
          vec3 _viewD = normalize(cameraPosition - vAaaWorldPos);
          float _fBase = clamp(1.0 - max(_viewD.y, 0.0), 0.0, 1.0);
          float _fres = _fBase * _fBase * _fBase;
          vec3 _roadBounce = mix(uSkyHorizon, uCityGlow, 0.35 + 0.55 * uNightFactor);
          reflectedLight.indirectSpecular += _roadBounce * _dampMask * _fres * _bounceGain;
        }
      }
      `
    );
  };

  material.customProgramCacheKey = () => `aaa-macro-v2-${options.key}`;
}

interface GlassPalette {
  seed: number;
  paneBase: [number, number, number];
  spandrel: [number, number, number];
  mullion: [number, number, number];
  cols: number;
  rows: number;
  verticalAccentEvery: number;
  mechRows: number[];
  tintWarmth: number;
}

const GLASS_PALETTES: Record<GlassStyleId, GlassPalette> = {
  sapphire: {
    seed: 104729,
    paneBase: [34, 60, 92],
    spandrel: [24, 34, 48],
    mullion: [152, 164, 178],
    cols: 16,
    rows: 24,
    verticalAccentEvery: 4,
    mechRows: [11],
    tintWarmth: 0.36,
  },
  champagne: {
    seed: 224737,
    paneBase: [78, 67, 54],
    spandrel: [42, 36, 32],
    mullion: [172, 148, 114],
    cols: 14,
    rows: 22,
    verticalAccentEvery: 2,
    mechRows: [10],
    tintWarmth: 0.74,
  },
  obsidian: {
    seed: 350377,
    paneBase: [22, 30, 42],
    spandrel: [16, 20, 28],
    mullion: [86, 94, 108],
    cols: 18,
    rows: 26,
    verticalAccentEvery: 3,
    mechRows: [12, 13],
    tintWarmth: 0.45,
  },
  emerald: {
    seed: 479909,
    paneBase: [30, 68, 72],
    spandrel: [20, 38, 42],
    mullion: [154, 168, 168],
    cols: 16,
    rows: 20,
    verticalAccentEvery: 4,
    mechRows: [9],
    tintWarmth: 0.52,
  },
};

function generateCurtainWallTextures(
  palette: GlassPalette,
  maxAnisotropy: number,
  disposables: THREE.Texture[]
) {
  const size = 1024;
  const rand = createSeededRandom(palette.seed);

  const albedoCanvas = document.createElement('canvas');
  const roughCanvas = document.createElement('canvas');
  const metalCanvas = document.createElement('canvas');
  const heightCanvas = document.createElement('canvas');
  const emissiveCanvas = document.createElement('canvas');

  for (const c of [albedoCanvas, roughCanvas, metalCanvas, heightCanvas, emissiveCanvas]) {
    c.width = size;
    c.height = size;
  }

  const aCtx = albedoCanvas.getContext('2d')!;
  const rCtx = roughCanvas.getContext('2d')!;
  const mCtx = metalCanvas.getContext('2d')!;
  const hCtx = heightCanvas.getContext('2d')!;
  const eCtx = emissiveCanvas.getContext('2d')!;

  aCtx.fillStyle = `rgb(${palette.mullion[0]}, ${palette.mullion[1]}, ${palette.mullion[2]})`;
  aCtx.fillRect(0, 0, size, size);

  rCtx.fillStyle = 'rgb(118, 118, 118)';
  rCtx.fillRect(0, 0, size, size);

  mCtx.fillStyle = 'rgb(214, 214, 214)';
  mCtx.fillRect(0, 0, size, size);

  hCtx.fillStyle = 'rgb(236, 236, 236)';
  hCtx.fillRect(0, 0, size, size);

  eCtx.fillStyle = '#000000';
  eCtx.fillRect(0, 0, size, size);

  const cellW = size / palette.cols;
  const cellH = size / palette.rows;

  for (let row = 0; row < palette.rows; row++) {
    const y0 = Math.round(row * cellH);
    const y1 = Math.round((row + 1) * cellH);
    const h = y1 - y0;
    const isMechFloor = palette.mechRows.includes(row);

    const spandrelH = Math.max(4, Math.round(h * 0.23));
    const glassY = y0 + 2;
    const glassH = Math.max(4, h - spandrelH - 3);

    for (let col = 0; col < palette.cols; col++) {
      const x0 = Math.round(col * cellW);
      const x1 = Math.round((col + 1) * cellW);
      const w = x1 - x0;
      const isMajorMullion = col % palette.verticalAccentEvery === 0;
      const padL = isMajorMullion ? 5 : 2;
      const padR = 2;
      const paneX = x0 + padL;
      const paneW = Math.max(4, w - padL - padR);

      if (isMechFloor) {
        aCtx.fillStyle = `rgb(${palette.spandrel[0]}, ${palette.spandrel[1]}, ${palette.spandrel[2]})`;
        aCtx.fillRect(paneX, y0 + 2, paneW, h - 4);
        for (let sy = y0 + 4; sy < y1 - 3; sy += 4) {
          aCtx.fillStyle = 'rgba(0,0,0,0.48)';
          aCtx.fillRect(paneX, sy, paneW, 2);
          hCtx.fillStyle = 'rgb(64,64,64)';
          hCtx.fillRect(paneX, sy, paneW, 2);
        }
        rCtx.fillStyle = 'rgb(172, 172, 172)';
        rCtx.fillRect(paneX, y0 + 2, paneW, h - 4);
        mCtx.fillStyle = 'rgb(148, 148, 148)';
        mCtx.fillRect(paneX, y0 + 2, paneW, h - 4);
        continue;
      }

      const paneVar = (rand() - 0.5) * 16;
      const rCol = Math.min(255, Math.max(8, Math.round(palette.paneBase[0] + paneVar)));
      const gCol = Math.min(255, Math.max(10, Math.round(palette.paneBase[1] + paneVar)));
      const bCol = Math.min(255, Math.max(14, Math.round(palette.paneBase[2] + paneVar * 1.15)));

      const paneGrad = aCtx.createLinearGradient(0, glassY, 0, glassY + glassH);
      paneGrad.addColorStop(0, `rgb(${rCol + 16}, ${gCol + 18}, ${bCol + 22})`);
      paneGrad.addColorStop(0.55, `rgb(${rCol}, ${gCol}, ${bCol})`);
      paneGrad.addColorStop(1, `rgb(${Math.max(4, rCol - 12)}, ${Math.max(6, gCol - 12)}, ${Math.max(8, bCol - 10)})`);
      aCtx.fillStyle = paneGrad;
      aCtx.fillRect(paneX, glassY, paneW, glassH);

      // Detailed horizontal Venetian blind slats & interior ceiling soffit visible in daylight
      if (rand() < 0.36) {
        const blindH = Math.round(glassH * (0.2 + rand() * 0.36));
        aCtx.fillStyle = 'rgba(220, 228, 238, 0.16)';
        aCtx.fillRect(paneX, glassY, paneW, blindH);
        for (let by = glassY + 2; by < glassY + blindH; by += 3) {
          aCtx.fillStyle = 'rgba(0, 0, 0, 0.12)';
          aCtx.fillRect(paneX, by, paneW, 1);
        }
      }

      const rVal = Math.round(8 + rand() * 14);
      rCtx.fillStyle = `rgb(${rVal}, ${rVal}, ${rVal})`;
      rCtx.fillRect(paneX, glassY, paneW, glassH);

      const mVal = Math.round(220 + rand() * 22);
      mCtx.fillStyle = `rgb(${mVal}, ${mVal}, ${mVal})`;
      mCtx.fillRect(paneX, glassY, paneW, glassH);

      // Gasket shadow groove + subtle thermal bow in heightfield
      hCtx.fillStyle = 'rgb(58, 58, 58)';
      hCtx.fillRect(paneX, glassY, paneW, glassH);
      const bowGrad = hCtx.createRadialGradient(
        paneX + paneW * 0.5,
        glassY + glassH * 0.5,
        1,
        paneX + paneW * 0.5,
        glassY + glassH * 0.5,
        Math.max(paneW, glassH) * 0.65
      );
      const bowCenter = Math.round(112 + rand() * 24);
      bowGrad.addColorStop(0, `rgb(${bowCenter}, ${bowCenter}, ${bowCenter})`);
      bowGrad.addColorStop(1, 'rgb(86, 86, 86)');
      hCtx.fillStyle = bowGrad;
      hCtx.fillRect(paneX + 1, glassY + 1, Math.max(2, paneW - 2), Math.max(2, glassH - 2));

      // Satin insulated spandrel band with subtle vertical shadow joint
      const spY = glassY + glassH + 2;
      const spH = Math.max(2, y1 - spY - 1);
      aCtx.fillStyle = `rgb(${palette.spandrel[0]}, ${palette.spandrel[1]}, ${palette.spandrel[2]})`;
      aCtx.fillRect(paneX, spY, paneW, spH);
      rCtx.fillStyle = 'rgb(156, 156, 156)';
      rCtx.fillRect(paneX, spY, paneW, spH);
      mCtx.fillStyle = 'rgb(128, 128, 128)';
      mCtx.fillRect(paneX, spY, paneW, spH);
      hCtx.fillStyle = 'rgb(174, 174, 174)';
      hCtx.fillRect(paneX, spY, paneW, spH);

      // Neutral high-detail interior luminance template painted on every non-mechanical pane;
      // actual nighttime occupancy, dusk stagger, live switching, and color temperature are
      // randomized per building, floor, suite, and pane in the fragment shader.
      const baseLum = 0.8 + rand() * 0.2;
      const topL = Math.round(248 * baseLum);
      const midL = Math.round(208 * baseLum);
      const botL = Math.round(108 * baseLum);
      const emGrad = eCtx.createLinearGradient(0, glassY, 0, glassY + glassH);
      emGrad.addColorStop(0, `rgb(${topL}, ${topL}, ${topL})`);
      emGrad.addColorStop(0.45, `rgb(${midL}, ${midL}, ${midL})`);
      emGrad.addColorStop(1, `rgb(${botL}, ${botL}, ${botL})`);
      eCtx.fillStyle = emGrad;
      eCtx.fillRect(paneX + 1, glassY + 1, Math.max(2, paneW - 2), Math.max(2, glassH - 2));

      // Recessed ceiling luminaire / troffer strip
      eCtx.fillStyle = `rgba(255, 255, 255, ${0.52 * baseLum})`;
      eCtx.fillRect(paneX + 3, glassY + 2, Math.max(2, paneW - 6), Math.max(2, Math.round(glassH * 0.14)));

      // Varied interior silhouettes (desks, partitions, or partially lowered blinds)
      const detailRoll = rand();
      if (detailRoll < 0.44) {
        eCtx.fillStyle = 'rgba(0, 0, 0, 0.36)';
        eCtx.fillRect(
          paneX + 1,
          glassY + Math.round(glassH * 0.65),
          Math.max(2, paneW - 2),
          Math.max(2, Math.round(glassH * 0.34))
        );
      } else if (detailRoll < 0.68) {
        const colW = Math.max(2, Math.round(paneW * 0.22));
        const colX = paneX + Math.round(paneW * (0.28 + rand() * 0.44));
        eCtx.fillStyle = 'rgba(0, 0, 0, 0.34)';
        eCtx.fillRect(colX, glassY + 1, colW, Math.max(2, glassH - 2));
      } else if (detailRoll < 0.84) {
        const blindH = Math.max(2, Math.round(glassH * (0.25 + rand() * 0.28)));
        eCtx.fillStyle = 'rgba(0, 0, 0, 0.44)';
        eCtx.fillRect(paneX + 1, glassY + 1, Math.max(2, paneW - 2), blindH);
      }
    }
  }

  const configureTex = (canvas: HTMLCanvasElement, isColor: boolean): THREE.CanvasTexture => {
    const tex = new THREE.CanvasTexture(canvas);
    tex.wrapS = THREE.RepeatWrapping;
    tex.wrapT = THREE.RepeatWrapping;
    tex.anisotropy = maxAnisotropy;
    if (isColor) tex.colorSpace = THREE.SRGBColorSpace;
    disposables.push(tex);
    return tex;
  };

  return {
    map: configureTex(albedoCanvas, true),
    roughnessMap: configureTex(roughCanvas, false),
    metalnessMap: configureTex(metalCanvas, false),
    normalMap: heightCanvasToNormalTexture(heightCanvas, 2.35, maxAnisotropy, disposables),
    emissiveMap: configureTex(emissiveCanvas, true),
  };
}

function injectLiveSkyReflection(
  material: THREE.MeshPhysicalMaterial,
  sharedUniforms: SharedAtmosphereUniforms,
  options: {
    isWater?: boolean;
    paneCols?: number;
    paneRows?: number;
    strength?: number;
    randomizeWindows?: boolean;
    tintWarmth?: number;
  } = {}
): void {
  const isWater = Boolean(options.isWater);
  const paneCols = options.paneCols ?? 16.0;
  const paneRows = options.paneRows ?? 24.0;
  const strength = options.strength ?? 1.0;
  const randomizeWindows = !isWater && Boolean(options.randomizeWindows);
  const tintWarmth = options.tintWarmth ?? 0.5;

  material.onBeforeCompile = (shader) => {
    shader.uniforms.uTime = sharedUniforms.uTime;
    shader.uniforms.uHour = sharedUniforms.uHour;
    shader.uniforms.uSkyZenith = sharedUniforms.uSkyZenith;
    shader.uniforms.uSkyHorizon = sharedUniforms.uSkyHorizon;
    shader.uniforms.uSunDir = sharedUniforms.uSunDir;
    shader.uniforms.uSunColor = sharedUniforms.uSunColor;
    shader.uniforms.uSunIntensity = sharedUniforms.uSunIntensity;
    shader.uniforms.uCityGlow = sharedUniforms.uCityGlow;
    shader.uniforms.uCloudTint = sharedUniforms.uCloudTint;
    shader.uniforms.uNightFactor = sharedUniforms.uNightFactor;
    shader.uniforms.uWindowGlow = sharedUniforms.uWindowGlow;
    shader.uniforms.uReflectionBoost = sharedUniforms.uReflectionBoost;
    shader.uniforms.uRainIntensity = sharedUniforms.uRainIntensity;
    shader.uniforms.uWinFogDensity = sharedUniforms.uFogDensity;
    shader.uniforms.uWinFogColor = sharedUniforms.uFogColor;
    shader.uniforms.uWinRainWetness = sharedUniforms.uRainWetness;

    shader.vertexShader =
      /* glsl */ `
      varying vec3 vSkyWorldPos;
      varying vec3 vSkyWorldNormal;
      varying vec2 vSkyPaneUv;
      varying vec2 vBuildingId;
      ` + shader.vertexShader;

    shader.vertexShader = shader.vertexShader.replace(
      '#include <begin_vertex>',
      /* glsl */ `
      #include <begin_vertex>
      vec4 _skyWp = vec4( transformed, 1.0 );
      vec4 _skyOrigin = vec4( 0.0, 0.0, 0.0, 1.0 );
      #ifdef USE_INSTANCING
        _skyWp = instanceMatrix * _skyWp;
        _skyOrigin = instanceMatrix * _skyOrigin;
      #endif
      vSkyWorldPos = ( modelMatrix * _skyWp ).xyz;
      vBuildingId = floor( ( modelMatrix * _skyOrigin ).xz * 0.25 );
      vec3 _skyWn = objectNormal;
      #ifdef USE_INSTANCING
        _skyWn = mat3( instanceMatrix ) * _skyWn;
      #endif
      vSkyWorldNormal = normalize( mat3( modelMatrix ) * _skyWn );
      vSkyPaneUv = uv;
      `
    );

    const windowRandHelperGlsl = randomizeWindows
      ? /* glsl */ `
      float evaluateWindowOccupancy(vec2 paneUv, vec2 buildingId, vec3 worldN, out vec3 outTint) {
        vec2 paneGrid = vec2(${paneCols.toFixed(1)}, ${paneRows.toFixed(1)});
        vec2 paneCell = floor(paneUv * paneGrid);

        // Unique per-tower office vs. residential/hotel personality
        float bSeed = skyReflHash(buildingId + vec2(11.3, 47.9));
        float isResidential = step(0.54, bSeed);

        // Per-floor occupancy bias (some corporate floors active late, others dark)
        float floorSeed = skyReflHash(vec2(paneCell.y, bSeed * 97.1) + buildingId * 0.13);

        // Offices cluster into contiguous 3-4 pane suites; apartments into 1-2 pane rooms
        float suiteSpan = mix(3.2, 1.5, isResidential);
        vec2 suiteCell = vec2(floor(paneCell.x / suiteSpan), paneCell.y);
        float suiteSeed = skyReflHash(suiteCell + buildingId * 1.37 + vec2(5.1, 23.7));
        float paneSeed = skyReflHash(paneCell + buildingId * 2.71 + vec2(19.4, 7.3));

        // 24-hour realistic nighttime occupancy curve (16:30 -> 0.0, 18:30 -> 2.0, 21:30 -> 5.0, 00:00 -> 7.5, 03:00 -> 10.5, 05:30 -> 13.0)
        float wrappedNight = mod(uHour + 7.5, 24.0);
        float eveningPeak = smoothstep(0.4, 2.0, wrappedNight) * (1.0 - smoothstep(5.6, 10.0, wrappedNight));
        float lateNightBase = mix(0.22, 0.34, isResidential);
        float preDawnRisers = smoothstep(11.6, 13.0, wrappedNight) * (1.0 - smoothstep(13.6, 14.8, wrappedNight)) * 0.24;
        float targetOcc = clamp(lateNightBase + eveningPeak * mix(0.48, 0.42, isResidential) + preDawnRisers, 0.16, 0.86);

        float floorBias = (floorSeed - 0.5) * mix(0.40, 0.18, isResidential);
        float effectiveOcc = clamp(targetOcc + floorBias, 0.05, 0.92);

        // Live nighttime room/suite light switching (organic wall-switch events during night)
        vec2 switchCell = mix(suiteCell, paneCell, isResidential * 0.65);
        float phaseSeed = skyReflHash(switchCell + buildingId * 3.11 + vec2(31.7, 14.2));
        float period = 6.5 + phaseSeed * 17.5;
        float tPhase = (uTime + phaseSeed * 140.0) / period;
        float cycleIdx = floor(tPhase);
        float cycleFrac = fract(tPhase);

        // ~45% of rooms actively toggle over time while ~55% stay steady so activity looks natural
        float isDynamicRoom = step(0.55, skyReflHash(switchCell + vec2(83.2, 12.9) + buildingId * 0.41));
        float baseRoll = mix(suiteSeed * 0.72 + paneSeed * 0.28, paneSeed * 0.78 + suiteSeed * 0.22, isResidential);
        float dynRollPrev = skyReflHash(switchCell + vec2(cycleIdx * 1.73, cycleIdx * 3.19) + buildingId);
        float dynRollNext = skyReflHash(switchCell + vec2((cycleIdx + 1.0) * 1.73, (cycleIdx + 1.0) * 3.19) + buildingId);

        float rollPrev = mix(baseRoll, dynRollPrev * 0.78 + baseRoll * 0.22, isDynamicRoom);
        float rollNext = mix(baseRoll, dynRollNext * 0.78 + baseRoll * 0.22, isDynamicRoom);

        float onPrev = step(rollPrev, effectiveOcc);
        float onNext = step(rollNext, effectiveOcc);
        float liveSwitch = mix(onPrev, onNext, smoothstep(0.92, 0.985, cycleFrac));

        // Progressive dusk turn-on / dawn turn-off stagger across individual suites & rooms
        float duskThreshold = 0.06 + baseRoll * 0.78;
        float duskActivation = smoothstep(duskThreshold - 0.05, duskThreshold + 0.06, uWindowGlow);

        // Brightness variation + subtle TV/screen shimmer in occasional lit apartments
        float brightnessVar = 0.56 + 0.62 * skyReflHash(paneCell + vec2(41.3, 62.8) + buildingId);
        float tvRoom = isResidential * step(0.84, paneSeed) * liveSwitch;
        float tvShimmer = 1.0 + tvRoom * 0.16 * sin(uTime * 3.6 + paneSeed * 40.0) * sin(uTime * 1.9 + phaseSeed * 19.0);

        // Color temperature palette per room (warm tungsten apartments vs crisp executive offices)
        float tempRoll = skyReflHash(switchCell + vec2(71.9, 29.3) + buildingId * 0.7);
        vec3 warmApt = vec3(1.0, 0.72, 0.36);
        vec3 softGold = vec3(1.0, 0.85, 0.58);
        vec3 crispOffice = vec3(0.94, 0.96, 1.0);
        vec3 coolWorkstation = vec3(0.68, 0.85, 1.0);
        float warmBias = ${tintWarmth.toFixed(2)} * 0.16;
        if (isResidential > 0.5) {
          outTint = tempRoll < (0.54 + warmBias) ? warmApt : (tempRoll < 0.88 ? softGold : coolWorkstation);
        } else {
          outTint = tempRoll < (0.34 + warmBias) ? softGold : (tempRoll < 0.82 ? crispOffice : coolWorkstation);
        }

        float verticalWallMask = step(abs(worldN.y), 0.72);
        return liveSwitch * duskActivation * verticalWallMask * smoothstep(0.01, 0.07, uWindowGlow) * brightnessVar * tvShimmer;
      }
      `
      : '';

    shader.fragmentShader =
      /* glsl */ `
      uniform float uTime;
      uniform float uHour;
      uniform vec3 uSkyZenith;
      uniform vec3 uSkyHorizon;
      uniform vec3 uSunDir;
      uniform vec3 uSunColor;
      uniform float uSunIntensity;
      uniform vec3 uCityGlow;
      uniform vec3 uCloudTint;
      uniform float uNightFactor;
      uniform float uWindowGlow;
      uniform float uReflectionBoost;
      uniform float uRainIntensity;
      uniform float uWinFogDensity;
      uniform vec3 uWinFogColor;
      uniform float uWinRainWetness;
      varying vec3 vSkyWorldPos;
      varying vec3 vSkyWorldNormal;
      varying vec2 vSkyPaneUv;
      varying vec2 vBuildingId;

      float skyReflHash(vec2 p) {
        return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453123);
      }

      float skyReflNoise(vec2 p) {
        vec2 i = floor(p);
        vec2 f = fract(p);
        vec2 u = f * f * (3.0 - 2.0 * f);
        return mix(
          mix(skyReflHash(i), skyReflHash(i + vec2(1.0, 0.0)), u.x),
          mix(skyReflHash(i + vec2(0.0, 1.0)), skyReflHash(i + vec2(1.0, 1.0)), u.x),
          u.y
        );
      }
      float skyReflSafePow(float x, float y) {
        return x > 0.00001 ? pow(x, y) : 0.0;
      }

      // Evaluates moisture-laden urban air partial window obscuration when distance-based fog density is high
      float evalWindowMoistureObscuration(vec3 worldPos, vec3 worldN) {
        float fogHigh = smoothstep(0.0017, 0.0036, uWinFogDensity);
        if (fogHigh <= 0.001) return 0.0;
        float camDist = length(worldPos - cameraPosition);
        float distColumn = 1.0 - exp(-camDist * uWinFogDensity * 1.75);
        // Drifting humid condensation & vapor wisps across glass panes
        float wallU = abs(worldN.x) > 0.5 ? worldPos.z : worldPos.x;
        vec2 mistCoord = vec2(wallU * 0.055, worldPos.y * 0.068);
        float mistA = skyReflNoise(mistCoord + vec2(uTime * 0.045, -uTime * 0.018));
        float mistB = skyReflNoise(mistCoord * 2.35 - vec2(uTime * 0.032, uTime * 0.024));
        float vaporVeil = smoothstep(0.24, 0.84, mistA * 0.62 + mistB * 0.38);
        // Slightly denser condensation nearer lower-to-mid urban canopy levels
        float humidAlt = 0.68 + 0.32 * exp(-max(0.0, worldPos.y) * 0.014);
        float rawObscure = fogHigh * (0.28 + 0.64 * distColumn) * (0.48 + 0.62 * vaporVeil) * humidAlt;
        return clamp(rawObscure + uWinRainWetness * fogHigh * 0.14 * vaporVeil, 0.0, 0.86);
      }
      ${windowRandHelperGlsl}
      ` + shader.fragmentShader;

    if (randomizeWindows) {
      shader.fragmentShader = shader.fragmentShader.replace(
        '#include <emissivemap_fragment>',
        /* glsl */ `
        #include <emissivemap_fragment>
        {
          vec3 _winN = normalize(vSkyWorldNormal);
          vec3 _winTint = vec3(1.0);
          float _winLit = evaluateWindowOccupancy(vSkyPaneUv, vBuildingId, _winN, _winTint);
          float _moistObs = evalWindowMoistureObscuration(vSkyWorldPos, _winN);
          // Moisture-laden air partially obscures and scatters illuminated interior windows
          vec3 _hazyTint = mix(_winTint, mix(_winTint, uWinFogColor * 1.15, 0.42), _moistObs);
          float _obscureAtten = mix(1.0, 0.24, _moistObs);
          totalEmissiveRadiance *= _hazyTint * _winLit * _obscureAtten;
        }
        `
      );
    } else if (!isWater) {
      shader.fragmentShader = shader.fragmentShader.replace(
        '#include <emissivemap_fragment>',
        /* glsl */ `
        #include <emissivemap_fragment>
        {
          float _moistObs = evalWindowMoistureObscuration(vSkyWorldPos, normalize(vSkyWorldNormal));
          totalEmissiveRadiance *= mix(1.0, 0.36, _moistObs);
        }
        `
      );
    }

    const waterPerturbGlsl = isWater
      ? /* glsl */ `
        float rainChop = 1.0 + uRainIntensity * 1.9;
        float wSpeed = 1.0 + uRainIntensity * 0.65;
        float w1 = sin(vSkyWorldPos.x * 0.72 + uTime * 1.45 * wSpeed + vSkyWorldPos.z * 0.35);
        float w2 = cos(vSkyWorldPos.z * 0.85 - uTime * 1.15 * wSpeed + vSkyWorldPos.x * 0.42);
        float w3 = sin((vSkyWorldPos.x - vSkyWorldPos.z) * (1.35 + uRainIntensity * 1.2) + uTime * 1.9 * wSpeed);
        float w4 = cos((vSkyWorldPos.x * 2.6 + vSkyWorldPos.z * 2.1) - uTime * 3.8) * uRainIntensity * 0.85;
        skyN = normalize(skyN + vec3((w1 + w3 * 0.45 + w4) * 0.026 * rainChop, 0.0, (w2 - w3 * 0.45 - w4) * 0.026 * rainChop));
      `
      : /* glsl */ `
        vec2 paneGrid = vec2(${paneCols.toFixed(1)}, ${paneRows.toFixed(1)});
        vec2 paneCell = floor(vSkyPaneUv * paneGrid);
        vec2 paneFrac = fract(vSkyPaneUv * paneGrid) - 0.5;
        float jitterX = (skyReflHash(paneCell + vBuildingId) - 0.5) * 0.04 + paneFrac.x * 0.034;
        float jitterY = (skyReflHash(paneCell + vBuildingId + vec2(17.3, 9.1)) - 0.5) * 0.04 + paneFrac.y * 0.034;
        skyN = normalize(skyN + vec3(jitterX, jitterY, -jitterX * 0.55));
      `;

    const extraRealismGlsl = isWater
      ? /* glsl */ `
        float monasDist = length(vSkyWorldPos.xz);
        float monasReflAxis = exp(-abs(vSkyWorldPos.x) * 0.14) * smoothstep(58.0, 14.0, monasDist);
        float rippleMod = 0.65 + 0.35 * sin(vSkyWorldPos.z * 2.2 - uTime * 2.8);
        vec3 monasBounce = mix(vec3(0.96, 0.94, 0.88), vec3(1.0, 0.78, 0.38), uNightFactor) * monasReflAxis * rippleMod * (0.20 + 0.45 * uNightFactor);
        liveReflect += monasBounce * (0.5 + 0.5 * fresnel);
      `
      : randomizeWindows
      ? /* glsl */ `
        vec2 roomGrid = vec2(${paneCols.toFixed(1)}, ${paneRows.toFixed(1)});
        vec2 roomUv = fract(vSkyPaneUv * roomGrid);

        vec3 rawSideAxis = cross(vec3(0.0, 1.0, 0.0), skyN);
        vec3 sideAxis = length(rawSideAxis) > 0.001 ? normalize(rawSideAxis) : vec3(1.0, 0.0, 0.0);
        vec2 parallaxShift = vec2(dot(skyV, sideAxis), skyV.y) * 0.28;
        vec2 backWallUv = clamp(roomUv - parallaxShift, 0.02, 0.98);

        float ceilBand = smoothstep(0.66, 0.92, backWallUv.y);
        float floorShadow = smoothstep(0.02, 0.28, backWallUv.y);
        float colShade = smoothstep(0.08, 0.18, abs(backWallUv.x - 0.5));
        float interiorDepth = (0.35 + 0.65 * ceilBand) * floorShadow * (0.7 + 0.3 * colShade);

        vec3 roomTint = vec3(1.0);
        float roomLit = evaluateWindowOccupancy(vSkyPaneUv, vBuildingId, normalize(vSkyWorldNormal), roomTint);
        float transWeight = (1.0 - fresnel * 0.76) * mirrorWeight;
        float _roomMoistObs = evalWindowMoistureObscuration(vSkyWorldPos, skyN);
        reflectedLight.indirectDiffuse += roomTint * interiorDepth * roomLit * transWeight * 0.52 * (1.0 - _roomMoistObs * 0.74);
        reflectedLight.indirectDiffuse += uWinFogColor * _roomMoistObs * 0.14;

        float downMask = smoothstep(0.14, -0.35, reflDir.y);
        float facadeBands = 0.65 + 0.35 * sin(vSkyWorldPos.y * 0.24 + vSkyWorldPos.x * 0.12);
        liveReflect += uCityGlow * downMask * facadeBands * (0.20 + 0.54 * uNightFactor);
        liveReflect *= (1.0 - _roomMoistObs * 0.44);
      `
      : /* glsl */ `
        float downMask = smoothstep(0.14, -0.35, reflDir.y);
        float facadeBands = 0.65 + 0.35 * sin(vSkyWorldPos.y * 0.24 + vSkyWorldPos.x * 0.12);
        liveReflect += uCityGlow * downMask * facadeBands * (0.20 + 0.54 * uNightFactor);
        float _glassMoistObs = evalWindowMoistureObscuration(vSkyWorldPos, skyN);
        liveReflect *= (1.0 - _glassMoistObs * 0.36);
        reflectedLight.indirectDiffuse += uWinFogColor * _glassMoistObs * 0.11;
      `;

    shader.fragmentShader = shader.fragmentShader.replace(
      '#include <lights_fragment_end>',
      /* glsl */ `
      #include <lights_fragment_end>
      {
        vec3 skyN = length(vSkyWorldNormal) > 0.0001 ? normalize(vSkyWorldNormal) : vec3(0.0, 1.0, 0.0);
        ${waterPerturbGlsl}
        vec3 skyV = normalize(cameraPosition - vSkyWorldPos);
        vec3 reflDir = reflect(-skyV, skyN);
        float NdotV = clamp(dot(skyN, skyV), 0.0, 1.0);

        float smoothness = clamp(1.0 - roughnessFactor, 0.0, 1.0);
        float mirrorWeight = skyReflSafePow(smoothness, 2.05);
        float fresnel = 0.16 + 0.84 * skyReflSafePow(1.0 - NdotV, 3.05);

        float ry = clamp(reflDir.y, 0.0, 1.0);
        vec3 skySample = mix(uSkyHorizon, uSkyZenith, skyReflSafePow(ry, 0.58));
        if (reflDir.y > 0.02) {
          float rb = 26.0 * reflDir.y;
          float rShell = sqrt(rb * rb + 53.0) - rb;
          vec2 cUv = reflDir.xz * rShell * 0.78 + vec2(uTime * 0.012, uTime * 0.0045);
          float cVal = skyReflNoise(cUv) * 0.62 + skyReflNoise(cUv * 2.15 + vec2(4.1, 2.7)) * 0.38;
          float cMask = smoothstep(0.50, 0.78, cVal) * smoothstep(0.02, 0.16, reflDir.y) * exp(-max(0.0, rShell - 1.4) * 0.25);
          skySample = mix(skySample, uCloudTint, cMask * (0.58 - 0.26 * uNightFactor));
        } else {
          skySample = mix(uSkyHorizon * 0.62, uCityGlow * (0.22 + 0.38 * uNightFactor), smoothstep(0.02, -0.42, reflDir.y));
        }

        vec3 sunDirN = normalize(uSunDir);
        float sunRefl = clamp(dot(reflDir, sunDirN), 0.0, 1.0);
        float sunAbove = smoothstep(-0.1, 0.05, sunDirN.y);
        float specTight = skyReflSafePow(sunRefl, ${isWater ? '160.0' : '95.0'}) * 2.35 + skyReflSafePow(sunRefl, 14.0) * 0.42;
        vec3 sunGlint = uSunColor * specTight * sunAbove * (0.42 + 0.34 * uSunIntensity);

        vec3 moonDirN = normalize(-sunDirN);
        float moonRefl = clamp(dot(reflDir, moonDirN), 0.0, 1.0);
        float moonAbove = smoothstep(-0.05, 0.12, moonDirN.y);
        vec3 moonGlint = vec3(0.78, 0.90, 1.0) * (skyReflSafePow(moonRefl, 85.0) * 1.45 + skyReflSafePow(moonRefl, 16.0) * 0.22) * moonAbove * uNightFactor;

        vec3 liveReflect = skySample * (0.82 + 0.35 * (1.0 - uNightFactor)) + sunGlint + moonGlint;
        ${extraRealismGlsl}

        reflectedLight.indirectSpecular += liveReflect * fresnel * mirrorWeight * uReflectionBoost * ${strength.toFixed(2)};
      }
      `
    );
  };

  material.customProgramCacheKey = () =>
    `skyline-live-refl-v5-moistfog-${isWater ? 'water' : randomizeWindows ? 'randwin' : 'glass'}-${paneCols}-${paneRows}-${strength}-${tintWarmth}`;
}

/**
 * Procedural randomized nighttime micro-windows for instanced distant Jakarta skyline blocks.
 */
function injectDistantBuildingWindows(
  material: THREE.MeshStandardMaterial,
  sharedUniforms: SharedAtmosphereUniforms
): void {
  material.onBeforeCompile = (shader) => {
    shader.uniforms.uTime = sharedUniforms.uTime;
    shader.uniforms.uHour = sharedUniforms.uHour;
    shader.uniforms.uWindowGlow = sharedUniforms.uWindowGlow;
    shader.uniforms.uDistWinFogDensity = sharedUniforms.uFogDensity;
    shader.uniforms.uDistWinFogColor = sharedUniforms.uFogColor;

    shader.vertexShader =
      /* glsl */ `
      varying vec3 vDistWorldPos;
      varying vec3 vDistWorldNormal;
      varying vec2 vDistBuildingId;
      ` + shader.vertexShader;

    shader.vertexShader = shader.vertexShader.replace(
      '#include <begin_vertex>',
      /* glsl */ `
      #include <begin_vertex>
      vec4 _dWp = vec4( transformed, 1.0 );
      vec4 _dOrg = vec4( 0.0, 0.0, 0.0, 1.0 );
      #ifdef USE_INSTANCING
        _dWp = instanceMatrix * _dWp;
        _dOrg = instanceMatrix * _dOrg;
      #endif
      vDistWorldPos = ( modelMatrix * _dWp ).xyz;
      vDistBuildingId = floor( ( modelMatrix * _dOrg ).xz * 0.2 );
      vec3 _dWn = objectNormal;
      #ifdef USE_INSTANCING
        _dWn = mat3( instanceMatrix ) * _dWn;
      #endif
      vDistWorldNormal = normalize( mat3( modelMatrix ) * _dWn );
      `
    );

    shader.fragmentShader =
      /* glsl */ `
      uniform float uTime;
      uniform float uHour;
      uniform float uWindowGlow;
      uniform float uDistWinFogDensity;
      uniform vec3 uDistWinFogColor;
      varying vec3 vDistWorldPos;
      varying vec3 vDistWorldNormal;
      varying vec2 vDistBuildingId;

      float distWinHash(vec2 p) {
        return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453123);
      }

      float distWinNoise(vec2 p) {
        vec2 i = floor(p);
        vec2 f = fract(p);
        vec2 u = f * f * (3.0 - 2.0 * f);
        return mix(
          mix(distWinHash(i), distWinHash(i + vec2(1.0, 0.0)), u.x),
          mix(distWinHash(i + vec2(0.0, 1.0)), distWinHash(i + vec2(1.0, 1.0)), u.x),
          u.y
        );
      }
      ` + shader.fragmentShader;

    shader.fragmentShader = shader.fragmentShader.replace(
      '#include <emissivemap_fragment>',
      /* glsl */ `
      #include <emissivemap_fragment>
      {
        vec3 dN = normalize(vDistWorldNormal);
        float wallMask = step(abs(dN.y), 0.5);
        float hCoord = abs(dN.x) > 0.5 ? vDistWorldPos.z : vDistWorldPos.x;
        vec2 winUv = vec2(hCoord * 0.52, vDistWorldPos.y * 0.34);
        vec2 winCell = floor(winUv);
        vec2 winFrac = fract(winUv);

        // Crisp rectangular window cutout inside facade grid
        float paneShape = step(0.18, winFrac.x) * step(winFrac.x, 0.82) * step(0.24, winFrac.y) * step(winFrac.y, 0.78);
        float aboveGround = step(2.2, vDistWorldPos.y);

        float cellSeed = distWinHash(winCell + vDistBuildingId * 1.9);
        float period = 9.0 + cellSeed * 20.0;
        float tPhase = (uTime + cellSeed * 90.0) / period;
        float cIdx = floor(tPhase);
        float cFrac = fract(tPhase);
        float isDyn = step(0.62, distWinHash(winCell + vec2(43.1, 17.7)));

        float wrappedNight = mod(uHour + 7.5, 24.0);
        float occ = 0.24 + 0.36 * smoothstep(0.4, 2.0, wrappedNight) * (1.0 - smoothstep(5.6, 10.0, wrappedNight));
        float rPrev = mix(cellSeed, distWinHash(winCell + vec2(cIdx * 1.9, cIdx * 2.7) + vDistBuildingId), isDyn);
        float rNext = mix(cellSeed, distWinHash(winCell + vec2((cIdx + 1.0) * 1.9, (cIdx + 1.0) * 2.7) + vDistBuildingId), isDyn);
        float sw = mix(step(rPrev, occ), step(rNext, occ), smoothstep(0.92, 0.99, cFrac));
        float duskAct = smoothstep(cellSeed * 0.75, cellSeed * 0.75 + 0.12, uWindowGlow);

        // Partial moisture-fog window obscuration when distance-based fog density is high
        float dFogHigh = smoothstep(0.0017, 0.0036, uDistWinFogDensity);
        float dCamDist = length(vDistWorldPos - cameraPosition);
        float dOpt = 1.0 - exp(-dCamDist * uDistWinFogDensity * 1.8);
        float dMist = distWinNoise(vec2(hCoord * 0.05, vDistWorldPos.y * 0.06) + vec2(uTime * 0.04, -uTime * 0.015));
        float dObscure = clamp(dFogHigh * (0.34 + 0.62 * dOpt) * (0.55 + 0.55 * dMist), 0.0, 0.88);

        vec3 tint = mix(vec3(1.0, 0.78, 0.45), vec3(0.84, 0.92, 1.0), step(0.74, distWinHash(winCell + vec2(9.2, 51.4))));
        tint = mix(tint, uDistWinFogColor, dObscure * 0.35);
        totalEmissiveRadiance *= tint * paneShape * wallMask * aboveGround * sw * duskAct * mix(1.0, 0.18, dObscure);
      }
      `
    );
  };
  material.customProgramCacheKey = () => 'distant-building-rand-windows-v2-moistfog';
}

/**
 * AAA 1024x1024 Veined Italian Carrara Marble with beveled stone courses & mineral grain for Monas.
 */
function generateCarraraMarbleTextures(
  maxAnisotropy: number,
  disposables: THREE.Texture[]
) {
  const size = 1024;
  const rand = createSeededRandom(19450817);
  const aCanvas = document.createElement('canvas');
  const rCanvas = document.createElement('canvas');
  const hCanvas = document.createElement('canvas');
  aCanvas.width = rCanvas.width = hCanvas.width = size;
  aCanvas.height = rCanvas.height = hCanvas.height = size;

  const aCtx = aCanvas.getContext('2d')!;
  const rCtx = rCanvas.getContext('2d')!;
  const hCtx = hCanvas.getContext('2d')!;

  aCtx.fillStyle = '#dfd9cd';
  aCtx.fillRect(0, 0, size, size);
  rCtx.fillStyle = 'rgb(208, 208, 208)';
  rCtx.fillRect(0, 0, size, size);
  hCtx.fillStyle = 'rgb(205, 205, 205)';
  hCtx.fillRect(0, 0, size, size);

  const rows = 10;
  const cols = 5;
  const rh = size / rows;
  const cw = size / cols;
  for (let r = 0; r < rows; r++) {
    const off = (r % 2) * (cw * 0.5);
    for (let c = -1; c <= cols; c++) {
      const x = c * cw + off;
      const y = r * rh;
      const shade = Math.round((rand() - 0.5) * 14);
      aCtx.fillStyle = `rgb(${223 + shade}, ${217 + shade}, ${206 + shade})`;
      aCtx.fillRect(x + 2, y + 2, cw - 4, rh - 4);

      const rShade = Math.round(188 + rand() * 38);
      rCtx.fillStyle = `rgb(${rShade}, ${rShade}, ${rShade})`;
      rCtx.fillRect(x + 2, y + 2, cw - 4, rh - 4);

      // Recessed chamfered stone joints in heightfield
      hCtx.strokeStyle = 'rgb(88, 88, 88)';
      hCtx.lineWidth = 3;
      hCtx.strokeRect(x + 1, y + 1, cw - 2, rh - 2);
    }
  }

  // Multi-layered Carrara grey-gold mineral veins
  for (let v = 0; v < 52; v++) {
    aCtx.beginPath();
    let vx = rand() * size;
    let vy = rand() * size;
    aCtx.moveTo(vx, vy);
    const steps = 12 + Math.floor(rand() * 14);
    for (let s = 0; s < steps; s++) {
      vx += (rand() - 0.25) * 52;
      vy += (rand() - 0.35) * 38;
      aCtx.lineTo(vx, vy);
    }
    aCtx.strokeStyle = rand() > 0.32 ? 'rgba(148, 145, 138, 0.17)' : 'rgba(188, 170, 140, 0.13)';
    aCtx.lineWidth = 0.8 + rand() * 3.0;
    aCtx.stroke();
  }

  // Fine mineral pitting & crystalline flecks
  for (let i = 0; i < 12000; i++) {
    const x = Math.floor(rand() * size);
    const y = Math.floor(rand() * size);
    aCtx.fillStyle = rand() > 0.5 ? 'rgba(255,255,255,0.07)' : 'rgba(85,80,72,0.06)';
    aCtx.fillRect(x, y, 2, 2);
  }

  const map = new THREE.CanvasTexture(aCanvas);
  map.wrapS = map.wrapT = THREE.RepeatWrapping;
  map.colorSpace = THREE.SRGBColorSpace;
  map.anisotropy = maxAnisotropy;

  const roughnessMap = new THREE.CanvasTexture(rCanvas);
  roughnessMap.wrapS = roughnessMap.wrapT = THREE.RepeatWrapping;
  roughnessMap.anisotropy = maxAnisotropy;

  const normalMap = heightCanvasToNormalTexture(hCanvas, 1.75, maxAnisotropy, disposables);
  disposables.push(map, roughnessMap);
  return { map, roughnessMap, normalMap };
}

function generateHammeredGoldNormal(
  maxAnisotropy: number,
  disposables: THREE.Texture[]
): THREE.DataTexture {
  const size = 256;
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = size;
  const ctx = canvas.getContext('2d')!;
  const rand = createSeededRandom(24000);

  ctx.fillStyle = 'rgb(128,128,128)';
  ctx.fillRect(0, 0, size, size);

  for (let i = 0; i < 520; i++) {
    const cx = rand() * size;
    const cy = rand() * size;
    const r = 5 + rand() * 13;
    const g = ctx.createRadialGradient(cx, cy, 1, cx, cy, r);
    const peak = Math.round(165 + rand() * 68);
    g.addColorStop(0, `rgb(${peak},${peak},${peak})`);
    g.addColorStop(1, 'rgba(105,105,105,0)');
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.arc(cx, cy, r, 0, Math.PI * 2);
    ctx.fill();
  }

  return heightCanvasToNormalTexture(canvas, 1.25, maxAnisotropy, disposables);
}

/**
 * High-contrast architectural pedestrian promenade texture set (1024x1024):
 * crisp alternating dark charcoal basalt and bright honed travertine slabs,
 * corner inlay accents, and deep mortar joints for razor-sharp visual read.
 */
function generatePedestrianPathwayTextures(
  maxAnisotropy: number,
  disposables: THREE.Texture[]
) {
  const size = 1024;
  const rand = createSeededRandom(20261218);

  const aCanvas = document.createElement('canvas');
  const rCanvas = document.createElement('canvas');
  const hCanvas = document.createElement('canvas');
  aCanvas.width = rCanvas.width = hCanvas.width = size;
  aCanvas.height = rCanvas.height = hCanvas.height = size;

  const aCtx = aCanvas.getContext('2d')!;
  const rCtx = rCanvas.getContext('2d')!;
  const hCtx = hCanvas.getContext('2d')!;

  // Dark recessed expansion grout background
  aCtx.fillStyle = '#1b1f27';
  aCtx.fillRect(0, 0, size, size);
  rCtx.fillStyle = 'rgb(236, 236, 236)';
  rCtx.fillRect(0, 0, size, size);
  hCtx.fillStyle = 'rgb(42, 42, 42)';
  hCtx.fillRect(0, 0, size, size);

  const grid = 8;
  const cell = size / grid;

  for (let row = 0; row < grid; row++) {
    for (let col = 0; col < grid; col++) {
      const x = col * cell;
      const y = row * cell;
      const pad = 5;

      // High-contrast urban architectural pattern: dark basalt border band + bold checkerboard core
      const isBorderBand = row === 0 || row === grid - 1 || col === 0 || col === grid - 1;
      const isDarkSlab = isBorderBand ? (row + col) % 2 === 0 : (row + col) % 2 === 1;

      const jitter = Math.round((rand() - 0.5) * 14);
      if (isDarkSlab) {
        // Deep volcanic basalt charcoal
        const r = Math.max(22, Math.min(72, 42 + jitter));
        const g = Math.max(26, Math.min(78, 48 + jitter));
        const b = Math.max(32, Math.min(88, 57 + jitter));
        aCtx.fillStyle = `rgb(${r}, ${g}, ${b})`;
        aCtx.fillRect(x + pad, y + pad, cell - pad * 2, cell - pad * 2);

        // Satin-honed basalt roughness (0.50..0.60 dry)
        const rv = Math.round(128 + rand() * 26);
        rCtx.fillStyle = `rgb(${rv}, ${rv}, ${rv})`;
        rCtx.fillRect(x + pad, y + pad, cell - pad * 2, cell - pad * 2);

        hCtx.fillStyle = 'rgb(212, 212, 212)';
        hCtx.fillRect(x + pad, y + pad, cell - pad * 2, cell - pad * 2);
      } else {
        // Bright honed warm-ivory granite / travertine slab
        const r = Math.max(195, Math.min(244, 226 + jitter));
        const g = Math.max(190, Math.min(238, 221 + jitter));
        const b = Math.max(180, Math.min(228, 209 + jitter));
        aCtx.fillStyle = `rgb(${r}, ${g}, ${b})`;
        aCtx.fillRect(x + pad, y + pad, cell - pad * 2, cell - pad * 2);

        // Inner hairline accent frame on light slabs for extra architectural crispness
        aCtx.strokeStyle = 'rgba(46, 54, 66, 0.24)';
        aCtx.lineWidth = 2;
        aCtx.strokeRect(x + pad + 10, y + pad + 10, cell - (pad + 10) * 2, cell - (pad + 10) * 2);

        // Honed travertine roughness (0.64..0.76 dry)
        const rv = Math.round(166 + rand() * 28);
        rCtx.fillStyle = `rgb(${rv}, ${rv}, ${rv})`;
        rCtx.fillRect(x + pad, y + pad, cell - pad * 2, cell - pad * 2);

        hCtx.fillStyle = 'rgb(226, 226, 226)';
        hCtx.fillRect(x + pad, y + pad, cell - pad * 2, cell - pad * 2);
      }

      // Subtle beveled slab highlight along upper-left edges
      hCtx.strokeStyle = 'rgb(138, 138, 138)';
      hCtx.lineWidth = 3;
      hCtx.strokeRect(x + pad, y + pad, cell - pad * 2, cell - pad * 2);
    }
  }

  // Fine mineral grain across stone pavers
  for (let i = 0; i < 16000; i++) {
    const px = Math.floor(rand() * size);
    const py = Math.floor(rand() * size);
    aCtx.fillStyle = rand() > 0.5 ? 'rgba(255,255,255,0.06)' : 'rgba(12,16,22,0.08)';
    aCtx.fillRect(px, py, 2, 2);
  }

  const map = new THREE.CanvasTexture(aCanvas);
  map.wrapS = map.wrapT = THREE.RepeatWrapping;
  map.colorSpace = THREE.SRGBColorSpace;
  map.anisotropy = maxAnisotropy;

  const roughnessMap = new THREE.CanvasTexture(rCanvas);
  roughnessMap.wrapS = roughnessMap.wrapT = THREE.RepeatWrapping;
  roughnessMap.anisotropy = maxAnisotropy;

  const normalMap = heightCanvasToNormalTexture(hCanvas, 1.75, maxAnisotropy, disposables);
  disposables.push(map, roughnessMap);
  return { map, roughnessMap, normalMap };
}

/**
 * Weather-reactive wet & mirror-reflective rain puddle shader for high-contrast pedestrian pathways.
 * During rain, porous stone darkens for heightened contrast, puddles drop to mirror roughness
 * with live animated raindrop ripples, and Fresnel reflections mirror the sky dome & night city glow.
 */
function injectPedestrianPathwayWeather(
  material: THREE.MeshPhysicalMaterial,
  sharedUniforms: SharedAtmosphereUniforms
): void {
  material.onBeforeCompile = (shader) => {
    shader.uniforms.uTime = sharedUniforms.uTime;
    shader.uniforms.uSkyHorizon = sharedUniforms.uSkyHorizon;
    shader.uniforms.uSkyZenith = sharedUniforms.uSkyZenith;
    shader.uniforms.uSunDir = sharedUniforms.uSunDir;
    shader.uniforms.uSunColor = sharedUniforms.uSunColor;
    shader.uniforms.uCityGlow = sharedUniforms.uCityGlow;
    shader.uniforms.uNightFactor = sharedUniforms.uNightFactor;
    shader.uniforms.uRainWetness = sharedUniforms.uRainWetness;
    shader.uniforms.uRainIntensity = sharedUniforms.uRainIntensity;
    shader.uniforms.uSnowCover = sharedUniforms.uSnowCover;

    shader.vertexShader =
      /* glsl */ `
      varying vec3 vPathWorldPos;
      ` + shader.vertexShader;

    shader.vertexShader = shader.vertexShader.replace(
      '#include <begin_vertex>',
      /* glsl */ `
      #include <begin_vertex>
      vPathWorldPos = ( modelMatrix * vec4( transformed, 1.0 ) ).xyz;
      `
    );

    shader.fragmentShader =
      /* glsl */ `
      uniform float uTime;
      uniform vec3 uSkyHorizon;
      uniform vec3 uSkyZenith;
      uniform vec3 uSunDir;
      uniform vec3 uSunColor;
      uniform vec3 uCityGlow;
      uniform float uNightFactor;
      uniform float uRainWetness;
      uniform float uRainIntensity;
      uniform float uSnowCover;
      varying vec3 vPathWorldPos;

      float pathHash(vec2 p) {
        return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453123);
      }

      float pathNoise(vec2 p) {
        vec2 i = floor(p);
        vec2 f = fract(p);
        vec2 u = f * f * (3.0 - 2.0 * f);
        return mix(
          mix(pathHash(i), pathHash(i + vec2(1.0, 0.0)), u.x),
          mix(pathHash(i + vec2(0.0, 1.0)), pathHash(i + vec2(1.0, 1.0)), u.x),
          u.y
        );
      }

      float pathFbm(vec2 p) {
        float v = 0.0;
        v += 0.55 * pathNoise(p);
        v += 0.30 * pathNoise(p * 2.13 + vec2(13.7, 5.2));
        v += 0.15 * pathNoise(p * 4.47 + vec2(4.1, 19.6));
        return v;
      }

      float pathSafePow(float x, float y) {
        return x > 0.00001 ? pow(x, y) : 0.0;
      }
      ` + shader.fragmentShader;

    shader.fragmentShader = shader.fragmentShader.replace(
      '#include <color_fragment>',
      /* glsl */ `
      #include <color_fragment>
      {
        float _macro = pathFbm(vPathWorldPos.xz * 0.042);
        diffuseColor.rgb *= (0.93 + _macro * 0.14);

        // Rich wet-stone darkening & contrast boost during rain
        float _puddleField = pathFbm(vPathWorldPos.xz * 0.095 + vec2(17.3, 8.9));
        float _puddleMask = smoothstep(0.62 - uRainWetness * 0.34, 0.84 - uRainWetness * 0.24, _puddleField) * uRainWetness;
        diffuseColor.rgb *= (1.0 - uRainWetness * 0.32 - _puddleMask * 0.22);

        // Soft frost & drifted snow dusting in snow weather
        if (uSnowCover > 0.01) {
          float _sn = pathFbm(vPathWorldPos.xz * 0.075 + vec2(5.4, 21.8));
          float _snowMask = smoothstep(0.66 - uSnowCover * 0.48, 0.94 - uSnowCover * 0.34, _sn) * uSnowCover * 0.72;
          diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.86, 0.91, 0.97), _snowMask);
        }
      }
      `
    );

    shader.fragmentShader = shader.fragmentShader.replace(
      '#include <roughnessmap_fragment>',
      /* glsl */ `
      #include <roughnessmap_fragment>
      {
        float _puddleFieldR = pathFbm(vPathWorldPos.xz * 0.095 + vec2(17.3, 8.9));
        float _puddleMaskR = smoothstep(0.62 - uRainWetness * 0.34, 0.84 - uRainWetness * 0.24, _puddleFieldR) * uRainWetness;
        // Entire wet stone sheet gets slick (0.18), while standing puddles drop to mirror-like 0.04
        roughnessFactor = mix(roughnessFactor, 0.19, uRainWetness * 0.82);
        roughnessFactor = mix(roughnessFactor, 0.04, _puddleMaskR);
      }
      `
    );

    shader.fragmentShader = shader.fragmentShader.replace(
      '#include <lights_fragment_end>',
      /* glsl */ `
      #include <lights_fragment_end>
      {
        if (uRainWetness > 0.01) {
          float _puddleFieldL = pathFbm(vPathWorldPos.xz * 0.095 + vec2(17.3, 8.9));
          float _puddleMaskL = smoothstep(0.62 - uRainWetness * 0.34, 0.84 - uRainWetness * 0.24, _puddleFieldL) * uRainWetness;
          float _wetFilm = clamp(uRainWetness * 0.48 + _puddleMaskL * 0.78, 0.0, 1.0);

          // Live concentric raindrop impact ripples inside rainwater puddles
          vec2 _ripCell = floor(vPathWorldPos.xz * 0.95);
          vec2 _ripFrac = fract(vPathWorldPos.xz * 0.95) - 0.5;
          float _ripSeed = pathHash(_ripCell);
          float _ripPhase = fract(uTime * (0.9 + _ripSeed * 0.6) + _ripSeed * 17.0);
          float _ripDist = length(_ripFrac);
          float _ripRing = sin((_ripDist - _ripPhase * 0.48) * 34.0)
            * exp(-abs(_ripDist - _ripPhase * 0.48) * 14.0)
            * (1.0 - _ripPhase) * uRainIntensity * _puddleMaskL;

          vec3 _wetN = normalize(vec3(_ripFrac.x * _ripRing * 0.24, 1.0, _ripFrac.y * _ripRing * 0.24));
          vec3 _viewD = normalize(cameraPosition - vPathWorldPos);
          vec3 _reflD = reflect(-_viewD, _wetN);
          float _ndv = clamp(dot(_wetN, _viewD), 0.0, 1.0);
          float _fresnel = 0.08 + 0.92 * pathSafePow(1.0 - _ndv, 3.2);

          // Live reflected sky dome + sun/moon glint + warm urban streetlamp/window bounce
          vec3 _skyRefl = mix(uSkyHorizon, uSkyZenith, pathSafePow(clamp(_reflD.y, 0.0, 1.0), 0.65));
          vec3 _sunN = normalize(uSunDir);
          float _sunSpec = pathSafePow(clamp(dot(_reflD, _sunN), 0.0, 1.0), 96.0) * smoothstep(-0.08, 0.08, _sunN.y);
          float _cityShimmer = 0.65 + 0.35 * pathNoise(vPathWorldPos.xz * 0.28);
          vec3 _nightCityBounce = uCityGlow * _cityShimmer * (0.38 + 0.72 * uNightFactor);

          vec3 _wetRefl = mix(_skyRefl * (0.78 + 0.28 * (1.0 - uNightFactor)), _nightCityBounce, 0.28 + 0.52 * uNightFactor)
            + uSunColor * _sunSpec * 1.15;

          reflectedLight.indirectSpecular += _wetRefl * _fresnel * _wetFilm * (0.62 + 0.58 * _puddleMaskL);
        }
      }
      `
    );
  };

  material.customProgramCacheKey = () => 'pedestrian-pathway-weather-v1';
}

function injectMonasMonumentUplight(
  material: THREE.MeshPhysicalMaterial,
  sharedUniforms: SharedAtmosphereUniforms
): void {
  material.onBeforeCompile = (shader) => {
    shader.uniforms.uNightFactor = sharedUniforms.uNightFactor;
    shader.uniforms.uWindowGlow = sharedUniforms.uWindowGlow;

    shader.vertexShader =
      /* glsl */ `
      varying vec3 vMonasWorldPos;
      varying vec3 vMonasWorldNormal;
      ` + shader.vertexShader;

    shader.vertexShader = shader.vertexShader.replace(
      '#include <begin_vertex>',
      /* glsl */ `
      #include <begin_vertex>
      vMonasWorldPos = ( modelMatrix * vec4( transformed, 1.0 ) ).xyz;
      vMonasWorldNormal = normalize( mat3( modelMatrix ) * objectNormal );
      `
    );

    shader.fragmentShader =
      /* glsl */ `
      uniform float uNightFactor;
      uniform float uWindowGlow;
      varying vec3 vMonasWorldPos;
      varying vec3 vMonasWorldNormal;
      ` + shader.fragmentShader;

    shader.fragmentShader = shader.fragmentShader.replace(
      '#include <color_fragment>',
      /* glsl */ `
      #include <color_fragment>
      // Subtle grounded marble weathering near plaza base
      float _baseAO = mix(0.84, 1.0, smoothstep(0.0, 6.5, vMonasWorldPos.y));
      diffuseColor.rgb *= _baseAO;
      `
    );

    shader.fragmentShader = shader.fragmentShader.replace(
      '#include <lights_fragment_end>',
      /* glsl */ `
      #include <lights_fragment_end>
      {
        float h = clamp(vMonasWorldPos.y / 72.0, 0.0, 1.0);
        float baseWash = exp(-abs(vMonasWorldPos.y - 12.0) * 0.065) * 0.68;
        float shaftWash = smoothstep(0.08, 0.25, h) * (1.0 - smoothstep(0.75, 1.0, h)) * 0.52;
        float crownWash = smoothstep(0.76, 0.96, h) * 0.65;
        float sideFacing = 0.55 + 0.45 * (1.0 - abs(vMonasWorldNormal.y));
        vec3 warmFlood = mix(vec3(1.0, 0.84, 0.60), vec3(1.0, 0.93, 0.80), h);
        reflectedLight.directDiffuse += warmFlood * (baseWash + shaftWash + crownWash) * sideFacing * uWindowGlow * 0.20;
      }
      `
    );
  };
  material.customProgramCacheKey = () => 'monas-marble-uplight-v2';
}

function generateStoneTextureSet(
  baseRgb: [number, number, number],
  maxAnisotropy: number,
  disposables: THREE.Texture[],
  isPaver = false,
  size = 512
): { map: THREE.CanvasTexture; normalMap: THREE.DataTexture; roughnessMap: THREE.CanvasTexture } {
  const aCanvas = document.createElement('canvas');
  const hCanvas = document.createElement('canvas');
  const rCanvas = document.createElement('canvas');
  aCanvas.width = hCanvas.width = rCanvas.width = size;
  aCanvas.height = hCanvas.height = rCanvas.height = size;

  const aCtx = aCanvas.getContext('2d')!;
  const hCtx = hCanvas.getContext('2d')!;
  const rCtx = rCanvas.getContext('2d')!;
  const rand = createSeededRandom(baseRgb[0] * 31 + baseRgb[1] * 17 + baseRgb[2] + (isPaver ? 777 : 0));

  // Deep recessed mortar bed
  aCtx.fillStyle = `rgb(${Math.max(10, baseRgb[0] - 32)}, ${Math.max(10, baseRgb[1] - 32)}, ${Math.max(10, baseRgb[2] - 30)})`;
  aCtx.fillRect(0, 0, size, size);
  hCtx.fillStyle = 'rgb(72, 72, 72)';
  hCtx.fillRect(0, 0, size, size);
  rCtx.fillStyle = 'rgb(225, 225, 225)';
  rCtx.fillRect(0, 0, size, size);

  const rows = isPaver ? 16 : 8;
  const cols = isPaver ? 8 : 4;
  const rh = size / rows;
  const cw = size / cols;
  const gap = isPaver ? 3 : 2;

  for (let r = 0; r < rows; r++) {
    const offset = (r % 2) * (cw * 0.5);
    for (let c = -1; c <= cols; c++) {
      const x = c * cw + offset;
      const y = r * rh;
      const v = Math.round((rand() - 0.5) * (isPaver ? 26 : 16));
      const warmTint = isPaver ? Math.round((rand() - 0.5) * 10) : 0;
      aCtx.fillStyle = `rgb(${Math.min(255, baseRgb[0] + v + warmTint)}, ${Math.min(255, baseRgb[1] + v)}, ${Math.min(255, baseRgb[2] + v - warmTint)})`;
      aCtx.fillRect(x + gap, y + gap, cw - gap * 2, rh - gap * 2);

      // Subtle beveled top highlight edge on each stone paver
      aCtx.fillStyle = 'rgba(255, 255, 255, 0.08)';
      aCtx.fillRect(x + gap, y + gap, cw - gap * 2, 2);

      const hv = Math.round(178 + rand() * 40);
      hCtx.fillStyle = `rgb(${hv}, ${hv}, ${hv})`;
      hCtx.fillRect(x + gap, y + gap, cw - gap * 2, rh - gap * 2);

      const rv = Math.round(150 + rand() * 58);
      rCtx.fillStyle = `rgb(${rv}, ${rv}, ${rv})`;
      rCtx.fillRect(x + gap, y + gap, cw - gap * 2, rh - gap * 2);
    }
  }

  // Dense mineral & volcanic andesite micro-speckling
  const grainCount = size >= 1024 ? 22000 : 6000;
  for (let i = 0; i < grainCount; i++) {
    const x = Math.floor(rand() * size);
    const y = Math.floor(rand() * size);
    const alpha = 0.04 + rand() * 0.09;
    aCtx.fillStyle = rand() > 0.5 ? `rgba(255,255,255,${alpha})` : `rgba(0,0,0,${alpha})`;
    aCtx.fillRect(x, y, 2, 2);
    hCtx.fillStyle = rand() > 0.5 ? 'rgba(255,255,255,0.1)' : 'rgba(0,0,0,0.1)';
    hCtx.fillRect(x, y, 2, 2);
  }

  const map = new THREE.CanvasTexture(aCanvas);
  map.wrapS = map.wrapT = THREE.RepeatWrapping;
  map.colorSpace = THREE.SRGBColorSpace;
  map.anisotropy = maxAnisotropy;

  const roughnessMap = new THREE.CanvasTexture(rCanvas);
  roughnessMap.wrapS = roughnessMap.wrapT = THREE.RepeatWrapping;
  roughnessMap.anisotropy = maxAnisotropy;

  const normalMap = heightCanvasToNormalTexture(hCanvas, isPaver ? 2.4 : 1.5, maxAnisotropy, disposables);
  disposables.push(map, roughnessMap);
  return { map, normalMap, roughnessMap };
}

/**
 * AAA 1024x1024 Manicured Tropical Park Grass with mown bands, clover dapple & dense blade micro-normals.
 */
function generateTropicalGrassTextures(
  maxAnisotropy: number,
  disposables: THREE.Texture[]
): { map: THREE.CanvasTexture; normalMap: THREE.DataTexture } {
  const size = 1024;
  const aCanvas = document.createElement('canvas');
  const hCanvas = document.createElement('canvas');
  aCanvas.width = hCanvas.width = size;
  aCanvas.height = hCanvas.height = size;
  const aCtx = aCanvas.getContext('2d')!;
  const hCtx = hCanvas.getContext('2d')!;
  const rand = createSeededRandom(551231);

  aCtx.fillStyle = '#315830';
  aCtx.fillRect(0, 0, size, size);
  hCtx.fillStyle = 'rgb(128,128,128)';
  hCtx.fillRect(0, 0, size, size);

  const bands = 10;
  const bw = size / bands;
  for (let i = 0; i < bands; i++) {
    aCtx.fillStyle = i % 2 === 0 ? 'rgba(78, 126, 58, 0.22)' : 'rgba(22, 46, 24, 0.16)';
    aCtx.fillRect(i * bw, 0, bw, size);
  }

  for (let i = 0; i < 850; i++) {
    const cx = rand() * size;
    const cy = rand() * size;
    const rad = 10 + rand() * 34;
    aCtx.fillStyle = rand() > 0.5 ? 'rgba(98, 140, 62, 0.08)' : 'rgba(22, 48, 24, 0.11)';
    aCtx.beginPath();
    aCtx.arc(cx, cy, rad, 0, Math.PI * 2);
    aCtx.fill();
  }

  for (let i = 0; i < 42000; i++) {
    const x = Math.floor(rand() * size);
    const y = Math.floor(rand() * size);
    const g = Math.round(74 + rand() * 56);
    aCtx.fillStyle = `rgba(${Math.round(g * 0.62)}, ${g}, ${Math.round(g * 0.44)}, 0.42)`;
    aCtx.fillRect(x, y, 2, 4);

    const hv = Math.round(80 + rand() * 115);
    hCtx.fillStyle = `rgb(${hv},${hv},${hv})`;
    hCtx.fillRect(x, y, 2, 4);
  }

  const map = new THREE.CanvasTexture(aCanvas);
  map.wrapS = map.wrapT = THREE.RepeatWrapping;
  map.repeat.set(9, 9);
  map.colorSpace = THREE.SRGBColorSpace;
  map.anisotropy = maxAnisotropy;

  const normalMap = heightCanvasToNormalTexture(hCanvas, 1.55, maxAnisotropy, disposables);
  normalMap.repeat.set(9, 9);
  disposables.push(map);
  return { map, normalMap };
}

/**
 * AAA 1024x1024 Metropolitan Asphalt with coarse aggregate, hairline tar seams, tire sheen & crisp road markings.
 */
function generateAsphaltTexture(
  maxAnisotropy: number,
  disposables: THREE.Texture[]
): { map: THREE.CanvasTexture; roughnessMap: THREE.CanvasTexture; normalMap: THREE.DataTexture } {
  const size = 1024;
  const canvas = document.createElement('canvas');
  const roughCanvas = document.createElement('canvas');
  const hCanvas = document.createElement('canvas');
  canvas.width = roughCanvas.width = hCanvas.width = size;
  canvas.height = roughCanvas.height = hCanvas.height = size;
  const ctx = canvas.getContext('2d')!;
  const rCtx = roughCanvas.getContext('2d')!;
  const hCtx = hCanvas.getContext('2d')!;
  const rand = createSeededRandom(909091);

  ctx.fillStyle = '#222730';
  ctx.fillRect(0, 0, size, size);
  hCtx.fillStyle = 'rgb(128,128,128)';
  hCtx.fillRect(0, 0, size, size);

  const wearGrad = rCtx.createLinearGradient(0, 0, size, 0);
  wearGrad.addColorStop(0.0, 'rgb(204,204,204)');
  wearGrad.addColorStop(0.24, 'rgb(122,122,122)');
  wearGrad.addColorStop(0.5, 'rgb(192,192,192)');
  wearGrad.addColorStop(0.76, 'rgb(122,122,122)');
  wearGrad.addColorStop(1.0, 'rgb(204,204,204)');
  rCtx.fillStyle = wearGrad;
  rCtx.fillRect(0, 0, size, size);

  // Subtle dark bitumen tire wear streaks
  ctx.fillStyle = 'rgba(8, 10, 14, 0.22)';
  ctx.fillRect(size * 0.16, 0, size * 0.16, size);
  ctx.fillRect(size * 0.68, 0, size * 0.16, size);

  // Dense basalt aggregate micro-texture
  for (let i = 0; i < 36000; i++) {
    const x = Math.floor(rand() * size);
    const y = Math.floor(rand() * size);
    ctx.fillStyle = rand() > 0.5 ? 'rgba(255,255,255,0.055)' : 'rgba(0,0,0,0.1)';
    ctx.fillRect(x, y, 2, 2);
    const hv = Math.round(92 + rand() * 72);
    hCtx.fillStyle = `rgb(${hv},${hv},${hv})`;
    hCtx.fillRect(x, y, 2, 2);
  }

  // Subtle hairline tar sealant cracks (glossy dark lines in roughnessMap & albedo)
  for (let c = 0; c < 12; c++) {
    ctx.beginPath();
    rCtx.beginPath();
    let cx = rand() * size;
    let cy = rand() * size;
    ctx.moveTo(cx, cy);
    rCtx.moveTo(cx, cy);
    for (let s = 0; s < 10; s++) {
      cx += (rand() - 0.5) * 44;
      cy += 24 + rand() * 34;
      ctx.lineTo(cx, cy);
      rCtx.lineTo(cx, cy);
    }
    ctx.strokeStyle = 'rgba(10, 12, 16, 0.55)';
    ctx.lineWidth = 2.2;
    ctx.stroke();
    rCtx.strokeStyle = 'rgb(64, 64, 64)';
    rCtx.lineWidth = 3.5;
    rCtx.stroke();
  }

  // Crisp Jakarta boulevard double-amber center divider & dashed white lane markings
  ctx.fillStyle = 'rgba(232, 186, 86, 0.8)';
  ctx.fillRect(size * 0.487, 0, 8, size);
  ctx.fillRect(size * 0.506, 0, 8, size);

  ctx.fillStyle = 'rgba(232, 238, 245, 0.52)';
  for (let y = 16; y < size; y += 128) {
    ctx.fillRect(size * 0.24, y, 6, 56);
    ctx.fillRect(size * 0.75, y, 6, 56);
  }

  const map = new THREE.CanvasTexture(canvas);
  map.wrapS = map.wrapT = THREE.RepeatWrapping;
  map.colorSpace = THREE.SRGBColorSpace;
  map.anisotropy = maxAnisotropy;

  const roughnessMap = new THREE.CanvasTexture(roughCanvas);
  roughnessMap.wrapS = roughnessMap.wrapT = THREE.RepeatWrapping;
  roughnessMap.anisotropy = maxAnisotropy;

  const normalMap = heightCanvasToNormalTexture(hCanvas, 1.15, maxAnisotropy, disposables);
  disposables.push(map, roughnessMap);
  return { map, roughnessMap, normalMap };
}

/**
 * AAA Ringed Royal Palm Bark & Furrowed Tropical Hardwood Bark procedural textures + Sobel normals.
 */
function generateBarkTextureSet(
  mode: 'palm' | 'hardwood',
  maxAnisotropy: number,
  disposables: THREE.Texture[]
): { map: THREE.CanvasTexture; normalMap: THREE.DataTexture } {
  const size = 256;
  const aCanvas = document.createElement('canvas');
  const hCanvas = document.createElement('canvas');
  aCanvas.width = hCanvas.width = size;
  aCanvas.height = hCanvas.height = size;
  const aCtx = aCanvas.getContext('2d')!;
  const hCtx = hCanvas.getContext('2d')!;
  const rand = createSeededRandom(mode === 'palm' ? 7711 : 8822);

  if (mode === 'palm') {
    aCtx.fillStyle = '#8b877d';
    aCtx.fillRect(0, 0, size, size);
    hCtx.fillStyle = 'rgb(148,148,148)';
    hCtx.fillRect(0, 0, size, size);

    // Distinct horizontal Royal Palm leaf-scar growth rings
    for (let y = 0; y < size; y += 14) {
      const jitter = Math.round((rand() - 0.5) * 4);
      aCtx.fillStyle = 'rgba(54, 50, 44, 0.42)';
      aCtx.fillRect(0, y + jitter, size, 3);
      aCtx.fillStyle = 'rgba(218, 214, 202, 0.25)';
      aCtx.fillRect(0, y + jitter + 3, size, 3);

      hCtx.fillStyle = 'rgb(70, 70, 70)';
      hCtx.fillRect(0, y + jitter, size, 3);
      hCtx.fillStyle = 'rgb(210, 210, 210)';
      hCtx.fillRect(0, y + jitter + 3, size, 4);
    }
    for (let i = 0; i < 2400; i++) {
      const x = Math.floor(rand() * size);
      const y = Math.floor(rand() * size);
      aCtx.fillStyle = rand() > 0.5 ? 'rgba(255,255,255,0.06)' : 'rgba(0,0,0,0.08)';
      aCtx.fillRect(x, y, 2, 4);
    }
  } else {
    aCtx.fillStyle = '#4e3e30';
    aCtx.fillRect(0, 0, size, size);
    hCtx.fillStyle = 'rgb(128,128,128)';
    hCtx.fillRect(0, 0, size, size);

    // Deep vertical furrowed hardwood bark ridges
    for (let i = 0; i < 180; i++) {
      const x = rand() * size;
      const w = 2 + rand() * 5;
      const dark = rand() > 0.45;
      aCtx.fillStyle = dark ? 'rgba(28, 20, 14, 0.45)' : 'rgba(104, 88, 70, 0.32)';
      aCtx.fillRect(x, 0, w, size);
      const hv = dark ? 64 : 196;
      hCtx.fillStyle = `rgb(${hv},${hv},${hv})`;
      hCtx.fillRect(x, 0, w, size);
    }
    for (let i = 0; i < 3200; i++) {
      const x = Math.floor(rand() * size);
      const y = Math.floor(rand() * size);
      aCtx.fillStyle = rand() > 0.5 ? 'rgba(255,255,255,0.05)' : 'rgba(0,0,0,0.1)';
      aCtx.fillRect(x, y, 2, 6);
    }
  }

  const map = new THREE.CanvasTexture(aCanvas);
  map.wrapS = map.wrapT = THREE.RepeatWrapping;
  map.colorSpace = THREE.SRGBColorSpace;
  map.anisotropy = maxAnisotropy;

  const normalMap = heightCanvasToNormalTexture(hCanvas, 2.0, maxAnisotropy, disposables);
  disposables.push(map);
  return { map, normalMap };
}

/**
 * AAA Procedural Botanical Leaf-Cluster & Palm Frond Texture + Normal Map
 * so tree canopies and hedges display crisp organic foliage relief instead of smooth facets.
 */
function generateFoliageTextureSet(
  mode: 'canopy' | 'frond',
  maxAnisotropy: number,
  disposables: THREE.Texture[]
): { map: THREE.CanvasTexture; normalMap: THREE.DataTexture } {
  const size = 256;
  const aCanvas = document.createElement('canvas');
  const hCanvas = document.createElement('canvas');
  aCanvas.width = hCanvas.width = size;
  aCanvas.height = hCanvas.height = size;
  const aCtx = aCanvas.getContext('2d')!;
  const hCtx = hCanvas.getContext('2d')!;
  const rand = createSeededRandom(mode === 'canopy' ? 3399 : 4488);

  if (mode === 'frond') {
    aCtx.fillStyle = '#487d3e';
    aCtx.fillRect(0, 0, size, size);
    hCtx.fillStyle = 'rgb(120,120,120)';
    hCtx.fillRect(0, 0, size, size);

    // Central spine & feathered diagonal palm leaflets
    aCtx.fillStyle = '#73a658';
    aCtx.fillRect(size * 0.48, 0, size * 0.04, size);
    hCtx.fillStyle = 'rgb(228,228,228)';
    hCtx.fillRect(size * 0.48, 0, size * 0.04, size);

    for (let y = 0; y < size; y += 7) {
      aCtx.strokeStyle = 'rgba(22, 48, 20, 0.55)';
      aCtx.lineWidth = 2;
      aCtx.beginPath();
      aCtx.moveTo(size * 0.5, y);
      aCtx.lineTo(0, y + 18);
      aCtx.moveTo(size * 0.5, y);
      aCtx.lineTo(size, y + 18);
      aCtx.stroke();

      hCtx.strokeStyle = 'rgb(70,70,70)';
      hCtx.lineWidth = 2;
      hCtx.beginPath();
      hCtx.moveTo(size * 0.5, y);
      hCtx.lineTo(0, y + 18);
      hCtx.moveTo(size * 0.5, y);
      hCtx.lineTo(size, y + 18);
      hCtx.stroke();
    }
  } else {
    // Rich layered neutral-bright leaf cluster (multiplied by per-instance botanical color!)
    aCtx.fillStyle = '#8aa882';
    aCtx.fillRect(0, 0, size, size);
    hCtx.fillStyle = 'rgb(96,96,96)';
    hCtx.fillRect(0, 0, size, size);

    for (let i = 0; i < 650; i++) {
      const cx = rand() * size;
      const cy = rand() * size;
      const rx = 5 + rand() * 9;
      const ry = 3 + rand() * 5;
      const rot = rand() * Math.PI * 2;
      const v = Math.round(118 + rand() * 115);

      aCtx.save();
      aCtx.translate(cx, cy);
      aCtx.rotate(rot);
      aCtx.fillStyle = `rgb(${Math.round(v * 0.82)}, ${v}, ${Math.round(v * 0.76)})`;
      aCtx.beginPath();
      aCtx.ellipse(0, 0, rx, ry, 0, 0, Math.PI * 2);
      aCtx.fill();
      aCtx.restore();

      hCtx.save();
      hCtx.translate(cx, cy);
      hCtx.rotate(rot);
      const hv = Math.round(130 + rand() * 110);
      hCtx.fillStyle = `rgb(${hv},${hv},${hv})`;
      hCtx.beginPath();
      hCtx.ellipse(0, 0, rx, ry, 0, 0, Math.PI * 2);
      hCtx.fill();
      hCtx.restore();
    }
  }

  const map = new THREE.CanvasTexture(aCanvas);
  map.wrapS = map.wrapT = THREE.RepeatWrapping;
  map.colorSpace = THREE.SRGBColorSpace;
  map.anisotropy = maxAnisotropy;

  const normalMap = heightCanvasToNormalTexture(hCanvas, 2.2, maxAnisotropy, disposables);
  disposables.push(map);
  return { map, normalMap };
}

function generateWaterNormalTexture(
  maxAnisotropy: number,
  disposables: THREE.Texture[]
): THREE.DataTexture {
  const size = 512;
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = size;
  const ctx = canvas.getContext('2d')!;
  const img = ctx.createImageData(size, size);
  const data = img.data;

  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const u = (x / size) * Math.PI * 2;
      const v = (y / size) * Math.PI * 2;
      const w =
        Math.sin(u * 4 + v * 2) * 0.32 +
        Math.cos(u * 7 - v * 5) * 0.24 +
        Math.sin(u * 13 + v * 9) * 0.18 +
        Math.cos(u * 3 - v * 11) * 0.16 +
        Math.sin(u * 19 - v * 17) * 0.1;
      const val = Math.round((w * 0.5 + 0.5) * 255);
      const idx = (y * size + x) * 4;
      data[idx] = data[idx + 1] = data[idx + 2] = val;
      data[idx + 3] = 255;
    }
  }
  ctx.putImageData(img, 0, 0);

  const normalMap = heightCanvasToNormalTexture(canvas, 1.4, maxAnisotropy, disposables);
  normalMap.repeat.set(6, 6);
  return normalMap;
}

function generateContactShadowTexture(disposables: THREE.Texture[]): THREE.CanvasTexture {
  const size = 256;
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = size;
  const ctx = canvas.getContext('2d')!;
  const grad = ctx.createRadialGradient(size / 2, size / 2, size * 0.14, size / 2, size / 2, size * 0.5);
  grad.addColorStop(0, 'rgba(3, 6, 12, 0.72)');
  grad.addColorStop(0.55, 'rgba(3, 6, 12, 0.34)');
  grad.addColorStop(1, 'rgba(3, 6, 12, 0.0)');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, size, size);

  const tex = new THREE.CanvasTexture(canvas);
  disposables.push(tex);
  return tex;
}

const yieldFrame = (): Promise<void> =>
  new Promise((resolve) => {
    requestAnimationFrame(() => resolve());
  });

export async function createMaterialLibraryAsync(
  renderer: THREE.WebGLRenderer,
  sharedUniforms: SharedAtmosphereUniforms,
  onProgress?: (fraction: number, label: string) => void,
  isCancelled?: () => boolean
): Promise<MaterialLibrary> {
  const maxAniso = Math.min(8, renderer.capabilities.getMaxAnisotropy());
  const textures: THREE.Texture[] = [];
  const materials: THREE.Material[] = [];

  const registerMat = <T extends THREE.Material>(m: T): T => {
    materials.push(m);
    return m;
  };

  // === 1. REFLECTIVE ARCHITECTURAL CURTAIN-WALL GLASS ===
  const glass: Record<GlassStyleId, THREE.MeshPhysicalMaterial> = {} as Record<
    GlassStyleId,
    THREE.MeshPhysicalMaterial
  >;

  const styleIds = Object.keys(GLASS_PALETTES) as GlassStyleId[];
  for (let si = 0; si < styleIds.length; si++) {
    const styleId = styleIds[si];
    onProgress?.(si / 7, `Generating ${styleId} skyscraper glass PBR maps...`);
    await yieldFrame();
    if (isCancelled?.()) {
      materials.forEach((m) => m.dispose());
      textures.forEach((t) => t.dispose());
      return {
        glass,
        glassList: [],
        dispose: () => {},
        updateWindowGlow: () => {},
      } as unknown as MaterialLibrary;
    }

    const palette = GLASS_PALETTES[styleId];
    const maps = generateCurtainWallTextures(palette, maxAniso, textures);
    const mat = registerMat(
      new THREE.MeshPhysicalMaterial({
        map: maps.map,
        roughnessMap: maps.roughnessMap,
        metalnessMap: maps.metalnessMap,
        normalMap: maps.normalMap,
        normalScale: new THREE.Vector2(0.9, 0.9),
        emissive: new THREE.Color('#ffffff'),
        emissiveMap: maps.emissiveMap,
        emissiveIntensity: 0.0,
        roughness: 1.0,
        metalness: 1.0,
        clearcoat: 1.0,
        clearcoatRoughness: 0.05,
        reflectivity: 1.0,
        envMapIntensity: 1.42,
      })
    );
    injectLiveSkyReflection(mat, sharedUniforms, {
      isWater: false,
      paneCols: palette.cols,
      paneRows: palette.rows,
      strength: 1.24,
      randomizeWindows: true,
      tintWarmth: palette.tintWarmth,
    });
    glass[styleId] = mat;
  }

  onProgress?.(4 / 7, 'Sculpting Monas honed marble & gold leaf textures...');
  await yieldFrame();

  const glassList = Object.values(glass);

  const lobbyGlass = registerMat(
    new THREE.MeshPhysicalMaterial({
      color: new THREE.Color('#283a4e'),
      roughness: 0.07,
      metalness: 0.84,
      clearcoat: 1.0,
      clearcoatRoughness: 0.05,
      emissive: new THREE.Color('#ffcf84'),
      emissiveIntensity: 0.15,
      envMapIntensity: 1.3,
    })
  );
  injectLiveSkyReflection(lobbyGlass, sharedUniforms, { paneCols: 8, paneRows: 6, strength: 0.95 });

  // === 2. MONAS SPECIALTY AAA MATERIALS ===
  const marbleMaps = generateCarraraMarbleTextures(maxAniso, textures);
  marbleMaps.map.repeat.set(2, 4);
  marbleMaps.roughnessMap.repeat.set(2, 4);
  marbleMaps.normalMap.repeat.set(2, 4);

  const monasMarble = registerMat(
    new THREE.MeshPhysicalMaterial({
      map: marbleMaps.map,
      roughnessMap: marbleMaps.roughnessMap,
      normalMap: marbleMaps.normalMap,
      normalScale: new THREE.Vector2(0.45, 0.45),
      roughness: 1.0,
      metalness: 0.0,
      clearcoat: 0.0,
      clearcoatRoughness: 1.0,
      envMapIntensity: 0.28,
    })
  );
  injectMonasMonumentUplight(monasMarble, sharedUniforms);

  const monasDarkStone = generateStoneTextureSet([92, 95, 102], maxAniso, textures, false, 512);
  monasDarkStone.map.repeat.set(4, 2);
  monasDarkStone.normalMap.repeat.set(4, 2);
  monasDarkStone.roughnessMap.repeat.set(4, 2);
  const monasMarbleDark = registerMat(
    new THREE.MeshStandardMaterial({
      map: monasDarkStone.map,
      normalMap: monasDarkStone.normalMap,
      normalScale: new THREE.Vector2(0.65, 0.65),
      roughnessMap: monasDarkStone.roughnessMap,
      roughness: 0.88,
      metalness: 0.03,
      envMapIntensity: 0.35,
    })
  );

  const hammeredGoldNormal = generateHammeredGoldNormal(maxAniso, textures);
  hammeredGoldNormal.repeat.set(3, 3);
  const monasGoldFlame = registerMat(
    new THREE.MeshPhysicalMaterial({
      color: new THREE.Color('#e5b83e'),
      metalness: 0.88,
      roughness: 0.34,
      anisotropy: 0.25,
      clearcoat: 0.0,
      normalMap: hammeredGoldNormal,
      normalScale: new THREE.Vector2(0.45, 0.45),
      emissive: new THREE.Color('#d98c1e'),
      emissiveIntensity: 0.04,
      envMapIntensity: 0.85,
    })
  );

  const monasBronze = registerMat(
    new THREE.MeshPhysicalMaterial({
      color: new THREE.Color('#7a5f3b'),
      metalness: 0.82,
      roughness: 0.48,
      anisotropy: 0.15,
      envMapIntensity: 0.62,
    })
  );

  // === 3. AAA ARCHITECTURAL STONE, METAL & URBAN SURFACES WITH WORLD-SPACE MACRO DETAIL ===
  const stoneLightMaps = generateStoneTextureSet([182, 178, 170], maxAniso, textures, false, 512);
  stoneLightMaps.map.repeat.set(3, 3);
  stoneLightMaps.normalMap.repeat.set(3, 3);
  stoneLightMaps.roughnessMap.repeat.set(3, 3);
  const stoneLight = registerMat(
    new THREE.MeshStandardMaterial({
      map: stoneLightMaps.map,
      normalMap: stoneLightMaps.normalMap,
      normalScale: new THREE.Vector2(0.68, 0.68),
      roughnessMap: stoneLightMaps.roughnessMap,
      roughness: 0.85,
      metalness: 0.04,
    })
  );
  injectAaaMacroDetail(stoneLight, sharedUniforms, {
    scale: 0.04,
    colorVariation: 0.11,
    roughVariation: 0.1,
    key: 'stone-light',
  });

  const stoneDarkMaps = generateStoneTextureSet([74, 79, 88], maxAniso, textures, false, 512);
  stoneDarkMaps.map.repeat.set(3, 3);
  stoneDarkMaps.normalMap.repeat.set(3, 3);
  stoneDarkMaps.roughnessMap.repeat.set(3, 3);
  const stoneDark = registerMat(
    new THREE.MeshStandardMaterial({
      map: stoneDarkMaps.map,
      normalMap: stoneDarkMaps.normalMap,
      normalScale: new THREE.Vector2(0.72, 0.72),
      roughnessMap: stoneDarkMaps.roughnessMap,
      roughness: 0.78,
      metalness: 0.08,
    })
  );
  injectAaaMacroDetail(stoneDark, sharedUniforms, {
    scale: 0.04,
    colorVariation: 0.12,
    roughVariation: 0.1,
    key: 'stone-dark',
  });

  const steelDark = registerMat(
    new THREE.MeshStandardMaterial({
      color: new THREE.Color('#252c38'),
      roughness: 0.34,
      metalness: 0.86,
      envMapIntensity: 1.2,
    })
  );

  const aluminum = registerMat(
    new THREE.MeshPhysicalMaterial({
      color: new THREE.Color('#d2dae5'),
      roughness: 0.21,
      metalness: 0.93,
      anisotropy: 0.65,
      envMapIntensity: 1.35,
    })
  );

  const bronze = registerMat(
    new THREE.MeshPhysicalMaterial({
      color: new THREE.Color('#b8986c'),
      roughness: 0.25,
      metalness: 0.91,
      anisotropy: 0.55,
      envMapIntensity: 1.3,
    })
  );

  const louverMetal = registerMat(
    new THREE.MeshStandardMaterial({
      color: new THREE.Color('#39414f'),
      roughness: 0.58,
      metalness: 0.52,
    })
  );

  onProgress?.(5 / 7, 'Building urban stone, paver & asphalt maps...');
  await yieldFrame();

  const plazaMaps = generateStoneTextureSet([140, 142, 146], maxAniso, textures, false, 512);
  plazaMaps.map.repeat.set(9, 9);
  plazaMaps.normalMap.repeat.set(9, 9);
  plazaMaps.roughnessMap.repeat.set(9, 9);
  const concretePlaza = registerMat(
    new THREE.MeshStandardMaterial({
      map: plazaMaps.map,
      normalMap: plazaMaps.normalMap,
      normalScale: new THREE.Vector2(0.58, 0.58),
      roughnessMap: plazaMaps.roughnessMap,
      roughness: 0.88,
      metalness: 0.04,
    })
  );
  injectAaaMacroDetail(concretePlaza, sharedUniforms, {
    scale: 0.025,
    colorVariation: 0.14,
    roughVariation: 0.12,
    key: 'plaza',
  });

  const gardenPaverMaps = generateStoneTextureSet([188, 181, 168], maxAniso, textures, true, 1024);
  gardenPaverMaps.map.repeat.set(14, 14);
  gardenPaverMaps.normalMap.repeat.set(14, 14);
  gardenPaverMaps.roughnessMap.repeat.set(14, 14);
  const gardenPaver = registerMat(
    new THREE.MeshStandardMaterial({
      map: gardenPaverMaps.map,
      normalMap: gardenPaverMaps.normalMap,
      normalScale: new THREE.Vector2(0.95, 0.95),
      roughnessMap: gardenPaverMaps.roughnessMap,
      roughness: 0.84,
      metalness: 0.05,
    })
  );
  injectAaaMacroDetail(gardenPaver, sharedUniforms, {
    scale: 0.05,
    colorVariation: 0.13,
    roughVariation: 0.14,
    dampSheen: true,
    key: 'garden-paver',
  });

  const pathwayMaps = generatePedestrianPathwayTextures(maxAniso, textures);
  const pedestrianPathway = registerMat(
    new THREE.MeshPhysicalMaterial({
      map: pathwayMaps.map,
      normalMap: pathwayMaps.normalMap,
      normalScale: new THREE.Vector2(1.05, 1.05),
      roughnessMap: pathwayMaps.roughnessMap,
      roughness: 1.0,
      metalness: 0.06,
      clearcoat: 0.35,
      clearcoatRoughness: 0.26,
      envMapIntensity: 1.25,
      polygonOffset: true,
      polygonOffsetFactor: -1,
      polygonOffsetUnits: -1,
    })
  );
  injectPedestrianPathwayWeather(pedestrianPathway, sharedUniforms);

  const crosswalkStripe = registerMat(
    new THREE.MeshStandardMaterial({
      color: new THREE.Color('#eceae2'),
      roughness: 0.66,
      metalness: 0.04,
      polygonOffset: true,
      polygonOffsetFactor: -2,
      polygonOffsetUnits: -2,
    })
  );
  injectAaaMacroDetail(crosswalkStripe, sharedUniforms, {
    scale: 0.08,
    colorVariation: 0.06,
    roughVariation: 0.12,
    dampSheen: true,
    key: 'crosswalk-stripe',
  });

  const asphaltMaps = generateAsphaltTexture(maxAniso, textures);
  asphaltMaps.map.repeat.set(1, 16);
  asphaltMaps.roughnessMap.repeat.set(1, 16);
  asphaltMaps.normalMap.repeat.set(1, 16);
  const asphaltRoad = registerMat(
    new THREE.MeshStandardMaterial({
      map: asphaltMaps.map,
      roughnessMap: asphaltMaps.roughnessMap,
      normalMap: asphaltMaps.normalMap,
      normalScale: new THREE.Vector2(0.65, 0.65),
      roughness: 0.86,
      metalness: 0.06,
      polygonOffset: true,
      polygonOffsetFactor: -1,
      polygonOffsetUnits: -1,
    })
  );
  injectAaaMacroDetail(asphaltRoad, sharedUniforms, {
    scale: 0.035,
    colorVariation: 0.1,
    roughVariation: 0.18,
    dampSheen: true,
    key: 'asphalt-damp',
  });

  const seawallMaps = generateStoneTextureSet([122, 120, 118], maxAniso, textures, false, 512);
  seawallMaps.map.repeat.set(8, 2);
  seawallMaps.normalMap.repeat.set(8, 2);
  const seawallGranite = registerMat(
    new THREE.MeshStandardMaterial({
      map: seawallMaps.map,
      normalMap: seawallMaps.normalMap,
      normalScale: new THREE.Vector2(0.78, 0.78),
      roughness: 0.82,
      metalness: 0.06,
    })
  );

  const grassMaps = generateTropicalGrassTextures(maxAniso, textures);
  const parkGrass = registerMat(
    new THREE.MeshStandardMaterial({
      map: grassMaps.map,
      normalMap: grassMaps.normalMap,
      normalScale: new THREE.Vector2(0.95, 0.95),
      roughness: 0.92,
      metalness: 0.02,
    })
  );
  injectAaaMacroDetail(parkGrass, sharedUniforms, {
    scale: 0.042,
    colorVariation: 0.18,
    roughVariation: 0.08,
    key: 'park-grass',
  });

  // === 4. AAA BOTANICAL BARK & FOLIAGE MATERIALS ===
  onProgress?.(6 / 7, 'Preparing botanical foliage & water normal maps...');
  await yieldFrame();

  const palmBarkMaps = generateBarkTextureSet('palm', maxAniso, textures);
  palmBarkMaps.map.repeat.set(1, 4);
  palmBarkMaps.normalMap.repeat.set(1, 4);
  const palmBark = registerMat(
    new THREE.MeshStandardMaterial({
      map: palmBarkMaps.map,
      normalMap: palmBarkMaps.normalMap,
      normalScale: new THREE.Vector2(0.9, 0.9),
      roughness: 0.88,
      metalness: 0.02,
    })
  );

  const woodBarkMaps = generateBarkTextureSet('hardwood', maxAniso, textures);
  woodBarkMaps.map.repeat.set(2, 2);
  woodBarkMaps.normalMap.repeat.set(2, 2);
  const woodBark = registerMat(
    new THREE.MeshStandardMaterial({
      map: woodBarkMaps.map,
      normalMap: woodBarkMaps.normalMap,
      normalScale: new THREE.Vector2(1.0, 1.0),
      roughness: 0.94,
      metalness: 0.02,
    })
  );

  const frondMaps = generateFoliageTextureSet('frond', maxAniso, textures);
  const palmFrond = registerMat(
    new THREE.MeshStandardMaterial({
      map: frondMaps.map,
      normalMap: frondMaps.normalMap,
      normalScale: new THREE.Vector2(0.85, 0.85),
      roughness: 0.74,
      metalness: 0.04,
      side: THREE.DoubleSide,
    })
  );

  const canopyMaps = generateFoliageTextureSet('canopy', maxAniso, textures);
  canopyMaps.map.repeat.set(2, 2);
  canopyMaps.normalMap.repeat.set(2, 2);
  const treeFoliage = registerMat(
    new THREE.MeshStandardMaterial({
      map: canopyMaps.map,
      normalMap: canopyMaps.normalMap,
      normalScale: new THREE.Vector2(0.95, 0.95),
      color: new THREE.Color('#ffffff'),
      roughness: 0.84,
      metalness: 0.02,
      side: THREE.DoubleSide,
    })
  );

  const hedgeFoliage = registerMat(
    new THREE.MeshStandardMaterial({
      map: canopyMaps.map,
      normalMap: canopyMaps.normalMap,
      normalScale: new THREE.Vector2(0.9, 0.9),
      color: new THREE.Color('#2d5a32'),
      roughness: 0.88,
      metalness: 0.02,
    })
  );

  const distantBlock = registerMat(
    new THREE.MeshStandardMaterial({
      color: new THREE.Color('#343f50'),
      roughness: 0.62,
      metalness: 0.32,
      emissive: new THREE.Color('#ffffff'),
      emissiveIntensity: 0.0,
    })
  );
  injectDistantBuildingWindows(distantBlock, sharedUniforms);

  const beaconRed = registerMat(
    new THREE.MeshStandardMaterial({
      color: new THREE.Color('#ff3b30'),
      emissive: new THREE.Color('#ff2d20'),
      emissiveIntensity: 0.2,
      roughness: 0.3,
      metalness: 0.1,
    })
  );

  const crownAccent = registerMat(
    new THREE.MeshStandardMaterial({
      color: new THREE.Color('#d8e6f8'),
      emissive: new THREE.Color('#d9ecff'),
      emissiveIntensity: 0.1,
      roughness: 0.25,
      metalness: 0.4,
    })
  );

  const streetlampGlow = registerMat(
    new THREE.MeshStandardMaterial({
      color: new THREE.Color('#fff2d6'),
      emissive: new THREE.Color('#ffcf84'),
      emissiveIntensity: 0.1,
      roughness: 0.2,
      metalness: 0.0,
    })
  );

  const fountainMist = registerMat(
    new THREE.MeshBasicMaterial({
      color: new THREE.Color('#e6f4ff'),
      transparent: true,
      opacity: 0.38,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    })
  );

  const waterNormal = generateWaterNormalTexture(maxAniso, textures);
  const water = registerMat(
    new THREE.MeshPhysicalMaterial({
      color: new THREE.Color('#0c273b'),
      roughness: 0.05,
      metalness: 0.88,
      clearcoat: 1.0,
      clearcoatRoughness: 0.04,
      normalMap: waterNormal,
      normalScale: new THREE.Vector2(0.45, 0.45),
      envMapIntensity: 1.45,
    })
  );
  injectLiveSkyReflection(water, sharedUniforms, { isWater: true, strength: 1.4 });

  const contactTex = generateContactShadowTexture(textures);
  const contactShadow = registerMat(
    new THREE.MeshBasicMaterial({
      map: contactTex,
      transparent: true,
      opacity: 0.5,
      depthWrite: false,
      polygonOffset: true,
      polygonOffsetFactor: -1,
      polygonOffsetUnits: -1,
    })
  );

  const updateWindowGlow = (glowFactor: number, elapsedSec: number) => {
    // Individual panes stagger on at full indoor radiance via the fragment shader;
    // keep emitters cleanly calibrated above the HDR bloom threshold without blowing out Garden View.
    const windowIntensity = Math.min(1.0, glowFactor * 2.4) * 2.05;
    for (let i = 0; i < glassList.length; i++) {
      glassList[i].emissiveIntensity = windowIntensity;
    }
    lobbyGlass.emissiveIntensity = 0.08 + glowFactor * 1.3;
    crownAccent.emissiveIntensity = 0.04 + glowFactor * 1.65;
    streetlampGlow.emissiveIntensity = 0.06 + glowFactor * 2.05;
    distantBlock.emissiveIntensity = Math.min(1.0, glowFactor * 2.2) * 1.35;
    monasGoldFlame.emissiveIntensity = 0.04 + glowFactor * 0.65;

    fountainMist.opacity = 0.18 + 0.05 * Math.sin(elapsedSec * 3.2);
    fountainMist.color.setRGB(
      0.66 + glowFactor * 0.1,
      0.74 - glowFactor * 0.06,
      0.8 - glowFactor * 0.2
    );

    const pulse = 0.5 + 0.5 * Math.sin(elapsedSec * 2.4);
    beaconRed.emissiveIntensity = 0.25 + (0.6 + 2.4 * pulse) * Math.max(0.25, glowFactor);

    waterNormal.offset.set(elapsedSec * 0.022, elapsedSec * 0.014);
  };

  return {
    glass,
    glassList,
    lobbyGlass,
    monasMarble,
    monasMarbleDark,
    monasGoldFlame,
    monasBronze,
    stoneLight,
    stoneDark,
    steelDark,
    aluminum,
    bronze,
    louverMetal,
    concretePlaza,
    gardenPaver,
    pedestrianPathway,
    crosswalkStripe,
    asphaltRoad,
    seawallGranite,
    parkGrass,
    palmBark,
    woodBark,
    palmFrond,
    treeFoliage,
    hedgeFoliage,
    distantBlock,
    beaconRed,
    crownAccent,
    streetlampGlow,
    fountainMist,
    water,
    contactShadow,
    updateWindowGlow,
    dispose: () => {
      materials.forEach((m) => m.dispose());
      textures.forEach((t) => t.dispose());
    },
  };
}
