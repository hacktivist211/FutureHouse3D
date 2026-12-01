import { defineConfig } from 'vite';

// Every three/examples module the app imports (statically or lazily). Declaring them up front means
// Vite pre-bundles them once at dev-server start instead of discovering e.g. GLTFLoader when the
// guided tour first opens, re-optimising and force-reloading the page mid-session.
const THREE_EXAMPLES = [
  'three/examples/jsm/controls/OrbitControls.js',
  'three/examples/jsm/environments/RoomEnvironment.js',
  'three/examples/jsm/geometries/RoundedBoxGeometry.js',
  'three/examples/jsm/loaders/GLTFLoader.js',
  'three/examples/jsm/libs/meshopt_decoder.module.js',
  'three/examples/jsm/objects/Sky.js',
  'three/examples/jsm/postprocessing/EffectComposer.js',
  'three/examples/jsm/postprocessing/OutputPass.js',
  'three/examples/jsm/postprocessing/RenderPass.js',
  'three/examples/jsm/postprocessing/SMAAPass.js',
  'three/examples/jsm/postprocessing/UnrealBloomPass.js',
  'three/examples/jsm/utils/BufferGeometryUtils.js'
];

export default defineConfig({
  // Relative base: the same build works at https://<user>.github.io/<repo>/ and at a domain root.
  // Override with VITE_BASE=/repo-name/ if absolute asset URLs are ever required.
  base: process.env.VITE_BASE || './',
  optimizeDeps: {
    include: ['three', 'suncalc', ...THREE_EXAMPLES]
  },
  build: {
    outDir: 'dist',
    target: 'es2020', // Safari 14+/Chrome 87+: covers iPad 7th gen and older Samsung Chrome builds
    assetsInlineLimit: 4096,
    chunkSizeWarningLimit: 800,
    reportCompressedSize: false,
    rollupOptions: {
      output: {
        manualChunks(id) {
          // glTF loader + meshopt decoder are only needed once the guided tour starts
          if (id.includes('three/examples/jsm/loaders/') || id.includes('three/examples/jsm/libs/meshopt')) return 'vendor-gltf';
          if (id.includes('node_modules/three')) return 'vendor-three';
          if (id.includes('node_modules/suncalc')) return 'vendor-astro';
          if (id.includes('/src/guidedtour/')) return 'guidedtour';
          if (id.includes('/src/interiors/') || id.includes('/src/assets/')) return 'interiors';
          if (id.includes('/src/world/')) return 'world';
        }
      }
    }
  },
  server: {
    port: 5173,
    open: false,
    // Pre-transform the startup graph while the browser is still connecting
    warmup: {
      clientFiles: ['./src/main.js', './src/engine/SceneManager.js', './src/interiors/MaterialManager.js']
    },
    watch: {
      // Large reference material and build output never need watching
      ignored: ['**/dist/**', '**/documentation/**', '**/scripts/**']
    }
  },
  preview: {
    port: 4173
  }
});
