import * as THREE from 'three';
import type { MaterialLibrary } from './materials';
import type { SharedAtmosphereUniforms } from './types';

export interface DigitalBillboardPlacement {
  /** World X center of the billboard screen */
  x: number;
  /** World Y center of the billboard screen */
  y: number;
  /** World Z center of the billboard screen */
  z: number;
  /** Screen width in meters */
  width: number;
  /** Screen height in meters */
  height: number;
  /** Rotation around Y in radians (0 = faces +Z, Math.PI = faces -Z, +PI/2 = faces +X, -PI/2 = faces -X) */
  rotY: number;
  /** Independent animation channel index (0..5) */
  channel: number;
}

export const BILLBOARD_CHANNEL_COUNT = 6;

/**
 * Curated skyscraper & mid-rise facade billboard coordinates aligned strictly flush
 * to the exterior curtain-wall faces of real buildings in skyscrapers.ts.
 */
const BILLBOARD_PLACEMENTS: DigitalBillboardPlacement[] = [
  // Block 1 North-Center: Skybridge Complex (24, -96) West & East Towers South face (z = -90.54)
  { x: 14.51, y: 34.0, z: -90.18, width: 8.6, height: 17.5, rotY: 0, channel: 0 },
  { x: 33.49, y: 21.5, z: -90.18, width: 8.8, height: 9.6, rotY: 0, channel: 1 },
  // Block 1 North-Center: Modern Crown Tower (0, -120) South face (z = -113.6)
  { x: 0.0, y: 38.0, z: -113.22, width: 10.6, height: 12.6, rotY: 0, channel: 2 },
  // Block 1 North-Center: Stepped Deco Tower (-44, -118) South face (z = -111.25)
  { x: -44.0, y: 22.5, z: -110.88, width: 10.6, height: 11.0, rotY: 0, channel: 3 },
  // Block 1 North-Center: Mid-Rise Stepped Office (-46, -94) South face (z = -88.5)
  { x: -46.0, y: 15.2, z: -88.14, width: 9.2, height: 7.2, rotY: 0, channel: 4 },
  // Block 1 North-Center: Mid-Rise Commercial (0, -92) South face (z = -87.0)
  { x: 0.0, y: 15.5, z: -86.64, width: 8.6, height: 6.2, rotY: 0, channel: 5 },

  // Block 2 NW Corner: Stepped Deco Tower (-91, -91) South & East corner faces
  { x: -91.0, y: 23.5, z: -83.62, width: 10.8, height: 11.4, rotY: 0, channel: 1 },
  { x: -83.12, y: 24.0, z: -91.0, width: 10.2, height: 11.4, rotY: Math.PI / 2, channel: 5 },

  // Block 3 NE Corner: Stepped Deco Tower (119, -92) South face (z = -85.4)
  { x: 119.0, y: 22.5, z: -85.02, width: 10.2, height: 10.4, rotY: 0, channel: 0 },

  // Block 4 West-Center: Stepped Deco Tower (-91, 42) East face facing Monas (x = -83.75)
  { x: -83.38, y: 22.8, z: 42.0, width: 9.6, height: 15.6, rotY: Math.PI / 2, channel: 2 },
  // Block 4 West-Center: Mid-Rise Stepped Office (-91, 16) East face (x = -84.75)
  { x: -84.38, y: 14.0, z: 16.0, width: 8.8, height: 7.2, rotY: Math.PI / 2, channel: 3 },

  // Block 5 East-Center: Stepped Deco Tower (91, -42) West & South faces
  { x: 83.12, y: 25.0, z: -42.0, width: 10.0, height: 16.0, rotY: -Math.PI / 2, channel: 4 },
  { x: 91.0, y: 21.0, z: -34.62, width: 10.4, height: 9.2, rotY: 0, channel: 0 },
  // Block 5 East-Center: Modern Crown Tower (91, -14, rotY=-PI/2) West face facing Monas (x = 84.5)
  { x: 84.12, y: 30.0, z: -14.0, width: 10.2, height: 17.6, rotY: -Math.PI / 2, channel: 1 },

  // Block 6 SW Inner: Modern Crown Tower (-46, 92) North & East faces
  { x: -46.0, y: 23.0, z: 85.42, width: 10.0, height: 12.2, rotY: Math.PI, channel: 5 },
  { x: -38.72, y: 20.0, z: 92.0, width: 8.8, height: 10.6, rotY: Math.PI / 2, channel: 3 },
  // Block 6 SW Inner: Mid-Rise Stepped Office (-22, 92) East face along Thamrin Blvd (x = -15.9)
  { x: -15.54, y: 14.2, z: 92.0, width: 8.4, height: 7.2, rotY: Math.PI / 2, channel: 2 },

  // Block 7 SE Inner: Mid-Rise Commercial (22, 92) West face along Thamrin Blvd (x = 16.0)
  { x: 15.64, y: 13.8, z: 92.0, width: 8.2, height: 6.6, rotY: -Math.PI / 2, channel: 4 },

  // Block 8 SW Corner: Stepped Deco Tower (-91, 91) North face (z = 84.25)
  { x: -91.0, y: 22.0, z: 83.88, width: 10.4, height: 10.8, rotY: Math.PI, channel: 0 },
];

function mergeGeoms(parts: THREE.BufferGeometry[]): THREE.BufferGeometry {
  const nonIndexed: THREE.BufferGeometry[] = [];
  let totalVerts = 0;

  for (let i = 0; i < parts.length; i++) {
    const raw = parts[i];
    const g = raw.index ? raw.toNonIndexed() : raw.clone();
    if (!g.attributes.normal) g.computeVertexNormals();
    if (!g.attributes.uv) {
      g.setAttribute(
        'uv',
        new THREE.Float32BufferAttribute(new Float32Array(g.attributes.position.count * 2), 2)
      );
    }
    totalVerts += g.attributes.position.count;
    nonIndexed.push(g);
    raw.dispose();
  }

  const posArr = new Float32Array(totalVerts * 3);
  const normArr = new Float32Array(totalVerts * 3);
  const uvArr = new Float32Array(totalVerts * 2);

  let offset = 0;
  for (let i = 0; i < nonIndexed.length; i++) {
    const g = nonIndexed[i];
    const p = g.attributes.position;
    const n = g.attributes.normal;
    const u = g.attributes.uv;
    for (let k = 0; k < p.count; k++) {
      const i3 = (offset + k) * 3;
      const i2 = (offset + k) * 2;
      posArr[i3] = p.getX(k);
      posArr[i3 + 1] = p.getY(k);
      posArr[i3 + 2] = p.getZ(k);
      normArr[i3] = n.getX(k);
      normArr[i3 + 1] = n.getY(k);
      normArr[i3 + 2] = n.getZ(k);
      uvArr[i2] = u.getX(k);
      uvArr[i2 + 1] = u.getY(k);
    }
    offset += p.count;
    g.dispose();
  }

  const out = new THREE.BufferGeometry();
  out.setAttribute('position', new THREE.Float32BufferAttribute(posArr, 3));
  out.setAttribute('normal', new THREE.Float32BufferAttribute(normArr, 3));
  out.setAttribute('uv', new THREE.Float32BufferAttribute(uvArr, 2));
  out.computeBoundingBox();
  out.computeBoundingSphere();
  return out;
}

/**
 * Builds the canonical architectural steel billboard frame & 6-channel LED screen BufferGeometry kit.
 * Shared identically by scripts/compress-models.ts (Meshopt GLB) and runtime fallback.
 */
export function createDigitalBillboardGeometryKit(): Record<string, THREE.BufferGeometry> {
  const frameParts: THREE.BufferGeometry[] = [];
  const channelScreens: THREE.BufferGeometry[][] = Array.from(
    { length: BILLBOARD_CHANNEL_COUNT },
    () => []
  );

  const mat4 = new THREE.Matrix4();
  const quat = new THREE.Quaternion();
  const pos = new THREE.Vector3();
  const scale = new THREE.Vector3(1, 1, 1);
  const yAxis = new THREE.Vector3(0, 1, 0);

  for (const b of BILLBOARD_PLACEMENTS) {
    pos.set(b.x, b.y, b.z);
    quat.setFromAxisAngle(yAxis, b.rotY);
    mat4.compose(pos, quat, scale);

    // 1. LED Display Screen Plane (clean [0..1] UVs for Meshopt quantization + crisp shader sampling)
    const screenGeo = new THREE.PlaneGeometry(b.width, b.height, 1, 1);
    screenGeo.translate(0, 0, 0.24);
    screenGeo.applyMatrix4(mat4);
    channelScreens[b.channel % BILLBOARD_CHANNEL_COUNT].push(screenGeo);

    // 2. Architectural Steel Housing Backplate & Bezel Perimeter Frame
    const bezelT = 0.28;
    const housingDepth = 0.42;

    const backPlate = new THREE.BoxGeometry(b.width + bezelT * 2, b.height + bezelT * 2, housingDepth);
    backPlate.translate(0, 0, 0.0);
    backPlate.applyMatrix4(mat4);
    frameParts.push(backPlate);

    // Protruding top, bottom, left, right frame rails framing the glowing LED surface
    const topRail = new THREE.BoxGeometry(b.width + bezelT * 2.2, bezelT, 0.16);
    topRail.translate(0, b.height * 0.5 + bezelT * 0.5, 0.23);
    topRail.applyMatrix4(mat4);
    frameParts.push(topRail);

    const botRail = new THREE.BoxGeometry(b.width + bezelT * 2.2, bezelT, 0.16);
    botRail.translate(0, -b.height * 0.5 - bezelT * 0.5, 0.23);
    botRail.applyMatrix4(mat4);
    frameParts.push(botRail);

    const leftRail = new THREE.BoxGeometry(bezelT, b.height, 0.16);
    leftRail.translate(-b.width * 0.5 - bezelT * 0.5, 0, 0.23);
    leftRail.applyMatrix4(mat4);
    frameParts.push(leftRail);

    const rightRail = new THREE.BoxGeometry(bezelT, b.height, 0.16);
    rightRail.translate(b.width * 0.5 + bezelT * 0.5, 0, 0.23);
    rightRail.applyMatrix4(mat4);
    frameParts.push(rightRail);

    // 4 Rear Structural Mounting Struts anchoring housing cleanly into the building facade
    const strutOffX = b.width * 0.34;
    const strutOffY = b.height * 0.34;
    const struts: Array<[number, number]> = [
      [-strutOffX, strutOffY],
      [strutOffX, strutOffY],
      [-strutOffX, -strutOffY],
      [strutOffX, -strutOffY],
    ];
    for (const [sx, sy] of struts) {
      const strut = new THREE.BoxGeometry(0.24, 0.24, 0.52);
      strut.translate(sx, sy, -0.32);
      strut.applyMatrix4(mat4);
      frameParts.push(strut);
    }
  }

  const kit: Record<string, THREE.BufferGeometry> = {
    billboardFrames: mergeGeoms(frameParts),
  };

  for (let ch = 0; ch < BILLBOARD_CHANNEL_COUNT; ch++) {
    if (channelScreens[ch].length > 0) {
      kit[`billboardScreen_${ch}`] = mergeGeoms(channelScreens[ch]);
    }
  }

  return kit;
}

/**
 * Generates a high-contrast 1536x1024 (3x2 grid) procedural city advertisement & brand campaign
 * texture atlas via HTML5 2D Canvas. Zero external files, crisp vector typography & iconography.
 */
function createCityAdAtlasTexture(maxAnisotropy: number): THREE.CanvasTexture {
  const tileW = 512;
  const tileH = 512;
  const cols = 3;
  const rows = 2;

  const canvas = document.createElement('canvas');
  canvas.width = tileW * cols;
  canvas.height = tileH * rows;
  const ctx = canvas.getContext('2d')!;

  const drawTile = (col: number, row: number, render: (c: CanvasRenderingContext2D) => void) => {
    ctx.save();
    ctx.beginPath();
    ctx.rect(col * tileW, row * tileH, tileW, tileH);
    ctx.clip();
    ctx.translate(col * tileW, row * tileH);
    render(ctx);
    ctx.restore();
  };

  // SLIDE 0: MERIDIAN METRO — Editorial Gold & Midnight Architectural Skyline Ad
  drawTile(0, 0, (c) => {
    const grad = c.createLinearGradient(0, 0, 512, 512);
    grad.addColorStop(0, '#09152b');
    grad.addColorStop(0.6, '#10254a');
    grad.addColorStop(1, '#1c3b68');
    c.fillStyle = grad;
    c.fillRect(0, 0, 512, 512);

    // Golden architectural sunburst arcs
    c.strokeStyle = 'rgba(246, 198, 92, 0.26)';
    c.lineWidth = 4;
    for (let r = 90; r <= 300; r += 45) {
      c.beginPath();
      c.arc(256, 360, r, Math.PI, Math.PI * 2);
      c.stroke();
    }

    // Bold golden Monas-inspired spire silhouette
    c.fillStyle = '#f5c354';
    c.beginPath();
    c.moveTo(246, 355);
    c.lineTo(256, 178);
    c.lineTo(266, 355);
    c.closePath();
    c.fill();
    c.fillRect(216, 342, 80, 14);
    c.fillRect(160, 356, 192, 10);

    // Side city bars
    c.fillStyle = 'rgba(130, 186, 255, 0.28)';
    [
      [48, 260, 38, 106],
      [96, 225, 44, 141],
      [372, 232, 42, 134],
      [424, 272, 36, 94],
    ].forEach(([bx, by, bw, bh]) => c.fillRect(bx, by, bw, bh));

    c.fillStyle = '#f5c354';
    c.font = 'bold 20px sans-serif';
    c.textAlign = 'center';
    c.fillText('CENTRAL SKYLINE EXPRESS', 256, 72);

    c.fillStyle = '#ffffff';
    c.font = '900 54px sans-serif';
    c.fillText('MERIDIAN', 256, 134);

    c.fillStyle = '#9ec7ff';
    c.font = 'bold 22px sans-serif';
    c.fillText('THAMRIN  •  MERDEKA  •  BAYFRONT', 256, 426);

    c.fillStyle = '#f5c354';
    c.fillRect(96, 452, 320, 6);
  });

  // SLIDE 1: NUSANTARA EXCHANGE — Live Financial District Market Board
  drawTile(1, 0, (c) => {
    const grad = c.createLinearGradient(0, 0, 0, 512);
    grad.addColorStop(0, '#071c26');
    grad.addColorStop(1, '#0b2f3f');
    c.fillStyle = grad;
    c.fillRect(0, 0, 512, 512);

    // Technical chart grid
    c.strokeStyle = 'rgba(56, 214, 230, 0.14)';
    c.lineWidth = 2;
    for (let x = 32; x < 512; x += 48) {
      c.beginPath();
      c.moveTo(x, 120);
      c.lineTo(x, 380);
      c.stroke();
    }
    for (let y = 136; y <= 376; y += 48) {
      c.beginPath();
      c.moveTo(32, y);
      c.lineTo(480, y);
      c.stroke();
    }

    // Glowing cyan area chart + candlesticks
    const pts: Array<[number, number]> = [
      [40, 336],
      [104, 312],
      [168, 274],
      [232, 290],
      [296, 224],
      [360, 198],
      [424, 152],
      [472, 136],
    ];
    c.beginPath();
    c.moveTo(pts[0][0], 380);
    pts.forEach(([px, py]) => c.lineTo(px, py));
    c.lineTo(472, 380);
    c.closePath();
    const areaGrad = c.createLinearGradient(0, 136, 0, 380);
    areaGrad.addColorStop(0, 'rgba(34, 240, 210, 0.42)');
    areaGrad.addColorStop(1, 'rgba(34, 240, 210, 0.02)');
    c.fillStyle = areaGrad;
    c.fill();

    c.strokeStyle = '#3ef5d8';
    c.lineWidth = 6;
    c.beginPath();
    pts.forEach(([px, py], idx) => (idx === 0 ? c.moveTo(px, py) : c.lineTo(px, py)));
    c.stroke();

    pts.forEach(([px, py]) => {
      c.fillStyle = '#ffffff';
      c.beginPath();
      c.arc(px, py, 6, 0, Math.PI * 2);
      c.fill();
    });

    c.fillStyle = '#3ef5d8';
    c.font = 'bold 22px sans-serif';
    c.textAlign = 'left';
    c.fillText('IDX METROPOLIS COMPOSITE', 36, 62);
    c.fillStyle = '#ffffff';
    c.font = '900 46px sans-serif';
    c.fillText('7,842.60', 36, 114);
    c.fillStyle = '#47f59c';
    c.font = 'bold 30px sans-serif';
    c.textAlign = 'right';
    c.fillText('+2.48%', 476, 110);

    c.textAlign = 'left';
    c.fillStyle = '#a3dbe8';
    c.font = 'bold 22px sans-serif';
    c.fillText('MERIDIAN CAPITAL  •  ASEAN FINTECH HUB', 36, 434);
  });

  // SLIDE 2: VOLTA E-MOTION — Futuristic Electric Mobility Ad
  drawTile(2, 0, (c) => {
    const grad = c.createLinearGradient(0, 0, 512, 512);
    grad.addColorStop(0, '#07241e');
    grad.addColorStop(0.55, '#0d4a40');
    grad.addColorStop(1, '#12293d');
    c.fillStyle = grad;
    c.fillRect(0, 0, 512, 512);

    // Sweeping luminous energy ribbons
    c.strokeStyle = '#4bffc8';
    c.lineWidth = 10;
    c.beginPath();
    c.moveTo(-20, 320);
    c.bezierCurveTo(140, 210, 340, 390, 532, 230);
    c.stroke();

    c.strokeStyle = 'rgba(255, 255, 255, 0.55)';
    c.lineWidth = 4;
    c.beginPath();
    c.moveTo(-20, 344);
    c.bezierCurveTo(160, 240, 320, 412, 532, 258);
    c.stroke();

    // Stylized aerodynamic EV silhouette
    c.fillStyle = '#e8fff7';
    c.beginPath();
    c.moveTo(86, 336);
    c.lineTo(138, 286);
    c.lineTo(290, 266);
    c.lineTo(394, 294);
    c.lineTo(430, 336);
    c.closePath();
    c.fill();
    c.fillStyle = '#092b28';
    c.beginPath();
    c.arc(160, 340, 28, 0, Math.PI * 2);
    c.arc(360, 340, 28, 0, Math.PI * 2);
    c.fill();
    c.strokeStyle = '#4bffc8';
    c.lineWidth = 5;
    c.stroke();

    c.fillStyle = '#ffffff';
    c.font = '900 56px sans-serif';
    c.textAlign = 'center';
    c.fillText('VOLTA GT', 256, 128);
    c.fillStyle = '#4bffc8';
    c.font = 'bold 24px sans-serif';
    c.fillText('ZERO EMISSION  •  720 KM RANGE', 256, 174);
    c.fillStyle = '#c8f7ea';
    c.font = 'bold 22px sans-serif';
    c.fillText('THE NEW ELECTRIC SILENCE', 256, 434);
  });

  // SLIDE 3: JAKARTA ART BIENNALE — Bold Kinetic Crimson / Amber Modernist Poster
  drawTile(0, 1, (c) => {
    const grad = c.createLinearGradient(0, 0, 512, 512);
    grad.addColorStop(0, '#36091e');
    grad.addColorStop(0.5, '#7a1230');
    grad.addColorStop(1, '#c94322');
    c.fillStyle = grad;
    c.fillRect(0, 0, 512, 512);

    // Bold Bauhaus concentric circles & diagonal bar
    c.fillStyle = '#ffbe3d';
    c.beginPath();
    c.arc(330, 225, 138, 0, Math.PI * 2);
    c.fill();

    c.fillStyle = '#1b0714';
    c.beginPath();
    c.arc(330, 225, 84, 0, Math.PI * 2);
    c.fill();

    c.fillStyle = '#ff4d6d';
    c.beginPath();
    c.arc(330, 225, 38, 0, Math.PI * 2);
    c.fill();

    c.fillStyle = '#ffffff';
    c.fillRect(42, 62, 16, 310);

    c.textAlign = 'left';
    c.fillStyle = '#ffffff';
    c.font = '900 48px sans-serif';
    c.fillText('KINETIC', 78, 136);
    c.fillText('PRISM', 78, 192);
    c.fillStyle = '#ffdf7e';
    c.font = 'bold 24px sans-serif';
    c.fillText('CONTEMPORARY DESIGN', 78, 240);
    c.fillText('BIENNALE  •  HALL A', 78, 274);

    c.fillStyle = '#ffffff';
    c.font = 'bold 24px sans-serif';
    c.fillText('NOW OPEN AT MERDEKA SQUARE', 42, 438);
  });

  // SLIDE 4: KOPPI ARCHIPELAGO — Warm Luxury Espresso & Roastery Brand
  drawTile(1, 1, (c) => {
    const grad = c.createLinearGradient(0, 0, 512, 512);
    grad.addColorStop(0, '#2a160c');
    grad.addColorStop(0.55, '#592e17');
    grad.addColorStop(1, '#9c5227');
    c.fillStyle = grad;
    c.fillRect(0, 0, 512, 512);

    // Warm cream frame
    c.strokeStyle = '#f5dfb8';
    c.lineWidth = 6;
    c.strokeRect(28, 28, 456, 456);

    // Stylized rising aroma arcs & coffee cup emblem
    c.strokeStyle = '#f8ca7a';
    c.lineWidth = 8;
    c.lineCap = 'round';
    for (let s = -1; s <= 1; s++) {
      c.beginPath();
      c.moveTo(256 + s * 34, 218);
      c.quadraticCurveTo(256 + s * 34 - 16, 182, 256 + s * 34 + 6, 152);
      c.stroke();
    }

    c.fillStyle = '#f5dfb8';
    c.beginPath();
    c.roundRect(184, 232, 144, 92, [8, 8, 48, 48]);
    c.fill();
    c.strokeStyle = '#f5dfb8';
    c.lineWidth = 12;
    c.beginPath();
    c.arc(334, 272, 24, -Math.PI * 0.45, Math.PI * 0.45);
    c.stroke();
    c.fillRect(156, 336, 200, 12);

    c.textAlign = 'center';
    c.fillStyle = '#f8ca7a';
    c.font = 'bold 22px sans-serif';
    c.fillText('SINGLE ORIGIN  •  GAYO & TORAJA', 256, 98);
    c.fillStyle = '#ffffff';
    c.font = '900 44px sans-serif';
    c.fillText('ARCHIPELAGO', 256, 408);
    c.fillStyle = '#f5dfb8';
    c.font = 'bold 20px sans-serif';
    c.fillText('ARTISAN ROASTERY', 256, 444);
  });

  // SLIDE 5: AETHER CLOUD — Electric Violet & Cyan Futuristic Tech Mesh
  drawTile(2, 1, (c) => {
    const grad = c.createLinearGradient(0, 0, 512, 512);
    grad.addColorStop(0, '#100a38');
    grad.addColorStop(0.5, '#2b1570');
    grad.addColorStop(1, '#123d7a');
    c.fillStyle = grad;
    c.fillRect(0, 0, 512, 512);

    // Geometric glowing hexagon emblem
    c.strokeStyle = '#62d4ff';
    c.lineWidth = 6;
    for (const r of [118, 84, 50]) {
      c.beginPath();
      for (let k = 0; k < 6; k++) {
        const a = (k / 6) * Math.PI * 2 - Math.PI / 6;
        const px = 256 + Math.cos(a) * r;
        const py = 236 + Math.sin(a) * r;
        if (k === 0) c.moveTo(px, py);
        else c.lineTo(px, py);
      }
      c.closePath();
      c.stroke();
    }

    c.fillStyle = '#e056ff';
    c.beginPath();
    c.arc(256, 236, 22, 0, Math.PI * 2);
    c.fill();

    c.textAlign = 'center';
    c.fillStyle = '#62d4ff';
    c.font = 'bold 22px sans-serif';
    c.fillText('NEXT-GEN DIGITAL INFRASTRUCTURE', 256, 74);

    c.fillStyle = '#ffffff';
    c.font = '900 50px sans-serif';
    c.fillText('AETHER OS', 256, 412);
    c.fillStyle = '#b4c6ff';
    c.font = 'bold 20px sans-serif';
    c.fillText('CONNECTED METROPOLIS NETWORK', 256, 448);
  });

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = maxAnisotropy;
  tex.wrapS = THREE.ClampToEdgeWrapping;
  tex.wrapT = THREE.ClampToEdgeWrapping;
  tex.needsUpdate = true;
  return tex;
}

const BILLBOARD_VERTEX_SHADER = /* glsl */ `
  varying vec2 vUv;
  varying vec3 vWorldPos;
  varying vec3 vWorldNormal;

  void main() {
    vUv = uv;
    vec4 wp = modelMatrix * vec4(position, 1.0);
    vWorldPos = wp.xyz;
    vWorldNormal = normalize(mat3(modelMatrix) * normal);
    gl_Position = projectionMatrix * viewMatrix * wp;
  }
`;

const BILLBOARD_FRAGMENT_SHADER = /* glsl */ `
  uniform sampler2D uAdAtlas;
  uniform float uTime;
  uniform float uChannel;
  uniform float uNightFactor;
  uniform float uRainWetness;
  uniform vec3 uFogColor;
  uniform float uFogDensity;
  uniform float uFogHeightDensity;
  uniform float uFogHeightFalloff;

  varying vec2 vUv;
  varying vec3 vWorldPos;
  varying vec3 vWorldNormal;

  vec3 sampleAdSlide(float slideIdx, vec2 uv) {
    float idx = mod(floor(slideIdx + 0.5), 6.0);
    float col = mod(idx, 3.0);
    float row = floor(idx / 3.0);
    // Canvas row 0 is at the top of the image (WebGL v = 0.5..1.0)
    vec2 tileUv = vec2(
      (col + clamp(uv.x, 0.01, 0.99)) / 3.0,
      ((1.0 - row) + clamp(uv.y, 0.01, 0.99)) / 2.0
    );
    return texture2D(uAdAtlas, tileUv).rgb;
  }

  // Live procedural kinetic abstract pattern generator (4 distinct animated modes)
  vec3 evalKineticAbstract(float modeIdx, vec2 uv, float t) {
    float m = mod(floor(modeIdx + 0.5), 4.0);
    vec2 p = uv * 2.0 - 1.0;

    if (m < 0.5) {
      // Mode 0: Liquid Aurora Plasma Ribbons
      float w1 = sin(p.x * 3.4 + t * 1.4 + sin(p.y * 2.6 - t * 0.9));
      float w2 = cos(p.y * 4.2 - t * 1.1 + sin(p.x * 2.8 + t * 0.7));
      float band = 0.5 + 0.5 * sin((w1 + w2) * 2.2 + t * 0.8);
      vec3 cA = vec3(0.04, 0.14, 0.36);
      vec3 cB = vec3(0.08, 0.85, 0.92);
      vec3 cC = vec3(0.96, 0.28, 0.58);
      vec3 col = mix(cA, cB, smoothstep(0.15, 0.72, band));
      col = mix(col, cC, smoothstep(0.68, 0.98, band) * 0.85);
      float lines = smoothstep(0.92, 0.99, abs(sin((p.y + w1 * 0.22) * 14.0 - t * 2.2)));
      return col + vec3(0.9, 0.98, 1.0) * lines * 0.55;
    } else if (m < 1.5) {
      // Mode 1: Pulsing Urban Spectrum Equalizer Bars
      float cols = 12.0;
      float colId = floor(uv.x * cols);
      float colFrac = fract(uv.x * cols);
      float barH = 0.22 + 0.68 * (0.5 + 0.5 * sin(colId * 0.95 + t * 2.6) * cos(colId * 0.42 - t * 1.45));
      float inBar = step(uv.y, barH) * smoothstep(0.08, 0.16, colFrac) * smoothstep(0.92, 0.84, colFrac);
      float segMask = smoothstep(0.12, 0.22, fract(uv.y * 18.0));
      vec3 barCol = mix(vec3(0.05, 0.72, 0.95), vec3(1.0, 0.72, 0.18), uv.y);
      barCol = mix(barCol, vec3(1.0, 0.22, 0.45), smoothstep(0.68, 0.95, uv.y));
      vec3 bg = vec3(0.04, 0.06, 0.14) + vec3(0.02, 0.05, 0.12) * (1.0 - uv.y);
      return bg + barCol * inBar * segMask * 1.15;
    } else if (m < 2.5) {
      // Mode 2: Concentric Neon Architectural Pulse Rings
      float d = length(p * vec2(1.0, 1.15));
      float rings = 0.5 + 0.5 * sin(d * 18.0 - t * 3.2);
      float angle = atan(p.y, p.x);
      float rays = 0.5 + 0.5 * sin(angle * 6.0 + t * 1.2);
      vec3 c1 = vec3(0.06, 0.05, 0.20);
      vec3 c2 = vec3(0.98, 0.56, 0.14);
      vec3 c3 = vec3(0.28, 0.86, 1.0);
      vec3 col = mix(c1, c2, smoothstep(0.45, 0.92, rings) * (0.55 + 0.45 * rays));
      col += c3 * smoothstep(0.86, 0.99, rings) * 0.65;
      return col;
    } else {
      // Mode 3: Scrolling Kinetic Geometric Chevrons
      float chev = abs(p.x) * 4.5 - uv.y * 5.5 + t * 1.85;
      float stripe = smoothstep(0.35, 0.65, fract(chev));
      float accent = smoothstep(0.82, 0.96, fract(chev * 0.5 + 0.2));
      vec3 bg = vec3(0.05, 0.12, 0.18);
      vec3 cMain = mix(vec3(0.06, 0.82, 0.64), vec3(0.38, 0.46, 1.0), 0.5 + 0.5 * sin(t * 0.6 + uv.y * 3.0));
      return mix(bg, cMain, stripe * 0.85) + vec3(1.0, 0.92, 0.72) * accent * 0.6;
    }
  }

  vec3 evalProgram(float progIdx, vec2 uv, float t) {
    // 10-slot playlist per screen: alternates rich simulated city ads with kinetic abstract motion
    float slot = mod(floor(progIdx + 0.5), 10.0);
    if (slot < 1.0) return sampleAdSlide(0.0, uv);
    if (slot < 2.0) return evalKineticAbstract(0.0, uv, t);
    if (slot < 3.0) return sampleAdSlide(1.0, uv);
    if (slot < 4.0) return sampleAdSlide(2.0, uv);
    if (slot < 5.0) return evalKineticAbstract(1.0, uv, t);
    if (slot < 6.0) return sampleAdSlide(3.0, uv);
    if (slot < 7.0) return evalKineticAbstract(2.0, uv, t);
    if (slot < 8.0) return sampleAdSlide(4.0, uv);
    if (slot < 9.0) return sampleAdSlide(5.0, uv);
    return evalKineticAbstract(3.0, uv, t);
  }

  void main() {
    float cycleDuration = 8.5 + mod(uChannel * 1.7, 3.5);
    float localTime = uTime + uChannel * 13.7;
    float progFloat = localTime / cycleDuration;
    float currProg = floor(progFloat);
    float progFrac = fract(progFloat);

    // Smooth diagonal wipe + crossfade during the final 10% of each cycle
    float wipeCoord = (vUv.x * 0.65 + (1.0 - vUv.y) * 0.35);
    float transProgress = smoothstep(0.88, 0.99, progFrac);
    float blendMask = smoothstep(transProgress * 1.35 - 0.35, transProgress * 1.35, wipeCoord);
    float nextWeight = (1.0 - blendMask) * step(0.88, progFrac);

    vec3 colCurr = evalProgram(currProg + uChannel * 2.0, vUv, localTime);
    vec3 colNext = evalProgram(currProg + 1.0 + uChannel * 2.0, vUv, localTime);
    vec3 screenCol = mix(colCurr, colNext, nextWeight);

    // Subtle animated bottom news/ticker bar across the lower 7% of the screen
    float tickerBand = 1.0 - smoothstep(0.068, 0.076, vUv.y);
    float tickerBlocks = step(0.18, fract(vUv.x * 16.0 + localTime * 1.45))
      * step(0.25, fract(vUv.x * 3.8 + localTime * 0.35));
    vec3 tickerCol = mix(vec3(0.03, 0.05, 0.11), vec3(0.95, 0.82, 0.36), tickerBlocks * step(0.02, vUv.y) * step(vUv.y, 0.052));
    screenCol = mix(screenCol, tickerCol, tickerBand * 0.88);

    // Travelling subtle luminous light sweep across the display surface
    float sweepPos = fract(localTime * 0.16);
    float sweep = exp(-pow((vUv.x * 0.8 + vUv.y * 0.2 - sweepPos) * 10.5, 2.0));
    screenCol += vec3(0.16, 0.20, 0.26) * sweep;

    // Crisp LED dot-pitch pixel grid (fades smoothly at distance to avoid moire)
    float camDist = length(cameraPosition - vWorldPos);
    float ledDetail = 1.0 - smoothstep(32.0, 125.0, camDist);
    vec2 ledGrid = abs(sin(vUv * vec2(150.0, 150.0) * 3.14159));
    float ledMask = mix(1.0, 0.78 + 0.22 * (ledGrid.x * ledGrid.y), ledDetail);
    screenCol *= ledMask;

    // Slight dark bezel vignette along the very edge of the screen
    vec2 edge = min(vUv, 1.0 - vUv);
    float frameVig = smoothstep(0.0, 0.028, min(edge.x, edge.y));
    screenCol *= (0.45 + 0.55 * frameVig);

    // Calibrated day/night HDR luminance: clear & matte-bright by day, radiant neon at night
    // without blowing out legibility under ACES Filmic + pmndrs Bloom
    float luminanceGain = mix(0.92, 1.42, uNightFactor);
    screenCol *= luminanceGain;

    // Subtle specular wet glass sheen when raining
    if (uRainWetness > 0.02) {
      vec3 viewDir = normalize(cameraPosition - vWorldPos);
      float ndv = clamp(dot(normalize(vWorldNormal), viewDir), 0.0, 1.0);
      float wetSheen = pow(max(0.0001, 1.0 - ndv), 2.5) * uRainWetness * 0.22;
      screenCol += vec3(0.35, 0.48, 0.65) * wetSheen;
    }

    // Match scene-wide exponential distance + altitude haze fog seamlessly
    float distFog = 1.0 - exp(-uFogDensity * uFogDensity * camDist * camDist);
    float altFactor = exp(-max(0.0, vWorldPos.y) * uFogHeightFalloff);
    float heightFog = 1.0 - exp(-uFogHeightDensity * camDist * altFactor);
    float fogAmount = clamp(distFog + heightFog * (1.0 - distFog) * 0.75, 0.0, 0.94);

    vec3 finalCol = mix(screenCol, uFogColor, fogAmount);
    gl_FragColor = vec4(finalCol, 1.0);
  }
`;

export interface DigitalBillboardsBundle {
  group: THREE.Group;
  dispose: () => void;
}

/**
 * Mounts animated digital LED billboards onto selected skyscraper facades using
 * Meshopt-compressed .glb geometries (with procedural fallback).
 */
export function createDigitalBillboards(
  mats: MaterialLibrary,
  sharedUniforms: SharedAtmosphereUniforms,
  renderer: THREE.WebGLRenderer,
  preloadedGeometries?: Record<string, THREE.BufferGeometry>
): DigitalBillboardsBundle {
  const group = new THREE.Group();
  group.name = 'SkyscraperDigitalBillboards';

  const ownedGeoms: THREE.BufferGeometry[] = [];
  const localMats: THREE.Material[] = [];

  const fallbackKit = preloadedGeometries ? null : createDigitalBillboardGeometryKit();
  if (fallbackKit) {
    Object.values(fallbackKit).forEach((g) => ownedGeoms.push(g));
  }
  const getGeo = (key: string): THREE.BufferGeometry | undefined =>
    preloadedGeometries?.[key] ?? fallbackKit?.[key];

  // 1. Dark architectural steel billboard frames & struts
  const framesGeo = getGeo('billboardFrames');
  if (framesGeo) {
    const framesMesh = new THREE.Mesh(framesGeo, mats.steelDark);
    framesMesh.name = 'BillboardSteelFrames';
    framesMesh.castShadow = true;
    framesMesh.receiveShadow = true;
    group.add(framesMesh);
  }

  // 2. Shared procedural city advertisement atlas texture
  const maxAniso = Math.min(8, renderer.capabilities.getMaxAnisotropy());
  const adAtlas = createCityAdAtlasTexture(maxAniso);

  // 3. Six independently phased animated LED screen channels
  for (let ch = 0; ch < BILLBOARD_CHANNEL_COUNT; ch++) {
    const screenGeo = getGeo(`billboardScreen_${ch}`);
    if (!screenGeo) continue;

    const screenMat = new THREE.ShaderMaterial({
      uniforms: {
        uAdAtlas: { value: adAtlas },
        uTime: sharedUniforms.uTime,
        uChannel: { value: ch },
        uNightFactor: sharedUniforms.uNightFactor,
        uRainWetness: sharedUniforms.uRainWetness,
        uFogColor: sharedUniforms.uFogColor,
        uFogDensity: sharedUniforms.uFogDensity,
        uFogHeightDensity: sharedUniforms.uFogHeightDensity,
        uFogHeightFalloff: sharedUniforms.uFogHeightFalloff,
      },
      vertexShader: BILLBOARD_VERTEX_SHADER,
      fragmentShader: BILLBOARD_FRAGMENT_SHADER,
      toneMapped: true,
    });
    localMats.push(screenMat);

    const screenMesh = new THREE.Mesh(screenGeo, screenMat);
    screenMesh.name = `BillboardScreenChannel_${ch}`;
    // Mark so scene-wide cloudShadow/fog patchers leave our self-luminous LED shader untouched
    screenMesh.userData.skipCloudShadows = true;
    screenMesh.userData.skipAtmosphericFog = true;
    group.add(screenMesh);
  }

  return {
    group,
    dispose: () => {
      adAtlas.dispose();
      localMats.forEach((m) => m.dispose());
      ownedGeoms.forEach((g) => g.dispose());
    },
  };
}
