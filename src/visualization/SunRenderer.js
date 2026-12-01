import * as THREE from 'three';

/**
 * Physically oriented visible solar photosphere disc + atmospheric Mie aureole/corona,
 * aligned strictly along astronomical `sunDir` for Bengaluru skies.
 */
export class SunRenderer {
  constructor() {
    this.group = new THREE.Group();
    this.group.name = 'AstronomicalSun';

    this.uniforms = {
      uCoreColor: { value: new THREE.Color(0xfffef2) },
      uCoronaColor: { value: new THREE.Color(0xffdba0) },
      uHorizonWarmth: { value: 0.0 },
      uOpacity: { value: 1.0 }
    };

    const vertexShader = `
      varying vec2 vUv;
      void main() {
        vUv = uv;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }
    `;

    const fragmentShader = `
      uniform vec3 uCoreColor;
      uniform vec3 uCoronaColor;
      uniform float uHorizonWarmth;
      uniform float uOpacity;
      varying vec2 vUv;

      void main() {
        vec2 p = (vUv - 0.5) * 2.0;
        float r = length(p);
        if (r > 1.0) discard;

        // Sharp photospheric disc (~0.18 radius) with gentle limb darkening
        float discEdge = 0.165 + uHorizonWarmth * 0.035;
        float disc = 1.0 - smoothstep(discEdge * 0.72, discEdge, r);
        float limb = pow(clamp(1.0 - r / max(discEdge, 0.001), 0.0, 1.0), 0.28);

        // Inner & outer exponential Mie scattering aureole
        float innerGlow = exp(-r * (6.2 - uHorizonWarmth * 2.2)) * 0.85;
        float outerGlow = exp(-r * (2.6 - uHorizonWarmth * 0.8)) * 0.38 * (1.0 - smoothstep(0.55, 1.0, r));

        vec3 col = mix(uCoronaColor, uCoreColor, clamp(disc * (0.75 + 0.25 * limb) + innerGlow * 0.45, 0.0, 1.0));
        col *= (disc * 2.25 + innerGlow * 1.15 + outerGlow * 0.75);

        float alpha = clamp((disc + innerGlow * 0.9 + outerGlow * 0.65) * uOpacity, 0.0, 1.0);
        if (alpha < 0.005) discard;
        gl_FragColor = vec4(col, alpha);
      }
    `;

    const mat = new THREE.ShaderMaterial({
      uniforms: this.uniforms,
      vertexShader,
      fragmentShader,
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      fog: false
    });

    this.billboard = new THREE.Mesh(new THREE.PlaneGeometry(148, 148), mat);
    this.billboard.frustumCulled = false;
    this.billboard.renderOrder = -3;
    this.group.add(this.billboard);
  }

  update({ sunDir, sunAltDeg, nightMix, camera = null }) {
    const horizonVis = THREE.MathUtils.smoothstep(sunAltDeg, -2.2, 3.5);
    const alpha = horizonVis * (1.0 - THREE.MathUtils.smoothstep(nightMix, 0.82, 0.99));

    if (alpha <= 0.01) {
      this.group.visible = false;
      return;
    }

    this.group.visible = true;
    this.group.position.copy(sunDir).multiplyScalar(810);
    if (camera) {
      this.billboard.quaternion.copy(camera.quaternion);
    } else {
      this.billboard.lookAt(0, 0, 0);
    }

    const warmth = 1.0 - THREE.MathUtils.smoothstep(sunAltDeg, 2.0, 22.0);
    this.uniforms.uHorizonWarmth.value = warmth;
    this.uniforms.uOpacity.value = alpha;

    const coreHigh = new THREE.Color(0xfffef4);
    const coreLow = new THREE.Color(0xffb56b);
    this.uniforms.uCoreColor.value.copy(coreHigh).lerp(coreLow, warmth * 0.88);

    const coronaHigh = new THREE.Color(0xffebbd);
    const coronaLow = new THREE.Color(0xff7d3b);
    this.uniforms.uCoronaColor.value.copy(coronaHigh).lerp(coronaLow, warmth);

    const scaleBoost = 1.0 + warmth * 0.34;
    this.billboard.scale.setScalar(scaleBoost);
  }

  dispose() {
    this.billboard.geometry.dispose();
    this.billboard.material.dispose();
  }
}
