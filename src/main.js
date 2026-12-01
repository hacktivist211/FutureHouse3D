// Self-hosted fonts (bundled into dist/ so GitHub Pages never depends on a third-party font CDN)
import '@fontsource/inter/latin-400.css';
import '@fontsource/inter/latin-500.css';
import '@fontsource/inter/latin-600.css';
import '@fontsource/playfair-display/latin-500.css';
import '@fontsource/playfair-display/latin-600.css';

const canvas = document.getElementById('viewport');
const loadingScreen = document.getElementById('loading-screen');
const loadingFill = document.getElementById('loading-fill');
const loadingStatus = document.getElementById('loading-status');

const updateProgress = (pct, msg = null) => {
  if (loadingFill) loadingFill.style.width = `${pct}%`;
  if (loadingStatus && msg) loadingStatus.textContent = msg;
};

const finishLoadingScreen = () => {
  requestAnimationFrame(() => {
    setTimeout(() => {
      loadingScreen?.classList.add('fade-out');
      setTimeout(() => loadingScreen?.remove(), 400);
    }, 120);
  });
};

const urlParams = new URLSearchParams(window.location.search);
if (urlParams.get('charTest') === '1') {
  import('./validation/CharacterValidationView.js').then(({ mountCharacterValidation }) => {
    mountCharacterValidation(canvas, updateProgress).then(finishLoadingScreen);
  });
} else {
  import('./engine/SceneManager.js').then(async ({ SceneManager }) => {
    const app = new SceneManager(canvas, updateProgress);
    await app.ready;

    // Expose read-only inspection & regression verification hook on window
    window.__FUTUREHOUSE3D__ = {
      getFloorCount: () => app.floorsData.length,
      getState: () => ({
        ...app.state,
        selectedFloor: app.floorManager.selectedFloor,
        hiddenFloors: [...app.floorManager.hiddenFloors]
      }),
      whenWorldReady: () => app._worldReadyPromise,
      setQualityProfile: (p) => app.setQualityProfile(p),
      getRendererStats: () => app.renderer.getStats(),
      getBatchStats: () => ({ batchedSourceMeshes: app._batchedSources || 0, renderBatches: app._batchCount || 0, pointLightPool: app.lighting.getPointLightPoolSize() }),
      debugFrameDraws: (withShadows = false) => {
        // Tally every renderBufferDirect call of one frame by top-level group and by material
        const r = app.renderer.renderer;
        const orig = r.renderBufferDirect;
        const byTop = {}; const byMat = {}; const byLayerKind = {}; let total = 0;
        r.renderBufferDirect = function (camera, scene, geometry, material, object, group) {
          total++;
          let t = object; while (t.parent && t.parent !== app.scene) t = t.parent;
          let t2 = object; while (t2.parent && t2.parent !== t) t2 = t2.parent;
          const tk = t === object ? `(scene child) ${object.name || object.type}` : `${t.name || t.type}/${t2 === object ? '(direct)' : (t2.name || t2.type)}`;
          byTop[tk] = (byTop[tk] || 0) + 1;
          const mk = `${material.type}:${material.name || ''}${material.transparent ? ':T' : ''}${material.side === 2 ? ':DS' : ''}`;
          byMat[mk] = (byMat[mk] || 0) + 1;
          const lk = `${camera.isCubeCamera ? 'cube' : camera.type}|${object.userData?.renderBatch ? 'batch' : 'mesh'}`;
          byLayerKind[lk] = (byLayerKind[lk] || 0) + 1;
          return orig.apply(this, arguments);
        };
        const prevShadow = r.shadowMap.needsUpdate;
        r.shadowMap.needsUpdate = withShadows;
        try { app.renderer.render(app.scene, app.camera); } finally { r.renderBufferDirect = orig; r.shadowMap.needsUpdate = prevShadow; }
        const top = (o) => Object.fromEntries(Object.entries(o).sort((a, b) => b[1] - a[1]).slice(0, 25));
        return { total, byTop: top(byTop), byMat: top(byMat), byLayerKind };
      },
      debugDrawBreakdown: () => {
        // Visible mesh count (≈ draw calls before frustum culling) per top-level group and per 2nd-level child
        const out = {};
        for (const top of app.scene.children) {
          if (!top.visible) continue;
          const key = top.name || top.type;
          let n = 0; const sub = {};
          top.traverseVisible((o) => {
            if (!o.isMesh && !o.isLine && !o.isPoints && !o.isSprite) return;
            n++;
            let c = o; while (c.parent && c.parent !== top) c = c.parent;
            const sk = c === o ? '(direct)' : (c.name || c.type);
            sub[sk] = (sub[sk] || 0) + 1;
          });
          if (n) out[key] = { n, sub: Object.fromEntries(Object.entries(sub).sort((a, b) => b[1] - a[1]).slice(0, 8)) };
        }
        return out;
      },
      debugPrograms: () => {
        const progs = app.renderer.renderer.info.programs || [];
        const byName = {};
        for (const p of progs) byName[p.name] = (byName[p.name] || 0) + 1;
        const lights = {};
        app.scene.traverse((o) => { if (o.isLight) lights[o.type] = (lights[o.type] || 0) + (o.visible ? 1 : 0); });
        return { programs: progs.length, byName, lights, sample: progs.slice(0, 3).map((p) => p.cacheKey.slice(0, 400)) };
      },
      getSceneBreakdown: () => {
        const groups = [];
        for (const child of app.scene.children) {
          let meshes = 0, tris = 0;
          child.traverse((o) => {
            if (!o.isMesh) return;
            const g = o.geometry;
            const t = g?.index ? g.index.count / 3 : (g?.attributes?.position?.count || 0) / 3;
            const mult = o.isInstancedMesh ? (o.count || 1) : 1;
            meshes += o.isInstancedMesh ? 1 : 1;
            tris += Math.round(t * mult);
          });
          if (meshes > 0 || tris > 0) groups.push({ name: child.name || child.type, meshes, tris });
        }
        return groups.sort((a, b) => b.tris - a.tris);
      },
      getOccludedBuildings: () => app.occlusion.getActiveOccludedIds(),
      getBuildingOpacities: () => app.occlusion.buildings.map((b) => ({
        id: b.id,
        visible: b.group.visible,
        opacity: Number(b.opacity.toFixed(2))
      })),
      getCameraPose: () => ({
        position: app.camera.position.toArray().map((n) => Number(n.toFixed(2))),
        target: app.controls.orbit.target.toArray().map((n) => Number(n.toFixed(2)))
      }),
      getDoorStates: () => (app.doorBuilder?.doorRecords || []).slice(0, 6).map((d) => ({
        id: d.id,
        fl: d.floorNumber,
        amt: Number(d.openAmount.toFixed(2)),
        tgt: d.targetOpen,
        rot: Number((d.pivot?.rotation?.y ?? 0).toFixed(2))
      })),
      orbitToAngle: (azDeg, elevDeg = 22, dist = 19) => {
        const az = (azDeg * Math.PI) / 180;
        const el = (elevDeg * Math.PI) / 180;
        const target = app.controls.orbit.target;
        const rHoriz = dist * Math.cos(el);
        app.camera.position.set(
          target.x + rHoriz * Math.sin(az),
          target.y + dist * Math.sin(el),
          target.z + rHoriz * Math.cos(az)
        );
        app.controls.orbit.update();
        app.markDirty();
      }
    };

    finishLoadingScreen();
  });
}
