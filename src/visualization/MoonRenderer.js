import * as THREE from 'three';

/**
 * Astronomically oriented Moon sphere with custom Sun-terminator phase shading,
 * cratered maria surface detail, subtle Earthshine, daytime faint-disk visibility,
 * and phase-scaled atmospheric lunar halo.
 */
export class MoonRenderer {
  constructor() {
    this.group = new THREE.Group();
    this.group.name = 'AstronomicalMoon';

    this.moonTex = this._createMoonSurfaceTexture();
    this.uniforms = {
      uMoonTex: { value: this.moonTex },
      uSunDir: { value: new THREE.Vector3(0.4, 0.2, 0.8) },
      uOpacity: { value: 0.0 },
      uDayMix: { value: 0.0 },
      uEarthshine: { value: 0.05 }
    };

    const vertexShader = `
      varying vec2 vUv;
      varying vec3 vWorldNormal;
      void main() {
        vUv = uv;
        vWorldNormal = normalize(mat3(modelMatrix) * normal);
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }
    `;

    const fragmentShader = `
      uniform sampler2D uMoonTex;
      uniform vec3 uSunDir;
      uniform float uOpacity;
      uniform float uDayMix;
      uniform float uEarthshine;
      varying vec2 vUv;
      varying vec3 vWorldNormal;

      void main() {
        vec3 maria = texture2D(uMoonTex, vUv).rgb;
        float sunCos = dot(normalize(vWorldNormal), normalize(uSunDir));
        // Soft realistic terminator across the spherical lunar surface
        float sunlit = smoothstep(-0.075, 0.085, sunCos);
        // Lommel-Seeliger-like subtle opposition brightness
        float litMix = mix(uEarthshine * (1.0 - uDayMix * 0.85), 1.0, sunlit);
        vec3 litTint = mix(vec3(0.86, 0.90, 0.98), vec3(0.96, 0.97, 1.0), sunlit);
        vec3 col = maria * litTint * litMix * mix(1.06, 0.72, uDayMix);

        // During crisp blue daylight, unlit dark limb blends invisibly into azure sky
        float phaseAlpha = mix(max(0.06, 1.0 - uDayMix), 1.0, sunlit);
        float alpha = clamp(uOpacity * phaseAlpha, 0.0, 1.0);
        if (alpha < 0.015) discard;
        gl_FragColor = vec4(col, alpha);
      }
    `;

    this.moonMat = new THREE.ShaderMaterial({
      uniforms: this.uniforms,
      vertexShader,
      fragmentShader,
      transparent: true,
      depthWrite: true,
      fog: false
    });

    this.sphere = new THREE.Mesh(new THREE.SphereGeometry(15.5, 36, 28), this.moonMat);
    this.sphere.renderOrder = -2;
    this.group.add(this.sphere);

    this.haloTex = this._createHaloTexture();
    this.haloMat = new THREE.SpriteMaterial({
      map: this.haloTex,
      color: 0xc5daf9,
      transparent: true,
      opacity: 0.0,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      fog: false
    });
    this.halo = new THREE.Sprite(this.haloMat);
    this.halo.scale.set(66, 66, 1);
    this.halo.renderOrder = -2;
    this.group.add(this.halo);
  }

  _createMoonSurfaceTexture() {
    const s = 512;
    const c = document.createElement('canvas');
    c.width = s;
    c.height = s;
    const ctx = c.getContext('2d');
    ctx.fillStyle = '#dde1e8';
    ctx.fillRect(0, 0, s, s);

    // Richer dark basaltic lunar maria
    const maria = [
      [165, 180, 74, 0.30], [292, 174, 62, 0.25], [230, 270, 92, 0.28],
      [125, 290, 48, 0.22], [358, 284, 58, 0.23], [260, 114, 44, 0.19],
      [388, 198, 42, 0.21], [195, 360, 52, 0.18]
    ];
    for (const [cx, cy, r, a] of maria) {
      const g = ctx.createRadialGradient(cx, cy, 8, cx, cy, r);
      g.addColorStop(0, `rgba(98,104,118,${a})`);
      g.addColorStop(0.7, `rgba(112,118,132,${a * 0.55})`);
      g.addColorStop(1, 'rgba(112,118,132,0)');
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.arc(cx, cy, r, 0, Math.PI * 2);
      ctx.fill();
    }

    // Fine craters & Tycho rays
    for (let i = 0; i < 160; i++) {
      const x = (Math.sin(i * 41.2) * 0.5 + 0.5) * s;
      const y = (Math.cos(i * 19.7) * 0.5 + 0.5) * s;
      const cr = 2.5 + (i % 9) * 1.4;
      ctx.fillStyle = i % 3 === 0 ? 'rgba(92,98,110,0.14)' : 'rgba(244,246,250,0.14)';
      ctx.beginPath();
      ctx.arc(x, y, cr, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = 'rgba(248,250,255,0.22)';
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.arc(x, y, cr, 0, Math.PI * 2);
      ctx.stroke();
    }

    const tex = new THREE.CanvasTexture(c);
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.wrapS = THREE.RepeatWrapping;
    tex.wrapT = THREE.ClampToEdgeWrapping;
    return tex;
  }

  _createHaloTexture() {
    const s = 128;
    const c = document.createElement('canvas');
    c.width = s;
    c.height = s;
    const ctx = c.getContext('2d');
    const g = ctx.createRadialGradient(s * 0.5, s * 0.5, 4, s * 0.5, s * 0.5, s * 0.49);
    g.addColorStop(0, 'rgba(220, 232, 252, 0.52)');
    g.addColorStop(0.32, 'rgba(170, 195, 235, 0.18)');
    g.addColorStop(1, 'rgba(170, 195, 235, 0)');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, s, s);
    const tex = new THREE.CanvasTexture(c);
    tex.colorSpace = THREE.SRGBColorSpace;
    return tex;
  }

  update({ moonDir, moonAltDeg, nightMix, sunDir, moonFraction = 0.5 }) {
    const horizonVis = THREE.MathUtils.smoothstep(moonAltDeg, -1.5, 9.0);
    const nightVis = THREE.MathUtils.smoothstep(nightMix, 0.12, 0.72);
    // Faint daytime Moon visibility when high & meaningfully illuminated away from Sun
    const elongationDeg = THREE.MathUtils.radToDeg(Math.acos(THREE.MathUtils.clamp(moonDir.dot(sunDir), -1, 1)));
    const dayVis =
      (1.0 - nightMix) *
      THREE.MathUtils.smoothstep(moonAltDeg, 10.0, 26.0) *
      THREE.MathUtils.smoothstep(elongationDeg, 22.0, 52.0) *
      THREE.MathUtils.smoothstep(moonFraction, 0.18, 0.55) *
      0.34;

    const alpha = horizonVis * Math.max(nightVis * 0.96, dayVis);
    if (alpha <= 0.015) {
      this.group.visible = false;
      return;
    }

    this.group.visible = true;
    this.group.position.copy(moonDir).multiplyScalar(780);

    // Gently orient maria toward Earth while preserving world normal for true sun phase shader
    this.sphere.lookAt(0, 0, 0);

    this.uniforms.uSunDir.value.copy(sunDir).normalize();
    this.uniforms.uOpacity.value = alpha;
    this.uniforms.uDayMix.value = 1.0 - nightVis;
    this.uniforms.uEarthshine.value = 0.045 * nightVis;

    this.haloMat.opacity = horizonVis * nightVis * (0.08 + 0.30 * moonFraction);
  }

  dispose() {
    this.sphere.geometry.dispose();
    this.moonMat.dispose();
    this.haloMat.dispose();
    this.moonTex.dispose();
    this.haloTex.dispose();
  }
}
