import {
  Scene,
  Mesh,
  MeshBuilder,
  StandardMaterial,
  Color3,
  Vector3,
  TransformNode,
  DynamicTexture,
  Texture,
  type Observer,
} from '@babylonjs/core';
import { CANVAS_FONT } from './fonts';
import type { GatePathConfig, HAState } from '../types';
import { formatCountdown, pointAlongPath, timerRemainingMs } from '../utils/perimeter';

/** Apple system green (dark appearance). */
const PATH_COLOR = '#30d158';
const RIBBON_WIDTH = 0.7;
/** Lift above the ground (paths are often drawn on paving that sits on the lawn). */
const RIBBON_LIFT = 0.04;
/** Distance between two chevrons along the path (m). */
const CHEVRON_SPACING = 0.9;
/** Chevrons drift toward the door at this speed (m/s). */
const FLOW_SPEED = 0.8;
const LABEL_HEIGHT = 1.5;
const LABEL_W = 1.2;
const LABEL_H = 0.45;
const TEX_W = 512;
const TEX_H = 192;
/** Same distance scaling as the room labels, so it stays readable from the overview. */
const SCALE_REF_DISTANCE = 9;
const MAX_LABEL_SCALE = 6;

export interface GatePathMeshEntry {
  root: TransformNode;
  ribbon: Mesh;
  ribbonMat: StandardMaterial;
  ribbonTex: DynamicTexture;
  label: Mesh;
  labelMat: StandardMaterial;
  labelTex: DynamicTexture;
  /** Runs only while the timer is active or paused. */
  observer: Observer<Scene> | null;
  /** Latest timer state; the countdown is recomputed from it every frame. */
  state: HAState | undefined;
  drawnText: string;
  /** Editor preview: always shown with a static label instead of a countdown. */
  preview: boolean;
  config: GatePathConfig;
}

export type GatePathMeshMap = Record<string, GatePathMeshEntry>;

function createChevronTexture(scene: Scene, id: string): DynamicTexture {
  const w = 128;
  const h = 64;
  const tex = new DynamicTexture(`gate_path_tex_${id}`, { width: w, height: h }, scene, true);
  const ctx = tex.getContext() as CanvasRenderingContext2D;
  ctx.clearRect(0, 0, w, h);
  // Faint strip so the whole path reads as a lane, chevrons on top point toward the door (+u)
  ctx.fillStyle = 'rgba(255,255,255,0.28)';
  ctx.fillRect(0, 0, w, h);
  ctx.strokeStyle = 'rgba(255,255,255,1)';
  ctx.lineWidth = 12;
  ctx.lineJoin = 'round';
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(44, 12);
  ctx.lineTo(80, h / 2);
  ctx.lineTo(44, h - 12);
  ctx.stroke();
  tex.hasAlpha = true;
  tex.wrapU = Texture.WRAP_ADDRESSMODE;
  tex.wrapV = Texture.CLAMP_ADDRESSMODE;
  tex.update();
  return tex;
}

function roundRect(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

function drawLabel(entry: GatePathMeshEntry, countdown: string, paused: boolean): void {
  const text = `${countdown}|${paused}`;
  if (text === entry.drawnText) return;
  entry.drawnText = text;
  const ctx = entry.labelTex.getContext() as CanvasRenderingContext2D;
  ctx.clearRect(0, 0, TEX_W, TEX_H);
  roundRect(ctx, 8, 8, TEX_W - 16, TEX_H - 16, (TEX_H - 16) / 2);
  ctx.fillStyle = 'rgba(28, 28, 30, 0.82)';
  ctx.fill();
  ctx.lineWidth = 4;
  ctx.strokeStyle = PATH_COLOR;
  ctx.stroke();

  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillStyle = 'rgba(235, 235, 245, 0.7)';
  ctx.font = `600 34px ${CANVAS_FONT}`;
  ctx.fillText(paused ? `${entry.config.label} · paused` : entry.config.label, TEX_W / 2, 62);
  ctx.fillStyle = PATH_COLOR;
  ctx.font = `700 72px ${CANVAS_FONT}`;
  ctx.fillText(countdown, TEX_W / 2, 126);
  entry.labelTex.update();
}

/** Left/right edges of a flat strip following the points (no miter: paths turn gently). */
function ribbonEdges(points: Vector3[]): [Vector3[], Vector3[]] {
  const left: Vector3[] = [];
  const right: Vector3[] = [];
  for (let i = 0; i < points.length; i++) {
    const from = points[Math.max(0, i - 1)];
    const to = points[Math.min(points.length - 1, i + 1)];
    const dir = to.subtract(from);
    dir.y = 0;
    if (dir.lengthSquared() < 1e-8) dir.set(0, 0, 1);
    dir.normalize();
    const side = new Vector3(-dir.z, 0, dir.x).scale(RIBBON_WIDTH / 2);
    left.push(points[i].add(side));
    right.push(points[i].subtract(side));
  }
  return [left, right];
}

/** Null when the path has fewer than two points (nothing to draw yet). */
export function createGatePathMesh(scene: Scene, cfg: GatePathConfig): GatePathMeshEntry | null {
  if (cfg.points.length < 2) return null;
  const root = new TransformNode(`gate_path_${cfg.id}`, scene);
  const pts = cfg.points.map((p) => new Vector3(p.x, p.y + RIBBON_LIFT, p.z));

  let length = 0;
  for (let i = 1; i < pts.length; i++) length += Vector3.Distance(pts[i - 1], pts[i]);

  const ribbon = MeshBuilder.CreateRibbon(`gate_path_ribbon_${cfg.id}`, { pathArray: ribbonEdges(pts), sideOrientation: Mesh.DOUBLESIDE }, scene);
  ribbon.parent = root;
  ribbon.isPickable = false;
  const ribbonTex = createChevronTexture(scene, cfg.id);
  // CreateRibbon spreads u over the whole path; repeat the chevron every CHEVRON_SPACING metres
  ribbonTex.uScale = Math.max(1, length / CHEVRON_SPACING);
  const ribbonMat = new StandardMaterial(`gate_path_mat_${cfg.id}`, scene);
  const green = Color3.FromHexString(PATH_COLOR);
  ribbonMat.disableLighting = true;
  ribbonMat.emissiveColor = green;
  ribbonMat.diffuseColor = green;
  ribbonMat.opacityTexture = ribbonTex;
  ribbonMat.backFaceCulling = false;
  ribbonMat.disableDepthWrite = true;
  ribbonMat.specularColor = Color3.Black();
  ribbon.material = ribbonMat;
  // The scene's glow blurs emissive meshes into a flat band, which would hide the chevrons
  scene.getGlowLayerByName('glow')?.addExcludedMesh(ribbon);

  const labelTex = new DynamicTexture(`gate_path_label_tex_${cfg.id}`, { width: TEX_W, height: TEX_H }, scene, true);
  labelTex.hasAlpha = true;
  const labelMat = new StandardMaterial(`gate_path_label_mat_${cfg.id}`, scene);
  labelMat.diffuseTexture = labelTex;
  labelMat.emissiveTexture = labelTex;
  labelMat.useAlphaFromDiffuseTexture = true;
  labelMat.disableLighting = true;
  labelMat.backFaceCulling = false;
  labelMat.specularColor = Color3.Black();
  const label = MeshBuilder.CreatePlane(`gate_path_label_${cfg.id}`, { width: LABEL_W, height: LABEL_H }, scene);
  label.parent = root;
  const mid = pointAlongPath(cfg.points, 0.5) ?? cfg.points[0];
  label.position = new Vector3(mid.x, mid.y + LABEL_HEIGHT, mid.z);
  label.billboardMode = Mesh.BILLBOARDMODE_ALL;
  label.material = labelMat;
  label.isPickable = false;

  root.setEnabled(false);
  return {
    root, ribbon, ribbonMat, ribbonTex, label, labelMat, labelTex, observer: null, state: undefined, drawnText: '', preview: false, config: cfg,
  };
}

/** Show the path while its timer runs (frozen while paused), hide it otherwise. */
export function applyGatePathState(scene: Scene, entry: GatePathMeshEntry, state: HAState | undefined): void {
  entry.state = state;
  const running = state?.state === 'active' || state?.state === 'paused';
  if (!running) {
    entry.observer?.remove();
    entry.observer = null;
    entry.root.setEnabled(false);
    return;
  }

  entry.root.setEnabled(true);
  const update = () => {
    if (entry.preview) {
      drawLabel(entry, 'Timer', false);
      return;
    }
    const s = entry.state;
    const paused = s?.state === 'paused';
    const left = timerRemainingMs(s, Date.now());
    drawLabel(entry, left === null ? '–:––' : formatCountdown(left), paused);
  };
  update();
  if (entry.observer) return;

  let last = performance.now();
  entry.observer = scene.onBeforeRenderObservable.add(() => {
    const now = performance.now();
    const dt = (now - last) / 1000;
    last = now;
    if (entry.state?.state !== 'paused') {
      // Negative offset slides the chevrons toward the end of the path (the door)
      entry.ribbonTex.uOffset -= (FLOW_SPEED / CHEVRON_SPACING) * dt;
    }
    update();

    const cam = scene.activeCamera;
    if (!cam) return;
    const dist = Vector3.Distance(cam.globalPosition, entry.label.getAbsolutePivotPoint());
    const k = Math.min(MAX_LABEL_SCALE, Math.max(1, dist / SCALE_REF_DISTANCE));
    if (Math.abs(entry.label.scaling.x - k) >= 0.01) entry.label.scaling.setAll(k);
  });
}

/** Editor preview: the path stays visible and flowing, with no timer behind it. */
export function showGatePathPreview(scene: Scene, entry: GatePathMeshEntry): void {
  entry.preview = true;
  applyGatePathState(scene, entry, { entity_id: entry.config.timerEntityId, state: 'active', attributes: {} });
}

export function removeGatePathMesh(map: GatePathMeshMap, id: string): void {
  const entry = map[id];
  if (!entry) return;
  entry.observer?.remove();
  entry.ribbon.dispose();
  entry.label.dispose();
  entry.root.dispose();
  entry.ribbonMat.dispose();
  entry.ribbonTex.dispose();
  entry.labelMat.dispose();
  entry.labelTex.dispose();
  delete map[id];
}

/** Dispose and recreate all path meshes (editor use). Paths with < 2 points are skipped. */
export function rebuildAllGatePathMeshes(scene: Scene, map: GatePathMeshMap, list: GatePathConfig[]): void {
  Object.keys(map).forEach((id) => removeGatePathMesh(map, id));
  for (const cfg of list) {
    const entry = createGatePathMesh(scene, cfg);
    if (entry) map[cfg.id] = entry;
  }
}
