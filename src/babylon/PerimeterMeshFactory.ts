import {
  Scene,
  Mesh,
  MeshBuilder,
  StandardMaterial,
  Color3,
  Vector3,
  VertexData,
  TransformNode,
  DynamicTexture,
  type LinesMesh,
  type Observer,
} from '@babylonjs/core';
import type { PerimeterZoneConfig } from '../types';
import { MAX_ZONE_ANGLE, resolveZoneVisual, sectorArc, type ZoneVisual } from '../utils/perimeter';

/** Lift above the ground so the fan never z-fights with the terrain or a slab. */
const FILL_LIFT = 0.03;
/** Faintest the sweeping arc gets before it restarts at the apex. */
const RIPPLE_MIN_ALPHA = 0.05;

export interface PerimeterZoneMeshEntry {
  root: TransformNode;
  /** Sector fan; the tap target (metadata.perimeterZoneId) when pickable. */
  fill: Mesh;
  fillMat: StandardMaterial;
  fillTex: DynamicTexture;
  /** Crisp border: apex → arc → apex (arc only for a full disc). */
  outline: LinesMesh;
  /** Arc that sweeps outward from the apex while the zone pulses. */
  ripple: LinesMesh;
  pulseObserver: Observer<Scene> | null;
  visual: ZoneVisual;
  config: PerimeterZoneConfig;
}

export type PerimeterZoneMeshMap = Record<string, PerimeterZoneMeshEntry>;

export interface PerimeterZoneMeshOptions {
  /** Make the fan a tap target. The dashboard only does it when there is a camera to open. */
  pickable?: boolean;
}

/** Radial fade: brighter near the apex so overlapping zones stay readable. */
function createFadeTexture(scene: Scene, id: string): DynamicTexture {
  const size = 128;
  const tex = new DynamicTexture(`perimeter_fade_${id}`, { width: size, height: size }, scene, false);
  const ctx = tex.getContext() as CanvasRenderingContext2D;
  const g = ctx.createRadialGradient(size / 2, size / 2, 0, size / 2, size / 2, size / 2);
  g.addColorStop(0, 'rgba(255,255,255,1)');
  g.addColorStop(0.75, 'rgba(255,255,255,0.55)');
  g.addColorStop(1, 'rgba(255,255,255,0.35)');
  ctx.clearRect(0, 0, size, size);
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, size, size);
  tex.hasAlpha = true;
  tex.update();
  return tex;
}

function buildFan(scene: Scene, cfg: PerimeterZoneConfig): { mesh: Mesh; arc: Vector3[]; full: boolean } {
  const arc2d = sectorArc(cfg.angle, cfg.range);
  const radius = Math.hypot(arc2d[0].x, arc2d[0].z);
  const positions: number[] = [0, 0, 0];
  const uvs: number[] = [0.5, 0.5];
  for (const p of arc2d) {
    positions.push(p.x, 0, p.z);
    // Map the disc of `radius` onto the radial gradient texture
    uvs.push(0.5 + p.x / (2 * radius), 0.5 + p.z / (2 * radius));
  }
  const indices: number[] = [];
  for (let i = 1; i < arc2d.length; i++) indices.push(0, i, i + 1);

  const normals: number[] = [];
  VertexData.ComputeNormals(positions, indices, normals);
  const data = new VertexData();
  data.positions = positions;
  data.indices = indices;
  data.uvs = uvs;
  data.normals = normals;

  const mesh = new Mesh(`perimeter_fill_${cfg.id}`, scene);
  data.applyToMesh(mesh);
  const arc = arc2d.map((p) => new Vector3(p.x, 0, p.z));
  return { mesh, arc, full: cfg.angle >= MAX_ZONE_ANGLE - 1e-6 };
}

export function createPerimeterZoneMesh(
  scene: Scene,
  cfg: PerimeterZoneConfig,
  options: PerimeterZoneMeshOptions = {},
): PerimeterZoneMeshEntry {
  const root = new TransformNode(`perimeter_zone_${cfg.id}`, scene);
  // Root sits exactly on the configured point (the editor's move gizmo reads it back)
  root.position = new Vector3(cfg.position.x, cfg.position.y, cfg.position.z);
  root.rotation.y = cfg.rotationY;

  const { mesh: fill, arc, full } = buildFan(scene, cfg);
  const fillTex = createFadeTexture(scene, cfg.id);
  const fillMat = new StandardMaterial(`perimeter_fill_mat_${cfg.id}`, scene);
  fillMat.disableLighting = true;
  fillMat.opacityTexture = fillTex;
  fillMat.backFaceCulling = false;
  fillMat.specularColor = Color3.Black();
  // Translucent ground decals: don't write depth, or overlapping zones cut each other out
  fillMat.disableDepthWrite = true;
  fill.material = fillMat;
  fill.parent = root;
  fill.position.y = FILL_LIFT;
  fill.isPickable = options.pickable ?? false;
  fill.metadata = { perimeterZoneId: cfg.id };

  const outlinePoints = full ? arc : [Vector3.Zero(), ...arc, Vector3.Zero()];
  const outline = MeshBuilder.CreateLines(`perimeter_outline_${cfg.id}`, { points: outlinePoints }, scene);
  outline.parent = root;
  outline.position.y = FILL_LIFT + 0.005;
  outline.isPickable = false;

  const ripple = MeshBuilder.CreateLines(`perimeter_ripple_${cfg.id}`, { points: arc }, scene);
  ripple.parent = root;
  ripple.position.y = FILL_LIFT + 0.01;
  ripple.isPickable = false;
  ripple.isVisible = false;

  const entry: PerimeterZoneMeshEntry = {
    root, fill, fillMat, fillTex, outline, ripple, pulseObserver: null, visual: resolveZoneVisual(false, false), config: cfg,
  };
  restyle(scene, entry, entry.visual);
  return entry;
}

function restyle(scene: Scene, entry: PerimeterZoneMeshEntry, visual: ZoneVisual): void {
  entry.visual = visual;
  const color = Color3.FromHexString(visual.color);
  entry.fillMat.emissiveColor = color;
  entry.fillMat.diffuseColor = color;
  entry.fillMat.alpha = visual.alpha;
  entry.outline.color = color;
  entry.outline.alpha = Math.min(1, visual.alpha * 2.4);
  entry.ripple.color = color;

  entry.pulseObserver?.remove();
  entry.pulseObserver = null;
  entry.ripple.isVisible = false;
  if (visual.pulseHz <= 0) return;

  // Only pulsing zones run a per-frame observer — the wall tablet's GPU is modest
  const start = performance.now();
  entry.ripple.isVisible = true;
  entry.pulseObserver = scene.onBeforeRenderObservable.add(() => {
    const phase = (((performance.now() - start) / 1000) * visual.pulseHz) % 1;
    const breath = 0.5 + 0.5 * Math.cos(phase * 2 * Math.PI);
    entry.fillMat.alpha = visual.alpha * (0.45 + 0.55 * breath);
    entry.outline.alpha = Math.min(1, visual.alpha * 2.4 * (0.6 + 0.4 * breath));
    // The arc sweeps from the apex to the rim and fades as it goes
    const s = Math.max(0.02, phase);
    entry.ripple.scaling.set(s, 1, s);
    entry.ripple.alpha = Math.max(RIPPLE_MIN_ALPHA, 1 - phase);
  });
}

/**
 * Recolor the zone and start/stop its pulse. Visuals come from a fixed table
 * (resolveZoneVisual), so an identical one means nothing to do — the running
 * pulse keeps its phase instead of restarting on every unrelated state update.
 */
export function applyPerimeterZoneVisual(scene: Scene, entry: PerimeterZoneMeshEntry, visual: ZoneVisual): void {
  if (entry.visual === visual) return;
  restyle(scene, entry, visual);
}

export function removePerimeterZoneMesh(map: PerimeterZoneMeshMap, id: string): void {
  const entry = map[id];
  if (!entry) return;
  entry.pulseObserver?.remove();
  entry.fill.dispose();
  entry.outline.dispose();
  entry.ripple.dispose();
  entry.root.dispose();
  entry.fillMat.dispose();
  entry.fillTex.dispose();
  delete map[id];
}

/** Dispose and recreate all zone meshes (editor use). */
export function rebuildAllPerimeterZoneMeshes(
  scene: Scene,
  map: PerimeterZoneMeshMap,
  list: PerimeterZoneConfig[],
  options: PerimeterZoneMeshOptions = {},
): void {
  Object.keys(map).forEach((id) => removePerimeterZoneMesh(map, id));
  for (const cfg of list) {
    map[cfg.id] = createPerimeterZoneMesh(scene, cfg, options);
  }
}
