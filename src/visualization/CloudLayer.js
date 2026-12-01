import * as THREE from 'three';

/**
 * Dual-strata procedural volumetric-style Sky Cloud Dome:
 * - Upper wispy high-altitude cirrus streaks
 * - Lower sculpted cumulus billows with sunward bright crowns, cooler self-shaded undersides,
 *   forward Mie silver lining, sunset coral rim warmth, and subtle lunar illumination at night.
 */
export class CloudLayer {
  constructor() {
    this.uniforms = {
      uTime: { value: 0 },
      uSunDir: { value: new THREE.Vector3(0, 1, 0) },
      uMoonDir: { value: new THREE.Vector3(0, -1, 0) },
      uSunColor: { value: new THREE.Color(0xfff1d6) },
      uAmbientColor: { value: new THREE.Color(0xb9d2eb) },
      uCloudOpacity: { value: 0.78 },
      uNightMix: { value: 0.0 },
      uMoonLight: { value: 0.35 }
    };

    const vertexShader = `
      varying vec3 vWorldDir;
      void main() {
        vWorldDir = normalize(position);
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }
    `;

    const fragmentShader = `
      uniform float uTime;
      uniform vec3 uSunDir;
      uniform vec3 uMoonDir;
      uniform vec3 uSunColor;
      uniform vec3 uAmbientColor;
      uniform float uCloudOpacity;
      uniform float uNightMix;
      uniform float uMoonLight;
      varying vec3 vWorldDir;

      float hash(vec2 p) {
        return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453123);
      }

      float noise(vec2 p) {
        vec2 i = floor(p);
        vec2 f = fract(p);
        vec2 u = f * f * (3.0 - 2.0 * f);
        return mix(
          mix(hash(i + vec2(0.0, 0.0)), hash(i + vec2(1.0, 0.0)), u.x),
          mix(hash(i + vec2(0.0, 1.0)), hash(i + vec2(1.0, 1.0)), u.x),
          u.y
        );
      }

      float fbm(vec2 p) {
        float val = 0.0;
        float amp = 0.52;
        mat2 rot = mat2(0.80, -0.60, 0.60, 0.80);
        for (int i = 0; i < 5; i++) {
          val += amp * noise(p);
          p = rot * p * 2.04 + vec2(1.7, 9.2);
          amp *= 0.5;
        }
        return val;
      }

      void main() {
        vec3 dir = normalize(vWorldDir);
        if (dir.y < 0.015) discard;

        // Perspective ceiling plane projection (prevents polar seams)
        float invY = 1.0 / (dir.y + 0.13);
        vec2 uv = dir.xz * invY * 1.10;
        vec2 windSlow = vec2(uTime * 0.0075, uTime * 0.0028);
        vec2 windFast = vec2(uTime * 0.0125, -uTime * 0.0036);

        // 1. Fair-weather cumulus billows
        float nBase = fbm(uv * 1.12 + windSlow);
        float nPuff = fbm(uv * 2.65 - windFast + nBase * 0.65);
        float cumulusRaw = nBase * 0.66 + nPuff * 0.44;
        float cumulusDensity = smoothstep(0.37, 0.78, cumulusRaw);

        // Self-shadowing thickness gradient (crown bright vs belly cool-gray)
        float crown = smoothstep(0.42, 0.86, nBase * 0.55 + (1.0 - nPuff) * 0.45);

        // 2. High wispy cirrus streaks
        vec2 cirrusUv = vec2(uv.x * 2.2 + nBase * 0.5, uv.y * 0.55) + windSlow * 0.45;
        float cirrus = smoothstep(0.54, 0.82, fbm(cirrusUv * 1.45)) * 0.36;

        float totalDensity = clamp(cumulusDensity + cirrus * (1.0 - cumulusDensity * 0.6), 0.0, 1.0);
        float horizonFade = smoothstep(0.015, 0.12, dir.y);
        float alpha = totalDensity * horizonFade * uCloudOpacity;
        if (alpha < 0.005) discard;

        // Forward Mie glow around Sun + soft moonlight silver rim
        float sunCos = max(dot(dir, normalize(uSunDir)), 0.0);
        float moonCos = max(dot(dir, normalize(uMoonDir)), 0.0);
        float sunSilver = pow(sunCos, 7.0) * 0.62 * (1.0 - uNightMix);
        float moonSilver = pow(moonCos, 10.0) * 0.45 * uNightMix * uMoonLight;

        vec3 dayShadow = mix(uAmbientColor * 0.76, vec3(0.76, 0.83, 0.92), 0.55);
        vec3 dayLit = mix(vec3(0.98, 0.985, 1.0), uSunColor, 0.24);
        vec3 dayCol = mix(dayShadow, dayLit, clamp(0.28 + 0.72 * crown, 0.0, 1.0));

        vec3 nightShadow = vec3(0.06, 0.085, 0.145);
        vec3 nightLit = vec3(0.20, 0.26, 0.38) * (0.45 + 0.55 * uMoonLight);
        vec3 nightCol = mix(nightShadow, nightLit, crown);

        vec3 baseCol = mix(dayCol, nightCol, uNightMix);
        vec3 col = baseCol + uSunColor * (sunSilver * 0.68) + vec3(0.72, 0.82, 0.98) * moonSilver;

        gl_FragColor = vec4(col, alpha);
      }
    `;

    const geo = new THREE.SphereGeometry(850, 48, 24, 0, Math.PI * 2, 0, Math.PI * 0.52);
    const mat = new THREE.ShaderMaterial({
      uniforms: this.uniforms,
      vertexShader,
      fragmentShader,
      transparent: true,
      depthWrite: false,
      side: THREE.BackSide,
      fog: false
    });

    this.mesh = new THREE.Mesh(geo, mat);
    this.mesh.name = 'ProceduralCloudDome';
    this.mesh.renderOrder = -2;
  }

  /**
   * Subtle atmospheric sun-attenuation factor (0.93..1.0) simulating passing cloud wisps
   * without abrupt darkening or brightness pumping.
   */
  getCloudSunFactor() {
    const t = this.uniforms.uTime.value;
    const wave = Math.sin(t * 0.18) * 0.5 + 0.5;
    return 0.94 + 0.06 * wave;
  }

  update(dt, { sunDir, moonDir, sunColor, ambientColor, nightMix, cloudOpacity, moonLight = 0.35 }) {
    this.uniforms.uTime.value += dt;
    this.uniforms.uSunDir.value.copy(sunDir);
    if (moonDir) this.uniforms.uMoonDir.value.copy(moonDir);
    this.uniforms.uSunColor.value.copy(sunColor);
    this.uniforms.uAmbientColor.value.copy(ambientColor);
    this.uniforms.uNightMix.value = nightMix;
    this.uniforms.uCloudOpacity.value = cloudOpacity;
    this.uniforms.uMoonLight.value = moonLight;
  }

  dispose() {
    this.mesh.geometry.dispose();
    this.mesh.material.dispose();
  }
}
