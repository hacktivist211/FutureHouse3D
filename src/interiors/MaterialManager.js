import * as THREE from 'three';

let _activeTexScale = 1.0;

function makeCanvas(size, drawFn, allowScale = true) {
  const scaled = allowScale && _activeTexScale < 1
    ? Math.max(64, Math.round((size * _activeTexScale) / 16) * 16)
    : size;
  const canvas = document.createElement('canvas');
  canvas.width = scaled;
  canvas.height = scaled;
  const ctx = canvas.getContext('2d');
  drawFn(ctx, scaled);
  return canvas;
}

function toTexture(canvas, repeatX = 1, repeatY = 1, srgb = true, anisotropy = 8) {
  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(repeatX, repeatY);
  tex.colorSpace = srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace;
  tex.anisotropy = anisotropy;
  tex.generateMipmaps = true;
  tex.minFilter = THREE.LinearMipmapLinearFilter;
  tex.magFilter = THREE.LinearFilter;
  return tex;
}

function hash2(x, y) {
  const n = Math.sin(x * 127.1 + y * 311.7) * 43758.5453123;
  return n - Math.floor(n);
}

/**
 * Reusable PBR Material Library with paired Albedo (sRGB), Roughness (Linear/NoColorSpace),
 * Bump/Relief maps, floor contact shadow decals, and distinct tonal separation across
 * walls, marble, upholstery, pillows, beds, cabinetry, wood, granite, and brushed metals.
 */
export class MaterialManager {
  constructor({ texScale = 1.0, anisotropy = 8 } = {}) {
    this.textures = [];
    this._pendingTexturePromises = [];
    this.materials = {};
    this.texScale = texScale;
    this.anisotropy = anisotropy;
    this._disposed = false;
    this.windUniform = { value: 0 };
    _activeTexScale = texScale;
    this._initMaterials();
    _activeTexScale = 1.0;
    this.setAnisotropy(anisotropy);
  }

  setAnisotropy(anisotropy) {
    this.anisotropy = anisotropy;
    for (const tex of this.textures) {
      if (tex && tex.anisotropy !== anisotropy) {
        tex.anisotropy = anisotropy;
        tex.needsUpdate = true;
      }
    }
  }

  tickWind(dt) {
    this.windUniform.value += dt;
  }

  _applyWindShader(mat, { amp = 0.045, speed = 1.45, anchorBase = false, heightSpan = 0.5 } = {}) {
    const uTime = this.windUniform;
    mat.customProgramCacheKey = () => `wind_${amp}_${speed}_${anchorBase ? 1 : 0}_${heightSpan}`;
    mat.onBeforeCompile = (shader) => {
      shader.uniforms.uWindTime = uTime;
      shader.vertexShader = shader.vertexShader.replace(
        '#include <common>',
        `#include <common>
        uniform float uWindTime;`
      );
      const weightExpr = anchorBase
        ? `clamp((position.y + 0.02) / ${heightSpan.toFixed(3)}, 0.0, 1.0)`
        : `0.65 + 0.35 * clamp(position.y + 0.5, 0.0, 1.0)`;
      shader.vertexShader = shader.vertexShader.replace(
        '#include <begin_vertex>',
        `#include <begin_vertex>
        vec3 _swayOrigin = vec3(0.0);
        #ifdef USE_INSTANCING
          _swayOrigin = (modelMatrix * instanceMatrix * vec4(0.0, 0.0, 0.0, 1.0)).xyz;
        #else
          _swayOrigin = (modelMatrix * vec4(0.0, 0.0, 0.0, 1.0)).xyz;
        #endif
        float _windPhase = _swayOrigin.x * 0.75 + _swayOrigin.z * 0.55 + position.x * 1.15 + position.z * 0.85;
        float _windWeight = ${weightExpr};
        transformed.x += sin(uWindTime * ${speed.toFixed(3)} + _windPhase) * ${(amp).toFixed(4)} * _windWeight;
        transformed.z += cos(uWindTime * ${(speed * 0.82).toFixed(3)} + _windPhase * 1.27) * ${(amp * 0.65).toFixed(4)} * _windWeight;`
      );
    };
    return mat;
  }

  _track(tex) {
    this.textures.push(tex);
    return tex;
  }

  _initMaterials() {
    // ------------------------------------------------------------------
    // 1. CREAM MARBLE FLOORING & COUNTERTOPS (Refined Satin Finish, Visible Veins)
    // ------------------------------------------------------------------
    const marbleAlbedo = makeCanvas(512, (ctx, s) => {
      ctx.fillStyle = '#ddd0bd';
      ctx.fillRect(0, 0, s, s);
      for (let i = 0; i < 36; i++) {
        const cx = hash2(i, 1) * s;
        const cy = hash2(i, 2) * s;
        const r = 55 + hash2(i, 3) * 110;
        const g = ctx.createRadialGradient(cx, cy, 4, cx, cy, r);
        g.addColorStop(0, i % 2 === 0 ? 'rgba(196,178,154,0.32)' : 'rgba(232,224,210,0.28)');
        g.addColorStop(1, 'rgba(221,208,189,0)');
        ctx.fillStyle = g;
        ctx.fillRect(0, 0, s, s);
      }
      for (let v = 0; v < 13; v++) {
        ctx.strokeStyle = v % 3 === 0 ? 'rgba(162,135,102,0.46)' : 'rgba(138,122,104,0.30)';
        ctx.lineWidth = 0.9 + (v % 3) * 0.65;
        ctx.beginPath();
        let x = 0;
        let y = hash2(v, 9) * s;
        ctx.moveTo(x, y);
        while (x <= s) {
          x += 16;
          y += Math.sin(x * 0.024 + v * 1.9) * 7 + (hash2(x, v) - 0.5) * 6;
          ctx.lineTo(x, y);
        }
        ctx.stroke();
      }
      ctx.strokeStyle = 'rgba(138,124,106,0.40)';
      ctx.lineWidth = 1.8;
      for (let p = 0; p <= s; p += s / 2) {
        ctx.beginPath(); ctx.moveTo(p, 0); ctx.lineTo(p, s); ctx.stroke();
        ctx.beginPath(); ctx.moveTo(0, p); ctx.lineTo(s, p); ctx.stroke();
      }
    });

    const marbleRough = makeCanvas(512, (ctx, s) => {
      // Satin honed marble (~0.36..0.46) instead of blinding mirror glare
      ctx.fillStyle = '#5e5e5e';
      ctx.fillRect(0, 0, s, s);
      for (let i = 0; i < 45; i++) {
        ctx.fillStyle = `rgba(115,115,115,${0.10 + hash2(i, 5) * 0.16})`;
        ctx.beginPath();
        ctx.arc(hash2(i, 1) * s, hash2(i, 2) * s, 25 + hash2(i, 3) * 40, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.strokeStyle = '#c8c8c8';
      ctx.lineWidth = 2.6;
      for (let p = 0; p <= s; p += s / 2) {
        ctx.beginPath(); ctx.moveTo(p, 0); ctx.lineTo(p, s); ctx.stroke();
        ctx.beginPath(); ctx.moveTo(0, p); ctx.lineTo(s, p); ctx.stroke();
      }
    });

    const marbleBump = makeCanvas(512, (ctx, s) => {
      ctx.fillStyle = '#e8e8e8';
      ctx.fillRect(0, 0, s, s);
      ctx.strokeStyle = '#585858';
      ctx.lineWidth = 2.6;
      for (let p = 0; p <= s; p += s / 2) {
        ctx.beginPath(); ctx.moveTo(p, 0); ctx.lineTo(p, s); ctx.stroke();
        ctx.beginPath(); ctx.moveTo(0, p); ctx.lineTo(s, p); ctx.stroke();
      }
    });

    this.materials.marbleCrema = new THREE.MeshStandardMaterial({
      map: this._track(toTexture(marbleAlbedo, 3, 3, true)),
      roughnessMap: this._track(toTexture(marbleRough, 3, 3, false)),
      bumpMap: this._track(toTexture(marbleBump, 3, 3, false)),
      bumpScale: 0.005,
      roughness: 0.92,
      metalness: 0.03,
      envMapIntensity: 0.46
    });

    // Subtle engineered-stone countertop distinct from floor marble
    const counterC = makeCanvas(512, (ctx, s) => {
      ctx.fillStyle = '#e4dcd0';
      ctx.fillRect(0, 0, s, s);
      for (let i = 0; i < 2200; i++) {
        const v = 175 + Math.floor(hash2(i, 3) * 48);
        ctx.fillStyle = `rgba(${v},${v - 8},${v - 18},0.35)`;
        ctx.fillRect(hash2(i, 1) * s, hash2(i, 2) * s, 2, 2);
      }
      for (let v = 0; v < 8; v++) {
        ctx.strokeStyle = 'rgba(170,152,130,0.28)';
        ctx.lineWidth = 0.8;
        ctx.beginPath();
        let x = 0;
        let y = hash2(v, 4) * s;
        ctx.moveTo(x, y);
        while (x <= s) {
          x += 20;
          y += Math.sin(x * 0.02 + v) * 8;
          ctx.lineTo(x, y);
        }
        ctx.stroke();
      }
    });
    this.materials.counterMarble = new THREE.MeshStandardMaterial({
      map: this._track(toTexture(counterC, 1.5, 1.5, true)),
      roughness: 0.28,
      metalness: 0.03,
      envMapIntensity: 0.42
    });

    // ------------------------------------------------------------------
    // 2. DARK MARBLE & SADARAHALLI DARK GRANITE
    // ------------------------------------------------------------------
    const darkMarbleC = makeCanvas(512, (ctx, s) => {
      ctx.fillStyle = '#3c352e';
      ctx.fillRect(0, 0, s, s);
      for (let v = 0; v < 12; v++) {
        ctx.strokeStyle = v % 2 === 0 ? 'rgba(218,194,158,0.36)' : 'rgba(130,115,98,0.24)';
        ctx.lineWidth = 0.8 + (v % 3) * 0.6;
        ctx.beginPath();
        let x = 0;
        let y = hash2(v, 7) * s;
        ctx.moveTo(x, y);
        while (x <= s) {
          x += 18;
          y += Math.cos(x * 0.028 + v * 2.2) * 9 + (hash2(x, v) - 0.5) * 4;
          ctx.lineTo(x, y);
        }
        ctx.stroke();
      }
    });
    this.materials.marbleDark = new THREE.MeshStandardMaterial({
      map: this._track(toTexture(darkMarbleC, 1, 2, true)),
      roughness: 0.28,
      metalness: 0.06,
      envMapIntensity: 0.65
    });

    const graniteC = makeCanvas(256, (ctx, s) => {
      ctx.fillStyle = '#343230';
      ctx.fillRect(0, 0, s, s);
      for (let i = 0; i < 3200; i++) {
        const v = 35 + Math.floor(hash2(i, 5) * 45);
        ctx.fillStyle = `rgb(${v},${v},${v + 2})`;
        ctx.fillRect(hash2(i, 1) * s, hash2(i, 2) * s, 2, 2);
      }
    });
    this.materials.darkGranite = new THREE.MeshStandardMaterial({
      map: this._track(toTexture(graniteC, 2, 2, true)),
      roughness: 0.48,
      metalness: 0.08,
      envMapIntensity: 0.45
    });

    // ------------------------------------------------------------------
    // 3. TRAVERTINE STONE & PORCELAIN TERRACE / BACKSPLASH TILES
    // ------------------------------------------------------------------
    const stoneAlbedo = makeCanvas(512, (ctx, s) => {
      ctx.fillStyle = '#d8cdba';
      ctx.fillRect(0, 0, s, s);
      const rows = 8;
      const rh = s / rows;
      for (let r = 0; r < rows; r++) {
        const offset = (r % 2) * (s / 4);
        for (let c = -1; c < 3; c++) {
          const shade = Math.floor((hash2(r, c) - 0.5) * 16);
          ctx.fillStyle = `rgb(${216 + shade}, ${205 + shade}, ${186 + shade})`;
          ctx.fillRect(c * (s / 2) + offset + 2, r * rh + 2, s / 2 - 4, rh - 4);
          ctx.fillStyle = 'rgba(138,124,104,0.22)';
          for (let p = 0; p < 12; p++) {
            const px = c * (s / 2) + offset + 10 + hash2(r * 13 + p, c) * (s / 2 - 30);
            const py = r * rh + 6 + hash2(c * 17 + p, r) * (rh - 12);
            ctx.fillRect(px, py, 14 + hash2(p, r) * 24, 1.5);
          }
        }
        ctx.fillStyle = 'rgba(118,106,88,0.44)';
        ctx.fillRect(0, r * rh, s, 2.5);
      }
    });

    const stoneBump = makeCanvas(512, (ctx, s) => {
      ctx.fillStyle = '#dcdcdc';
      ctx.fillRect(0, 0, s, s);
      const rows = 8;
      const rh = s / rows;
      for (let r = 0; r < rows; r++) {
        const offset = (r % 2) * (s / 4);
        for (let c = -1; c < 3; c++) {
          const v = 200 + Math.floor((hash2(r, c) - 0.5) * 30);
          ctx.fillStyle = `rgb(${v},${v},${v})`;
          ctx.fillRect(c * (s / 2) + offset + 3, r * rh + 3, s / 2 - 6, rh - 6);
        }
        ctx.fillStyle = '#555555';
        ctx.fillRect(0, r * rh, s, 3);
      }
    });

    this.materials.exteriorStone = new THREE.MeshStandardMaterial({
      map: this._track(toTexture(stoneAlbedo, 2, 2, true)),
      bumpMap: this._track(toTexture(stoneBump, 2, 2, false)),
      bumpScale: 0.018,
      roughness: 0.74,
      metalness: 0.02,
      envMapIntensity: 0.30
    });

    const porcelainC = makeCanvas(256, (ctx, s) => {
      ctx.fillStyle = '#c8bfb2';
      ctx.fillRect(0, 0, s, s);
      const step = 64;
      for (let y = 0; y < s; y += step) {
        for (let x = 0; x < s; x += step) {
          const d = Math.floor((hash2(x, y) - 0.5) * 14);
          ctx.fillStyle = `rgb(${200 + d},${191 + d},${178 + d})`;
          ctx.fillRect(x + 2, y + 2, step - 4, step - 4);
        }
      }
      ctx.strokeStyle = 'rgba(110,102,90,0.45)';
      ctx.lineWidth = 2;
      for (let p = 0; p <= s; p += step) {
        ctx.beginPath(); ctx.moveTo(p, 0); ctx.lineTo(p, s); ctx.stroke();
        ctx.beginPath(); ctx.moveTo(0, p); ctx.lineTo(s, p); ctx.stroke();
      }
    });
    this.materials.porcelainTile = new THREE.MeshStandardMaterial({
      map: this._track(toTexture(porcelainC, 4, 4, true)),
      bumpMap: this._track(toTexture(stoneBump, 2, 2, false)),
      bumpScale: 0.008,
      roughness: 0.58,
      metalness: 0.03,
      envMapIntensity: 0.32
    });

    // ------------------------------------------------------------------
    // 4. EXTERIOR STUCCO, INTERIOR WALLS & CEILING PLASTER
    // ------------------------------------------------------------------
    const stuccoBump = makeCanvas(256, (ctx, s) => {
      ctx.fillStyle = '#c8c8c8';
      ctx.fillRect(0, 0, s, s);
      for (let y = 0; y < s; y += 2) {
        for (let x = 0; x < s; x += 2) {
          const v = 185 + Math.floor(hash2(x, y) * 35);
          ctx.fillStyle = `rgb(${v},${v},${v})`;
          ctx.fillRect(x, y, 2, 2);
        }
      }
    });
    const stuccoBMap = this._track(toTexture(stuccoBump, 6, 6, false));

    this.materials.exteriorPlaster = new THREE.MeshStandardMaterial({
      color: 0xe3dacb,
      bumpMap: stuccoBMap,
      bumpScale: 0.006,
      roughness: 0.88,
      metalness: 0.01,
      envMapIntensity: 0.18
    });

    this.materials.interiorWall = new THREE.MeshStandardMaterial({
      color: 0xe7dfd2,
      bumpMap: stuccoBMap,
      bumpScale: 0.004,
      roughness: 0.88,
      metalness: 0.01,
      envMapIntensity: 0.18
    });

    this.materials.interiorAccentWall = new THREE.MeshStandardMaterial({
      color: 0xd8cebe,
      bumpMap: stuccoBMap,
      bumpScale: 0.005,
      roughness: 0.90,
      metalness: 0.01,
      envMapIntensity: 0.14
    });

    this.materials.ceilingPlaster = new THREE.MeshStandardMaterial({
      color: 0xefeae0,
      roughness: 0.90,
      metalness: 0.0,
      envMapIntensity: 0.16
    });

    this.materials.wallCutCap = new THREE.MeshStandardMaterial({
      color: 0xc5b49f,
      roughness: 0.72,
      metalness: 0.04,
      envMapIntensity: 0.20
    });

    this.materials.concreteTrim = new THREE.MeshStandardMaterial({
      color: 0xb7b0a4,
      bumpMap: stuccoBMap,
      bumpScale: 0.006,
      roughness: 0.78,
      metalness: 0.04
    });

    // ------------------------------------------------------------------
    // 5. NATURAL WOODS (Oak, Rich Teak, Walnut, Fluted Slats)
    // ------------------------------------------------------------------
    const oakAlbedo = makeCanvas(512, (ctx, s) => {
      ctx.fillStyle = '#b48c62';
      ctx.fillRect(0, 0, s, s);
      const planks = 6;
      const pw = s / planks;
      for (let i = 0; i < planks; i++) {
        const delta = Math.floor((hash2(i, 11) - 0.5) * 18);
        ctx.fillStyle = `rgb(${178 + delta}, ${139 + delta}, ${100 + delta})`;
        ctx.fillRect(i * pw + 1, 0, pw - 2, s);
        ctx.strokeStyle = 'rgba(98,64,36,0.24)';
        ctx.lineWidth = 1.1;
        for (let g = 0; g < 9; g++) {
          ctx.beginPath();
          const gx = i * pw + 5 + (g * (pw - 10)) / 9;
          ctx.moveTo(gx, 0);
          ctx.bezierCurveTo(gx + 3, s * 0.35, gx - 3, s * 0.7, gx, s);
          ctx.stroke();
        }
        ctx.fillStyle = 'rgba(72,48,28,0.40)';
        ctx.fillRect(i * pw, 0, 2, s);
      }
      for (let i = 0; i < planks; i++) {
        const jy = ((i * 193 + 70) % s);
        ctx.fillRect(i * pw, jy, pw, 1.8);
      }
    });

    const oakBump = makeCanvas(512, (ctx, s) => {
      ctx.fillStyle = '#dfdfdf';
      ctx.fillRect(0, 0, s, s);
      const planks = 6;
      const pw = s / planks;
      ctx.fillStyle = '#606060';
      for (let i = 0; i < planks; i++) {
        ctx.fillRect(i * pw, 0, 2, s);
        ctx.fillRect(i * pw, ((i * 193 + 70) % s), pw, 2);
      }
    });

    this.materials.woodOak = new THREE.MeshStandardMaterial({
      map: this._track(toTexture(oakAlbedo, 3, 3, true)),
      bumpMap: this._track(toTexture(oakBump, 3, 3, false)),
      bumpScale: 0.009,
      roughness: 0.50,
      metalness: 0.02,
      envMapIntensity: 0.30
    });

    const teakAlbedo = makeCanvas(256, (ctx, s) => {
      ctx.fillStyle = '#875c38';
      ctx.fillRect(0, 0, s, s);
      ctx.strokeStyle = 'rgba(48,28,14,0.28)';
      for (let i = 0; i < 32; i++) {
        ctx.lineWidth = 1.1;
        ctx.beginPath();
        const x = (i / 32) * s;
        ctx.moveTo(x, 0);
        ctx.bezierCurveTo(x + 6, s * 0.3, x - 6, s * 0.7, x, s);
        ctx.stroke();
      }
    });
    this.materials.woodTeak = new THREE.MeshStandardMaterial({
      map: this._track(toTexture(teakAlbedo, 1, 1, true)),
      roughness: 0.46,
      metalness: 0.03,
      envMapIntensity: 0.30
    });

    this.materials.woodWalnut = new THREE.MeshStandardMaterial({
      map: this._track(toTexture(teakAlbedo, 1, 1, true)),
      color: 0x6f5139,
      roughness: 0.44,
      metalness: 0.03,
      envMapIntensity: 0.30
    });

    const flutedAlbedo = makeCanvas(256, (ctx, s) => {
      for (let x = 0; x < s; x += 8) {
        ctx.fillStyle = '#976f4b';
        ctx.fillRect(x, 0, 5, s);
        ctx.fillStyle = '#543922';
        ctx.fillRect(x + 5, 0, 3, s);
      }
    });
    const flutedBump = makeCanvas(256, (ctx, s) => {
      for (let x = 0; x < s; x += 8) {
        ctx.fillStyle = '#f0f0f0';
        ctx.fillRect(x, 0, 5, s);
        ctx.fillStyle = '#404040';
        ctx.fillRect(x + 5, 0, 3, s);
      }
    });
    this.materials.woodFluted = new THREE.MeshStandardMaterial({
      map: this._track(toTexture(flutedAlbedo, 2, 1, true)),
      bumpMap: this._track(toTexture(flutedBump, 2, 1, false)),
      bumpScale: 0.022,
      roughness: 0.56,
      metalness: 0.02,
      envMapIntensity: 0.28
    });

    // ------------------------------------------------------------------
    // 6. METALS (Champagne Brass, Bronze, Matte Black, Brushed Stainless, Chrome)
    // ------------------------------------------------------------------
    const metalBrush = makeCanvas(256, (ctx, s) => {
      ctx.fillStyle = '#686868';
      ctx.fillRect(0, 0, s, s);
      for (let y = 0; y < s; y++) {
        const v = 84 + Math.floor(hash2(1, y) * 38);
        ctx.fillStyle = `rgb(${v},${v},${v})`;
        ctx.fillRect(0, y, s, 1);
      }
    });
    const brushRMap = this._track(toTexture(metalBrush, 1, 1, false));

    this.materials.champagneMetal = new THREE.MeshStandardMaterial({
      color: 0xc2a270,
      roughnessMap: brushRMap,
      roughness: 0.78,
      metalness: 0.86,
      envMapIntensity: 1.15
    });

    this.materials.darkBronze = new THREE.MeshStandardMaterial({
      color: 0x362f28,
      roughness: 0.36,
      metalness: 0.72,
      envMapIntensity: 0.95
    });

    this.materials.darkFrame = new THREE.MeshStandardMaterial({
      color: 0x262422,
      roughness: 0.45,
      metalness: 0.58,
      envMapIntensity: 0.70
    });

    this.materials.matteBlackMetal = new THREE.MeshStandardMaterial({
      color: 0x22201e,
      roughness: 0.52,
      metalness: 0.55,
      envMapIntensity: 0.60
    });

    this.materials.stainlessSteel = new THREE.MeshStandardMaterial({
      color: 0xa4aaaf,
      roughnessMap: brushRMap,
      roughness: 0.90,
      metalness: 0.82,
      envMapIntensity: 0.92
    });

    this.materials.metalChrome = new THREE.MeshStandardMaterial({
      color: 0xbcc2c8,
      roughness: 0.28,
      metalness: 0.88,
      envMapIntensity: 1.05
    });

    // ------------------------------------------------------------------
    // 7. BATHROOM, BALCONY & GRANITE PAVING TILES
    // ------------------------------------------------------------------
    const tileC = makeCanvas(256, (ctx, s) => {
      ctx.fillStyle = '#d3cabd';
      ctx.fillRect(0, 0, s, s);
      ctx.strokeStyle = 'rgba(115,108,96,0.45)';
      ctx.lineWidth = 2;
      for (let i = 0; i <= s; i += 64) {
        ctx.beginPath(); ctx.moveTo(i, 0); ctx.lineTo(i, s); ctx.stroke();
        ctx.beginPath(); ctx.moveTo(0, i); ctx.lineTo(s, i); ctx.stroke();
      }
    });
    this.materials.bathTile = new THREE.MeshStandardMaterial({
      map: this._track(toTexture(tileC, 3, 3, true)),
      roughness: 0.42,
      metalness: 0.03,
      envMapIntensity: 0.30
    });

    this.materials.balconyTile = new THREE.MeshStandardMaterial({
      map: this._track(toTexture(tileC, 2, 3, true)),
      color: 0xc0b6a7,
      roughness: 0.68,
      metalness: 0.02,
      envMapIntensity: 0.25
    });

    const paverC = makeCanvas(256, (ctx, s) => {
      ctx.fillStyle = '#9a9388';
      ctx.fillRect(0, 0, s, s);
      const cols = 4, rows = 8;
      const cw = s / cols, rh = s / rows;
      for (let r = 0; r < rows; r++) {
        const off = (r % 2) * (cw * 0.5);
        for (let c = -1; c <= cols; c++) {
          const d = Math.floor((hash2(r, c) - 0.5) * 18);
          ctx.fillStyle = `rgb(${156 + d},${149 + d},${139 + d})`;
          ctx.fillRect(c * cw + off + 1.5, r * rh + 1.5, cw - 3, rh - 3);
        }
      }
    });
    const paverB = makeCanvas(256, (ctx, s) => {
      ctx.fillStyle = '#e0e0e0';
      ctx.fillRect(0, 0, s, s);
      const cols = 4, rows = 8;
      const cw = s / cols, rh = s / rows;
      ctx.strokeStyle = '#505050';
      ctx.lineWidth = 2;
      for (let r = 0; r < rows; r++) {
        const off = (r % 2) * (cw * 0.5);
        for (let c = -1; c <= cols; c++) {
          ctx.strokeRect(c * cw + off + 1, r * rh + 1, cw - 2, rh - 2);
        }
      }
    });
    this.materials.drivewayPaver = new THREE.MeshStandardMaterial({
      map: this._track(toTexture(paverC, 4, 4, true)),
      bumpMap: this._track(toTexture(paverB, 4, 4, false)),
      bumpScale: 0.015,
      roughness: 0.78,
      metalness: 0.02
    });

    const sidewalkC = makeCanvas(256, (ctx, s) => {
      ctx.fillStyle = '#b4ada2';
      ctx.fillRect(0, 0, s, s);
      for (let i = 0; i < 600; i++) {
        const v = 158 + Math.floor(hash2(i, 3) * 32);
        ctx.fillStyle = `rgba(${v},${v - 4},${v - 10},0.35)`;
        ctx.fillRect(hash2(i, 1) * s, hash2(i, 2) * s, 3, 3);
      }
      ctx.strokeStyle = 'rgba(105,99,91,0.45)';
      ctx.lineWidth = 2;
      ctx.strokeRect(1, 1, s - 2, s - 2);
      ctx.beginPath(); ctx.moveTo(s / 2, 0); ctx.lineTo(s / 2, s); ctx.stroke();
    });
    this.materials.sidewalk = new THREE.MeshStandardMaterial({
      map: this._track(toTexture(sidewalkC, 24, 2, true)),
      bumpMap: stuccoBMap,
      bumpScale: 0.008,
      roughness: 0.85
    });

    const asphaltC = makeCanvas(512, (ctx, s) => {
      ctx.fillStyle = '#383a3e';
      ctx.fillRect(0, 0, s, s);
      for (let i = 0; i < 6500; i++) {
        const v = 42 + Math.floor(hash2(i, 7) * 34);
        ctx.fillStyle = `rgb(${v},${v + 1},${v + 3})`;
        ctx.fillRect(hash2(i, 1) * s, hash2(i, 2) * s, 2, 2);
      }
      ctx.fillStyle = 'rgba(24,25,28,0.16)';
      ctx.fillRect(0, s * 0.25, s, s * 0.16);
      ctx.fillRect(0, s * 0.60, s, s * 0.16);
    });
    const asphaltB = makeCanvas(256, (ctx, s) => {
      ctx.fillStyle = '#808080';
      ctx.fillRect(0, 0, s, s);
      for (let i = 0; i < 3200; i++) {
        const v = 90 + Math.floor(hash2(i, 9) * 110);
        ctx.fillStyle = `rgb(${v},${v},${v})`;
        ctx.fillRect(hash2(i, 1) * s, hash2(i, 2) * s, 2, 2);
      }
    });
    this.materials.streetAsphalt = new THREE.MeshStandardMaterial({
      map: this._track(toTexture(asphaltC, 16, 2, true)),
      bumpMap: this._track(toTexture(asphaltB, 22, 3, false)),
      bumpScale: 0.015,
      roughness: 0.88,
      metalness: 0.02
    });

    const grassC = makeCanvas(256, (ctx, s) => {
      ctx.fillStyle = '#516840';
      ctx.fillRect(0, 0, s, s);
      for (let i = 0; i < 2400; i++) {
        const g = 72 + Math.floor(hash2(i, 3) * 44);
        ctx.fillStyle = `rgb(${Math.floor(g * 0.72)}, ${g}, ${Math.floor(g * 0.52)})`;
        ctx.fillRect(hash2(i, 1) * s, hash2(i, 2) * s, 2, 4);
      }
    });
    this.materials.grass = new THREE.MeshStandardMaterial({
      map: this._track(toTexture(grassC, 8, 8, true)),
      roughness: 0.94
    });

    const soilC = makeCanvas(256, (ctx, s) => {
      ctx.fillStyle = '#6b5947';
      ctx.fillRect(0, 0, s, s);
      for (let i = 0; i < 1800; i++) {
        const v = 68 + Math.floor(hash2(i, 4) * 50);
        ctx.fillStyle = `rgb(${v + 18}, ${v + 4}, ${v - 8})`;
        ctx.fillRect(hash2(i, 1) * s, hash2(i, 2) * s, 3, 3);
      }
    });
    this.materials.soil = new THREE.MeshStandardMaterial({
      map: this._track(toTexture(soilC, 6, 6, true)),
      roughness: 0.95
    });
    this.materials.soilBed = this.materials.soil;

    this.materials.plotGround = new THREE.MeshStandardMaterial({
      map: this._track(toTexture(paverC, 4, 4, true)),
      color: 0xbcb3a4,
      roughness: 0.84
    });

    // ------------------------------------------------------------------
    // 8. KITCHEN CABINETRY, WOVEN UPHOLSTERY, RUGS, DRAPES & CERAMIC
    // ------------------------------------------------------------------
    const weaveC = makeCanvas(256, (ctx, s) => {
      ctx.fillStyle = '#c8baa4';
      ctx.fillRect(0, 0, s, s);
      for (let y = 0; y < s; y += 4) {
        for (let x = 0; x < s; x += 4) {
          const check = ((x + y) / 4) % 2 === 0;
          const v = check ? 204 : 186;
          ctx.fillStyle = `rgb(${v},${v - 12},${v - 28})`;
          ctx.fillRect(x, y, 4, 4);
        }
      }
    });
    const weaveBumpC = makeCanvas(256, (ctx, s) => {
      ctx.fillStyle = '#a0a0a0';
      ctx.fillRect(0, 0, s, s);
      for (let y = 0; y < s; y += 4) {
        for (let x = 0; x < s; x += 4) {
          const v = ((x + y) / 4) % 2 === 0 ? 225 : 135;
          ctx.fillStyle = `rgb(${v},${v},${v})`;
          ctx.fillRect(x, y, 4, 4);
        }
      }
    });
    const weaveBMap = this._track(toTexture(weaveBumpC, 6, 6, false));

    this.materials.cabinetBeige = new THREE.MeshStandardMaterial({
      color: 0xcabaa4,
      roughness: 0.44,
      metalness: 0.04,
      envMapIntensity: 0.28
    });
    this.materials.cabinetTaupe = new THREE.MeshStandardMaterial({
      color: 0x907d67,
      roughness: 0.42,
      metalness: 0.04,
      envMapIntensity: 0.28
    });
    this.materials.fabricCream = new THREE.MeshStandardMaterial({
      map: this._track(toTexture(weaveC, 5, 5, true)),
      bumpMap: weaveBMap,
      bumpScale: 0.008,
      roughness: 0.92,
      envMapIntensity: 0.14
    });
    this.materials.fabricTaupe = new THREE.MeshStandardMaterial({
      map: this._track(toTexture(weaveC, 4, 4, true)),
      color: 0xa38b72,
      bumpMap: weaveBMap,
      bumpScale: 0.009,
      roughness: 0.90,
      envMapIntensity: 0.14
    });
    this.materials.bedFabric = this.materials.fabricTaupe;
    this.materials.fabricCharcoal = new THREE.MeshStandardMaterial({
      color: 0x3b3530,
      bumpMap: weaveBMap,
      bumpScale: 0.008,
      roughness: 0.90,
      envMapIntensity: 0.15
    });

    const rugC = makeCanvas(256, (ctx, s) => {
      ctx.fillStyle = '#b4a38d';
      ctx.fillRect(0, 0, s, s);
      ctx.strokeStyle = '#8b7862';
      ctx.lineWidth = 10;
      ctx.strokeRect(12, 12, s - 24, s - 24);
      ctx.strokeStyle = 'rgba(230,220,204,0.38)';
      ctx.lineWidth = 2;
      for (let i = 28; i < s - 28; i += 16) {
        ctx.beginPath(); ctx.moveTo(28, i); ctx.lineTo(s - 28, i); ctx.stroke();
      }
    });
    const rugTex = this._track(toTexture(rugC, 1, 1, true));
    rugTex.wrapS = THREE.ClampToEdgeWrapping;
    rugTex.wrapT = THREE.ClampToEdgeWrapping;
    this.materials.areaRug = new THREE.MeshStandardMaterial({
      map: rugTex,
      bumpMap: weaveBMap,
      bumpScale: 0.012,
      roughness: 0.94,
      envMapIntensity: 0.12
    });

    const drapeC = makeCanvas(256, (ctx, s) => {
      for (let x = 0; x < s; x += 16) {
        const g = ctx.createLinearGradient(x, 0, x + 16, 0);
        g.addColorStop(0, '#cfc4b2');
        g.addColorStop(0.5, '#e2d9c9');
        g.addColorStop(1, '#bfb3a0');
        ctx.fillStyle = g;
        ctx.fillRect(x, 0, 16, s);
      }
    });
    this.materials.curtainLinen = new THREE.MeshStandardMaterial({
      map: this._track(toTexture(drapeC, 2, 1, true)),
      bumpMap: this._track(toTexture(drapeC, 2, 1, false)),
      bumpScale: 0.014,
      roughness: 0.90,
      envMapIntensity: 0.14
    });

    this.materials.bedSheet = new THREE.MeshStandardMaterial({
      color: 0xe6dfd3,
      bumpMap: weaveBMap,
      bumpScale: 0.004,
      roughness: 0.88,
      envMapIntensity: 0.14
    });
    this.materials.ceramicWhite = new THREE.MeshStandardMaterial({
      color: 0xe3e0d9,
      roughness: 0.24,
      metalness: 0.04,
      envMapIntensity: 0.36
    });
    this.materials.acousticWall = new THREE.MeshStandardMaterial({
      color: 0x302a25,
      bumpMap: stuccoBMap,
      bumpScale: 0.008,
      roughness: 0.92
    });
    this.materials.slabConcrete = new THREE.MeshStandardMaterial({
      color: 0xcbc3b6,
      roughness: 0.84,
      envMapIntensity: 0.20
    });

    // Soft feathered floor Contact Shadow decal material (grounds sofas, beds, tables, appliances)
    const aoCanvas = makeCanvas(128, (ctx, s) => {
      const g = ctx.createRadialGradient(s * 0.5, s * 0.5, s * 0.12, s * 0.5, s * 0.5, s * 0.49);
      g.addColorStop(0, 'rgba(20, 16, 12, 0.55)');
      g.addColorStop(0.6, 'rgba(20, 16, 12, 0.26)');
      g.addColorStop(1, 'rgba(20, 16, 12, 0.0)');
      ctx.fillStyle = g;
      ctx.fillRect(0, 0, s, s);
    });
    const aoTex = this._track(toTexture(aoCanvas, 1, 1, true));
    aoTex.wrapS = THREE.ClampToEdgeWrapping;
    aoTex.wrapT = THREE.ClampToEdgeWrapping;
    this.materials.contactAO = new THREE.MeshBasicMaterial({
      map: aoTex,
      transparent: true,
      opacity: 0.48,
      depthWrite: false,
      polygonOffset: true,
      polygonOffsetFactor: -1
    });

    // ------------------------------------------------------------------
    // 9. GLAZING & MIRRORS
    // ------------------------------------------------------------------
    this.materials.glassClear = new THREE.MeshPhysicalMaterial({
      color: 0xd2e4ec,
      transparent: true,
      opacity: 0.32,
      roughness: 0.05,
      metalness: 0.16,
      reflectivity: 0.95,
      envMapIntensity: 1.68,
      depthWrite: false
    });
    this.materials.glassWindow = new THREE.MeshPhysicalMaterial({
      color: 0xb0cad8,
      transparent: true,
      opacity: 0.40,
      roughness: 0.04,
      metalness: 0.22,
      reflectivity: 0.98,
      envMapIntensity: 1.95,
      depthWrite: false
    });
    this.materials.glassFrosted = new THREE.MeshPhysicalMaterial({
      color: 0xdddad2,
      transparent: true,
      opacity: 0.65,
      roughness: 0.48,
      metalness: 0.04,
      depthWrite: false
    });
    this.materials.mirror = new THREE.MeshStandardMaterial({
      color: 0xd8dfe6,
      roughness: 0.05,
      metalness: 0.94,
      envMapIntensity: 1.35
    });

    // ------------------------------------------------------------------
    // 10. REALISTIC INDIAN BOTANICAL FOLIAGE, BLOSSOMS, BARK & PLANTERS
    // ------------------------------------------------------------------
    const leafCanvas = makeCanvas(256, (ctx, s) => {
      ctx.clearRect(0, 0, s, s);
      for (let i = 0; i < 62; i++) {
        const ang = hash2(i, 1) * Math.PI * 2;
        const rad = Math.sqrt(hash2(i, 2)) * (s * 0.35);
        const lx = s * 0.5 + Math.cos(ang) * rad;
        const ly = s * 0.5 + Math.sin(ang) * rad;
        const rx = 13 + hash2(i, 3) * 14;
        const ry = 7 + hash2(i, 4) * 7;
        const g = 88 + Math.floor(hash2(i, 5) * 48);
        ctx.save();
        ctx.translate(lx, ly);
        ctx.rotate(ang + hash2(i, 6));
        ctx.fillStyle = `rgb(${Math.floor(g * 0.56)}, ${g}, ${Math.floor(g * 0.40)})`;
        ctx.beginPath();
        ctx.ellipse(0, 0, rx, ry, 0, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();
      }
    });
    const leafTex = this._track(toTexture(leafCanvas, 1, 1, true));
    leafTex.wrapS = THREE.ClampToEdgeWrapping;
    leafTex.wrapT = THREE.ClampToEdgeWrapping;

    // Neem serrated slim leaflet cluster
    const neemCanvas = makeCanvas(256, (ctx, s) => {
      ctx.clearRect(0, 0, s, s);
      for (let i = 0; i < 70; i++) {
        const ang = hash2(i, 11) * Math.PI * 2;
        const rad = Math.sqrt(hash2(i, 12)) * (s * 0.38);
        const lx = s * 0.5 + Math.cos(ang) * rad;
        const ly = s * 0.5 + Math.sin(ang) * rad;
        const g = 96 + Math.floor(hash2(i, 15) * 52);
        ctx.save();
        ctx.translate(lx, ly);
        ctx.rotate(ang + (hash2(i, 16) - 0.5) * 0.9);
        ctx.fillStyle = `rgb(${Math.floor(g * 0.58)}, ${g}, ${Math.floor(g * 0.36)})`;
        ctx.beginPath();
        ctx.ellipse(0, 0, 17, 4.8, 0, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();
      }
    });
    const neemTex = this._track(toTexture(neemCanvas, 1, 1, true));
    neemTex.wrapS = THREE.ClampToEdgeWrapping;
    neemTex.wrapT = THREE.ClampToEdgeWrapping;

    // Gulmohar fine bipinnate leaflets & fiery orange-vermilion blossoms
    const gulLeafC = makeCanvas(256, (ctx, s) => {
      ctx.clearRect(0, 0, s, s);
      for (let i = 0; i < 110; i++) {
        const ang = hash2(i, 21) * Math.PI * 2;
        const rad = Math.sqrt(hash2(i, 22)) * (s * 0.37);
        const lx = s * 0.5 + Math.cos(ang) * rad;
        const ly = s * 0.5 + Math.sin(ang) * rad;
        const g = 104 + Math.floor(hash2(i, 25) * 52);
        ctx.save();
        ctx.translate(lx, ly);
        ctx.rotate(ang + hash2(i, 26));
        ctx.fillStyle = `rgb(${Math.floor(g * 0.62)}, ${g}, ${Math.floor(g * 0.35)})`;
        ctx.beginPath();
        ctx.ellipse(0, 0, 9.5, 3.6, 0, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();
      }
    });
    const gulLeafTex = this._track(toTexture(gulLeafC, 1, 1, true));
    gulLeafTex.wrapS = THREE.ClampToEdgeWrapping;
    gulLeafTex.wrapT = THREE.ClampToEdgeWrapping;

    const gulFlowerC = makeCanvas(256, (ctx, s) => {
      ctx.clearRect(0, 0, s, s);
      for (let i = 0; i < 64; i++) {
        const ang = hash2(i, 31) * Math.PI * 2;
        const rad = Math.sqrt(hash2(i, 32)) * (s * 0.35);
        const lx = s * 0.5 + Math.cos(ang) * rad;
        const ly = s * 0.5 + Math.sin(ang) * rad;
        const r = 195 + Math.floor(hash2(i, 33) * 40);
        const g = 62 + Math.floor(hash2(i, 34) * 55);
        ctx.fillStyle = `rgb(${r}, ${g}, 34)`;
        ctx.beginPath();
        ctx.arc(lx, ly, 7 + hash2(i, 35) * 8, 0, Math.PI * 2);
        ctx.fill();
      }
    });
    const gulFlowerTex = this._track(toTexture(gulFlowerC, 1, 1, true));
    gulFlowerTex.wrapS = THREE.ClampToEdgeWrapping;
    gulFlowerTex.wrapT = THREE.ClampToEdgeWrapping;

    // Pinnate Areca Palm Frond sheet (tapered needle-like pinnae along central spine)
    const palmFrondC = makeCanvas(256, (ctx, s) => {
      ctx.clearRect(0, 0, s, s);
      ctx.strokeStyle = '#536f34';
      ctx.lineWidth = 4;
      ctx.beginPath();
      ctx.moveTo(s * 0.5, s * 0.96);
      ctx.lineTo(s * 0.5, s * 0.06);
      ctx.stroke();
      for (let row = 0; row < 22; row++) {
        const t = row / 21;
        const y = s * (0.90 - t * 0.80);
        const reach = s * 0.44 * Math.sin(Math.pow(1 - t * 0.85, 0.7) * Math.PI * 0.92);
        const gL = 94 + Math.floor(hash2(row, 41) * 40);
        const gR = 96 + Math.floor(hash2(row, 42) * 40);
        ctx.fillStyle = `rgb(${Math.floor(gL * 0.58)}, ${gL}, ${Math.floor(gL * 0.34)})`;
        ctx.beginPath();
        ctx.moveTo(s * 0.5, y);
        ctx.quadraticCurveTo(s * 0.5 - reach * 0.55, y - 10, s * 0.5 - reach, y - 2);
        ctx.quadraticCurveTo(s * 0.5 - reach * 0.5, y + 3, s * 0.5, y + 4);
        ctx.fill();
        ctx.fillStyle = `rgb(${Math.floor(gR * 0.58)}, ${gR}, ${Math.floor(gR * 0.34)})`;
        ctx.beginPath();
        ctx.moveTo(s * 0.5, y);
        ctx.quadraticCurveTo(s * 0.5 + reach * 0.55, y - 10, s * 0.5 + reach, y - 2);
        ctx.quadraticCurveTo(s * 0.5 + reach * 0.5, y + 3, s * 0.5, y + 4);
        ctx.fill();
      }
    });
    const palmFrondTex = this._track(toTexture(palmFrondC, 1, 1, true));
    palmFrondTex.wrapS = THREE.ClampToEdgeWrapping;
    palmFrondTex.wrapT = THREE.ClampToEdgeWrapping;

    // Bougainvillea papery bract flower cluster
    const bougC = makeCanvas(256, (ctx, s) => {
      ctx.clearRect(0, 0, s, s);
      for (let i = 0; i < 65; i++) {
        const ang = hash2(i, 51) * Math.PI * 2;
        const rad = Math.sqrt(hash2(i, 52)) * (s * 0.35);
        const lx = s * 0.5 + Math.cos(ang) * rad;
        const ly = s * 0.5 + Math.sin(ang) * rad;
        const isLeaf = i % 5 === 0;
        ctx.fillStyle = isLeaf
          ? '#4b6c39'
          : `rgb(${168 + Math.floor(hash2(i, 53) * 44)}, ${46 + Math.floor(hash2(i, 54) * 34)}, ${98 + Math.floor(hash2(i, 55) * 44)})`;
        ctx.beginPath();
        ctx.arc(lx, ly, 7 + hash2(i, 56) * 8, 0, Math.PI * 2);
        ctx.fill();
      }
    });
    const bougTex = this._track(toTexture(bougC, 1, 1, true));
    bougTex.wrapS = THREE.ClampToEdgeWrapping;
    bougTex.wrapT = THREE.ClampToEdgeWrapping;

    // Ornamental fountain grass blades (anchored at bottom y = s)
    const grassTuftC = makeCanvas(256, (ctx, s) => {
      ctx.clearRect(0, 0, s, s);
      for (let i = 0; i < 28; i++) {
        const t = i / 27;
        const baseX = s * (0.34 + t * 0.32);
        const tipX = s * (0.08 + t * 0.84) + (hash2(i, 61) - 0.5) * 18;
        const tipY = s * (0.12 + hash2(i, 62) * 0.36);
        const g = 92 + Math.floor(hash2(i, 63) * 58);
        ctx.fillStyle = `rgb(${Math.floor(g * 0.62)}, ${g}, ${Math.floor(g * 0.38)})`;
        ctx.beginPath();
        ctx.moveTo(baseX - 4, s);
        ctx.quadraticCurveTo((baseX + tipX) * 0.5, s * 0.55, tipX, tipY);
        ctx.quadraticCurveTo((baseX + tipX) * 0.5 + 3, s * 0.58, baseX + 4, s);
        ctx.closePath();
        ctx.fill();
      }
    });
    const grassTuftTex = this._track(toTexture(grassTuftC, 1, 1, true));
    grassTuftTex.wrapS = THREE.ClampToEdgeWrapping;
    grassTuftTex.wrapT = THREE.ClampToEdgeWrapping;

    this.materials.foliageCluster = this._applyWindShader(new THREE.MeshStandardMaterial({
      map: leafTex,
      alphaTest: 0.36,
      side: THREE.DoubleSide,
      roughness: 0.78,
      metalness: 0.02
    }), { amp: 0.042, speed: 1.3 });
    this.materials.leafRainTree = this.materials.foliageCluster;
    this.materials.leafNeem = this._applyWindShader(new THREE.MeshStandardMaterial({
      map: neemTex,
      alphaTest: 0.36,
      side: THREE.DoubleSide,
      roughness: 0.76,
      metalness: 0.02
    }), { amp: 0.048, speed: 1.55 });
    this.materials.leafGulmohar = this._applyWindShader(new THREE.MeshStandardMaterial({
      map: gulLeafTex,
      alphaTest: 0.34,
      side: THREE.DoubleSide,
      roughness: 0.78
    }), { amp: 0.046, speed: 1.45 });
    this.materials.flowerGulmohar = this._applyWindShader(new THREE.MeshStandardMaterial({
      map: gulFlowerTex,
      alphaTest: 0.34,
      side: THREE.DoubleSide,
      roughness: 0.72
    }), { amp: 0.048, speed: 1.45 });
    this.materials.palmFrond = this._applyWindShader(new THREE.MeshStandardMaterial({
      map: palmFrondTex,
      alphaTest: 0.34,
      side: THREE.DoubleSide,
      roughness: 0.72,
      metalness: 0.03
    }), { amp: 0.075, speed: 1.7, anchorBase: true, heightSpan: 1.1 });
    this.materials.leafFrangipani = this._applyWindShader(new THREE.MeshStandardMaterial({
      map: leafTex,
      color: 0xa4bf86,
      alphaTest: 0.36,
      side: THREE.DoubleSide,
      roughness: 0.56
    }), { amp: 0.038, speed: 1.25 });
    this.materials.flowerFrangipani = new THREE.MeshStandardMaterial({
      color: 0xefe9d6,
      emissive: 0x3b3116,
      emissiveIntensity: 0.08,
      roughness: 0.6
    });
    this.materials.flowerHibiscus = new THREE.MeshStandardMaterial({
      color: 0xc93b4b,
      roughness: 0.68
    });
    this.materials.tuftGrass = this._applyWindShader(new THREE.MeshStandardMaterial({
      map: grassTuftTex,
      alphaTest: 0.32,
      side: THREE.DoubleSide,
      roughness: 0.80
    }), { amp: 0.045, speed: 1.9, anchorBase: true, heightSpan: 0.45 });
    this.materials.foliageDark = new THREE.MeshStandardMaterial({ color: 0x3b5930, roughness: 0.84 });
    this.materials.foliage = new THREE.MeshStandardMaterial({ color: 0x4b6d3c, roughness: 0.80 });
    this.materials.foliageWarm = new THREE.MeshStandardMaterial({ color: 0x5f7e43, roughness: 0.80 });
    this.materials.shrubLeaf = this._applyWindShader(new THREE.MeshStandardMaterial({
      map: neemTex,
      color: 0x99b87a,
      alphaTest: 0.35,
      side: THREE.DoubleSide,
      roughness: 0.80
    }), { amp: 0.03, speed: 1.4, anchorBase: true, heightSpan: 0.6 });
    this.materials.bougainvillea = this._applyWindShader(new THREE.MeshStandardMaterial({
      map: bougTex,
      alphaTest: 0.32,
      side: THREE.DoubleSide,
      roughness: 0.80
    }), { amp: 0.036, speed: 1.5, anchorBase: true, heightSpan: 0.7 });
    this.materials.terracottaPot = new THREE.MeshStandardMaterial({
      color: 0xa66346,
      bumpMap: stuccoBMap,
      bumpScale: 0.008,
      roughness: 0.78
    });
    this.materials.planterStone = new THREE.MeshStandardMaterial({
      color: 0x928a7f,
      bumpMap: stuccoBMap,
      bumpScale: 0.006,
      roughness: 0.82
    });

    const barkC = makeCanvas(256, (ctx, s) => {
      ctx.fillStyle = '#5a4939';
      ctx.fillRect(0, 0, s, s);
      for (let i = 0; i < 48; i++) {
        ctx.fillStyle = i % 2 === 0 ? 'rgba(38,28,20,0.35)' : 'rgba(110,94,78,0.22)';
        ctx.fillRect(hash2(i, 1) * s, 0, 2 + hash2(i, 2) * 5, s);
      }
    });
    this.materials.bark = new THREE.MeshStandardMaterial({
      map: this._track(toTexture(barkC, 2, 2, true)),
      roughness: 0.92
    });

    // ------------------------------------------------------------------
    // 11. NEIGHBORHOOD, VEHICLES & EMISSIVE ACCENTS
    // ------------------------------------------------------------------
    this.materials.neighborCream = new THREE.MeshStandardMaterial({ color: 0xd9d0c1, bumpMap: stuccoBMap, bumpScale: 0.005, roughness: 0.84, envMapIntensity: 0.25 });
    this.materials.neighborBeige = new THREE.MeshStandardMaterial({ color: 0xc9bcab, bumpMap: stuccoBMap, bumpScale: 0.005, roughness: 0.84, envMapIntensity: 0.25 });
    this.materials.neighborSage = new THREE.MeshStandardMaterial({ color: 0xbec2b7, bumpMap: stuccoBMap, bumpScale: 0.005, roughness: 0.86, envMapIntensity: 0.25 });
    this.materials.neighborTerracotta = new THREE.MeshStandardMaterial({ color: 0xb4846a, bumpMap: stuccoBMap, bumpScale: 0.005, roughness: 0.85, envMapIntensity: 0.25 });
    this.materials.neighborWindowDark = new THREE.MeshStandardMaterial({ color: 0x262e36, roughness: 0.16, metalness: 0.45, envMapIntensity: 1.05 });
    this.materials.neighborWindowLit = new THREE.MeshStandardMaterial({
      color: 0x3b444c,
      emissive: 0xffc778,
      emissiveIntensity: 0.0,
      roughness: 0.24
    });
    this.materials.neighborWindowLitSoft = new THREE.MeshStandardMaterial({
      color: 0x3b444c,
      emissive: 0xffe4b8,
      emissiveIntensity: 0.0,
      roughness: 0.24
    });
    this.materials.neighborWindowLitAmber = new THREE.MeshStandardMaterial({
      color: 0x3b444c,
      emissive: 0xffa852,
      emissiveIntensity: 0.0,
      roughness: 0.24
    });

    this.materials.carPaintSilver = new THREE.MeshPhysicalMaterial({ color: 0xc2c7ce, metalness: 0.72, roughness: 0.22, clearcoat: 0.85, clearcoatRoughness: 0.12 });
    this.materials.carPaintBronze = new THREE.MeshPhysicalMaterial({ color: 0x7c6855, metalness: 0.65, roughness: 0.24, clearcoat: 0.85, clearcoatRoughness: 0.12 });
    this.materials.carPaintWhite = new THREE.MeshPhysicalMaterial({ color: 0xe6e3dc, metalness: 0.18, roughness: 0.24, clearcoat: 0.88, clearcoatRoughness: 0.10 });
    this.materials.carPaintSlate = new THREE.MeshPhysicalMaterial({ color: 0x3b4754, metalness: 0.60, roughness: 0.24, clearcoat: 0.85, clearcoatRoughness: 0.12 });
    this.materials.rubberTire = new THREE.MeshStandardMaterial({ color: 0x1e1f22, roughness: 0.86 });

    this.materials.warmEmissive = new THREE.MeshStandardMaterial({
      color: 0xebe0cc,
      emissive: 0xffd594,
      emissiveIntensity: 0.06,
      roughness: 0.35
    });
    this.materials.streetLampGlow = new THREE.MeshStandardMaterial({
      color: 0xf5ebd8,
      emissive: 0xffd89c,
      emissiveIntensity: 0.0,
      roughness: 0.25
    });
    this.materials.carHeadlight = new THREE.MeshStandardMaterial({
      color: 0xfffaf0,
      emissive: 0xfff2cc,
      emissiveIntensity: 0.0,
      roughness: 0.2
    });
    this.materials.carTaillight = new THREE.MeshStandardMaterial({
      color: 0x8a1818,
      emissive: 0xff2b2b,
      emissiveIntensity: 0.0,
      roughness: 0.25
    });
    this.materials.cardAccessGlow = new THREE.MeshStandardMaterial({
      color: 0xd8f6e8,
      emissive: 0x45d18c,
      emissiveIntensity: 0.9,
      roughness: 0.25
    });
    this.materials.tvScreen = new THREE.MeshStandardMaterial({
      color: 0x111317,
      roughness: 0.12,
      metalness: 0.28
    });
    this.materials.projectorScreen = new THREE.MeshStandardMaterial({
      color: 0xdce0e8,
      emissive: 0x26324a,
      emissiveIntensity: 0.35,
      roughness: 0.65
    });

    // Wall Art Procedural Minimalist Geometric Gallery Canvas (replaced/supplemented if external textures arrive)
    const art1C = makeCanvas(256, (ctx, s) => {
      ctx.fillStyle = '#e7dfd1';
      ctx.fillRect(0, 0, s, s);
      ctx.fillStyle = '#b98f68';
      ctx.beginPath(); ctx.arc(s * 0.5, s * 0.42, s * 0.22, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = '#474038';
      ctx.beginPath(); ctx.moveTo(s * 0.2, s * 0.85); ctx.lineTo(s * 0.5, s * 0.48); ctx.lineTo(s * 0.8, s * 0.85); ctx.closePath(); ctx.fill();
    });
    const art1Tex = this._track(toTexture(art1C, 1, 1, true));
    art1Tex.wrapS = THREE.ClampToEdgeWrapping;
    art1Tex.wrapT = THREE.ClampToEdgeWrapping;
    this.materials.framedArt1 = new THREE.MeshStandardMaterial({
      map: art1Tex,
      roughness: 0.68,
      envMapIntensity: 0.2
    });

    // Entrance plaque canvas texture: "Mr Seshaiah Residence"
    const signCanvas = makeCanvas(512, (ctx, s) => {
      ctx.fillStyle = '#2c2621';
      ctx.fillRect(0, 0, s, 160);
      ctx.strokeStyle = '#c8a979';
      ctx.lineWidth = 6;
      ctx.strokeRect(10, 10, s - 20, 140);
      ctx.fillStyle = '#e5cba0';
      ctx.font = '600 34px Georgia, serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText('Mr Seshaiah Residence', s / 2, 70);
      ctx.fillStyle = '#b9a890';
      ctx.font = '500 18px sans-serif';
      ctx.fillText('BENGALURU', s / 2, 114);
    }, false);
    const signCrop = document.createElement('canvas');
    signCrop.width = 512;
    signCrop.height = 160;
    signCrop.getContext('2d').drawImage(signCanvas, 0, 0, 512, 160, 0, 0, 512, 160);
    const signTex = this._track(toTexture(signCrop, 1, 1, true));
    signTex.wrapS = THREE.ClampToEdgeWrapping;
    signTex.wrapT = THREE.ClampToEdgeWrapping;
    this.materials.entrancePlaque = new THREE.MeshStandardMaterial({
      map: signTex,
      roughness: 0.35,
      metalness: 0.45
    });

    Object.assign(this, this.materials);

    // Load optimized local architectural textures (procedural fallbacks active immediately)
    this.applyLoadedTexture('framedArt1', './assets/textures/art_minimal_arch.jpg', { clamp: true, srgb: true });
    this.applyLoadedTexture('areaRug', './assets/textures/tex_rug_dhurrie.jpg', { repeat: [2, 2], srgb: true });
  }

  applyLoadedTexture(matKey, texPath, options = {}) {
    const mat = this.materials[matKey];
    if (!mat) return Promise.resolve();
    const loader = new THREE.TextureLoader();
    const promise = new Promise((resolve) => {
      loader.load(
        texPath,
        async (tex) => {
          if (this._disposed) {
            tex.dispose();
            resolve();
            return;
          }
          try {
            await tex.image?.decode?.();
          } catch {
            // Proceed cleanly if decode() rejects or image already decoded
          }
          if (this._disposed) {
            tex.dispose();
            resolve();
            return;
          }
          tex.colorSpace = options.srgb === false ? THREE.NoColorSpace : THREE.SRGBColorSpace;
          if (options.clamp) {
            tex.wrapS = THREE.ClampToEdgeWrapping;
            tex.wrapT = THREE.ClampToEdgeWrapping;
          } else {
            tex.wrapS = THREE.RepeatWrapping;
            tex.wrapT = THREE.RepeatWrapping;
          }
          if (options.repeat) tex.repeat.set(options.repeat[0], options.repeat[1]);
          tex.anisotropy = this.anisotropy;
          this._track(tex);
          mat.map = tex;
          mat.needsUpdate = true;
          resolve();
        },
        undefined,
        () => {
          // Keep procedural texture if optional external image unavailable
          resolve();
        }
      );
    });
    this._pendingTexturePromises.push(promise);
    return promise;
  }

  async whenTexturesReady(timeoutMs = 2500) {
    if (!this._pendingTexturePromises.length) return;
    await Promise.race([
      Promise.allSettled(this._pendingTexturePromises),
      new Promise((resolve) => setTimeout(resolve, timeoutMs))
    ]);
  }

  get(name) {
    return this.materials[name] || this.materials.interiorWall;
  }

  dispose() {
    this._disposed = true;
    for (const t of this.textures) t?.dispose();
    this.textures.length = 0;
    for (const m of Object.values(this.materials)) m?.dispose();
  }
}
