import * as THREE from "three";
import { RoundedBoxGeometry } from "three/addons/geometries/RoundedBoxGeometry.js";
import type {
  DeskCharacter,
  DeskComponent,
  DeskComponentPart,
  DeskCutaway,
  DeskFrame,
  DeskLocation,
  Vec3,
} from "@code2verse/node-shared/c2dCameraEdit";

// TS port of Code2Verse tools/previs_web job_scene.mjs + components.mjs + visibility.mjs (the official whitebox renderer),
// so the desk shows the same geometry, colours, cutaways and camera model. Differences on purpose: the desk owns its
// WebGLRenderer (GPU, any driver), returns nothing per frame, takes Y-up cameras and has no depth-of-field pass.

/** sha256 of job_scene.mjs ‖ components.mjs ‖ visibility.mjs at the time of the port; compared with desk.rendererSceneSha. */
export const PORTED_FROM_SHA = "6af7db38f2e7eb37293b18eceddc54f01eb788f233c4a0b32b0bbc03c6cbee36";

export type DeskCameraPose = { pos: Vec3; look: Vec3; fov: number; roll?: number };

const xyz = (vector: readonly number[]): Vec3 => [vector[0]!, vector[2]!, vector[1]!];

/** job_scene's sun sits at look target + this offset (Y-up). */
const SUN_OFFSET = new THREE.Vector3(-12, 35, 18);

// ---- visibility.mjs ----

export function applyComponentVisibility(components: Map<string, THREE.Object3D>, hidden: string[] = [], hiddenParts: Record<string, string[]> = {}) {
  const hiddenSet = new Set(Array.isArray(hidden) ? hidden : []);
  const partsMap = hiddenParts && typeof hiddenParts === "object" ? hiddenParts : {};
  for (const [id, object] of components) {
    const wholeHidden = hiddenSet.has(id);
    object.visible = !wholeHidden;
    const rawRoles = partsMap[id];
    const hiddenRoles = Array.isArray(rawRoles) && rawRoles.length ? new Set(rawRoles) : null;
    for (const child of object.children ?? []) {
      const role = child.userData?.role as string | undefined;
      child.visible = !wholeHidden && !(hiddenRoles && role && hiddenRoles.has(role));
    }
  }
}

export function partColor(part: DeskComponentPart | undefined, rgb?: number[] | null): number[] {
  if (rgb && !["direction", "support", "chest_stripe"].includes(part?.role ?? "")) {
    return rgb;
  }
  const g = part?.gray ?? 0.55;
  return [g, g, g];
}

export function shadowExtentForLocation(loc: DeskLocation | undefined) {
  const type = loc?.type;
  if (type === "room" || type === "corridor" || type === "vehicle_interior") {
    const w = Number(loc?.size?.width_m) || 10;
    const d = Number(loc?.size?.depth_m) || 10;
    return Math.max(8, Math.min(14, Math.max(w, d) * 0.75));
  }
  return 25;
}

// ---- The two looks that are not the official render: the dark plan view, and the hologram of the scene overview ----

const night = new THREE.Color(0x0a1120);
const holoEdge = new THREE.LineBasicMaterial({ color: 0x5fb4ff, transparent: true, opacity: 0.34 });

/** Dark glass with lit edges; people keep their own colour so they can be told apart. */
function holoSurface(mesh: THREE.Mesh, rgb?: number[] | null) {
  const own = rgb ? new THREE.Color(rgb[0], rgb[1], rgb[2]) : null;
  (mesh.material as THREE.Material).dispose();
  mesh.material = new THREE.MeshBasicMaterial({
    color: own ?? 0x16294a, transparent: true, opacity: own ? 0.62 : 0.42, depthWrite: Boolean(own), polygonOffset: true, polygonOffsetFactor: 1, polygonOffsetUnits: 1,
  });
  mesh.castShadow = mesh.receiveShadow = false;
  const edges = new THREE.LineSegments(new THREE.EdgesGeometry(mesh.geometry, 32), holoEdge);
  edges.raycast = () => {};
  mesh.add(edges);
}

/** A camera in the room: a wire pyramid as wide as its picture. */
export class CameraMark extends THREE.LineSegments<THREE.BufferGeometry, THREE.LineBasicMaterial> {
  constructor(color: number, opacity = 1) {
    super(new THREE.BufferGeometry(), new THREE.LineBasicMaterial({ color, transparent: true, opacity, depthTest: false }));
    this.geometry.setAttribute("position", new THREE.BufferAttribute(new Float32Array(66), 3));
    this.frustumCulled = false;
    this.renderOrder = 3;
  }

  place(pose: DeskCameraPose, aspect: number, depth: number) {
    const h = Math.tan(pose.fov * Math.PI / 360) * depth, w = h * aspect;
    const corners = [[w, h], [-w, h], [-w, -h], [w, -h]].map(([x, y]) => new THREE.Vector3(x, y, depth));
    const eye = new THREE.Vector3();
    const roof = [new THREE.Vector3(w * 0.4, h * 1.12, depth), new THREE.Vector3(-w * 0.4, h * 1.12, depth), new THREE.Vector3(0, h * 1.5, depth)];
    const lines = [...corners.flatMap(corner => [eye, corner]), ...corners.flatMap((corner, i) => [corner, corners[(i + 1) % 4]!]), roof[0]!, roof[1]!, roof[1]!, roof[2]!, roof[2]!, roof[0]!];
    const position = this.geometry.getAttribute("position") as THREE.BufferAttribute;
    lines.forEach((point, i) => position.setXYZ(i, point.x, point.y, point.z));
    position.needsUpdate = true;
    this.position.set(...pose.pos);
    this.lookAt(pose.look[0], pose.look[1], pose.look[2]);
    this.rotateZ((pose.roll ?? 0) * Math.PI / 180);
  }

  dispose() {
    this.removeFromParent();
    this.geometry.dispose();
    this.material.dispose();
  }
}

// ---- components.mjs ----

export function componentMesh(component: DeskComponent, rgb?: number[] | null, hologram = false) {
  const group = new THREE.Group();
  for (const part of component.parts) {
    const [w, h, d] = part.size;
    let geometry: THREE.BufferGeometry;
    if (part.shape === "rounded_box") geometry = new RoundedBoxGeometry(w, h, d, 1, Math.min(w, h, d) * 0.16);
    else if (part.shape === "cylinder") {
      geometry = new THREE.CylinderGeometry(w / 2, w / 2, h, 8);
      geometry.scale(1, 1, d / w);
    } else if (part.shape === "wedge") {
      const shape = new THREE.Shape();
      shape.moveTo(-w / 2, -h / 2); shape.lineTo(w / 2, -h / 2); shape.lineTo(0, h / 2); shape.closePath();
      geometry = new THREE.ExtrudeGeometry(shape, { depth: d, bevelEnabled: false, steps: 1 });
      geometry.translate(0, 0, -d / 2);
    } else geometry = new THREE.BoxGeometry(w, h, d);
    const color = partColor(part, rgb);
    const isMarking = part.role === "road_marking";
    const surface = isMarking || ["road", "ground"].includes(component.kind);
    const polyOffset = isMarking ? -4 : -2;
    const mesh = new THREE.Mesh(geometry, new THREE.MeshLambertMaterial({
      color: new THREE.Color(color[0], color[1], color[2]), polygonOffset: surface, polygonOffsetFactor: polyOffset, polygonOffsetUnits: polyOffset,
    }));
    mesh.position.fromArray(part.center);
    mesh.rotation.set(...(part.rotation.map(THREE.MathUtils.degToRad) as Vec3), "ZYX");
    mesh.castShadow = mesh.receiveShadow = true;
    mesh.userData.role = part.role ?? "structure";
    mesh.userData.radius = w / 2;
    if (hologram) holoSurface(mesh, rgb);
    group.add(mesh);
  }
  return group;
}

export function disposeComponent(group: THREE.Object3D) {
  group.traverse((object) => {
    const mesh = object as THREE.Mesh;
    mesh.geometry?.dispose();
    if (mesh.material !== holoEdge) (mesh.material as THREE.Material | undefined)?.dispose();
  });
}

export function spinWheels(group: THREE.Object3D, distance: number) {
  for (const mesh of group.children) {
    if (mesh.userData.role === "wheel") mesh.rotation.y = distance / mesh.userData.radius;
  }
}

// ---- job_scene.mjs ----

export function configureRenderer(renderer: THREE.WebGLRenderer) {
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFShadowMap;
}

/** One location's whitebox scene; `applyFrame` + `applyCamera` mirror job_scene's per-frame update. */
export class DeskScene {
  readonly scene = new THREE.Scene();
  private readonly sun = new THREE.DirectionalLight(0xffffff, 1.7);
  private readonly ground: THREE.Mesh;
  private readonly hemisphere = new THREE.HemisphereLight(0xffffff, 0x777777, 1.7);
  private readonly geometry = new THREE.BoxGeometry(1, 1, 1);
  private readonly figures = new Map<string, THREE.Object3D>();
  private readonly boxes = new Map<string, THREE.Mesh>();
  private readonly components = new Map<string, THREE.Object3D>();
  private readonly componentKeys = new WeakMap<object, string>();
  private readonly day = new THREE.Color(0xb0b0b0);
  private readonly grid: THREE.GridHelper;
  private characters: Record<string, DeskCharacter>;
  private readonly hologram: boolean;

  constructor(location: DeskLocation, characters: Record<string, DeskCharacter>, hologram = false) {
    this.characters = characters;
    this.hologram = hologram;
    const { scene, sun } = this;
    this.ground = new THREE.Mesh(new THREE.PlaneGeometry(20000, 20000), new THREE.MeshLambertMaterial({ color: 0x888888 }));
    this.ground.rotation.x = -Math.PI / 2;
    this.ground.position.y = -0.012;
    this.ground.receiveShadow = true;
    const span = Math.ceil(Math.max(Number(location.size?.width_m) || 10, Number(location.size?.depth_m) || 10, 20) * 1.5 / 10) * 10;
    this.grid = new THREE.GridHelper(span, span, 0x2f6fb5, 0x1a2f50);
    Object.assign(this.grid.material, { transparent: true, opacity: 0.55, depthWrite: false });
    scene.add(this.ground, this.hemisphere, this.grid);
    this.asPlan(hologram);
    sun.castShadow = true;
    sun.shadow.mapSize.set(1024, 1024);
    sun.shadow.camera.far = 120;
    sun.shadow.bias = -0.0005;
    sun.shadow.normalBias = 0.02;
    // three's PCF turns its sample disk by screen-space noise, so with a radius the penumbra swims while the camera
    // moves; radius 0 keeps every tap on the same (texel-snapped, world-locked) spot.
    sun.shadow.radius = 0;
    scene.add(sun, sun.target);
    this.buildLocation(location);
  }

  /** Swap in a reloaded desk of the same shot (cameras changed; location and actors did not). */
  setCharacters(characters: Record<string, DeskCharacter>) {
    this.characters = characters;
  }

  /** The dark plan view with a metre grid, or (false) exactly what the official render shows. */
  asPlan(on: boolean) {
    this.scene.background = on ? night : this.day;
    this.ground.visible = !on;
    this.grid.visible = on;
  }

  private mesh(rgb: number[], own = false) {
    const object = new THREE.Mesh(this.geometry, new THREE.MeshLambertMaterial({ color: new THREE.Color(rgb[0], rgb[1], rgb[2]) }));
    object.castShadow = object.receiveShadow = true;
    if (this.hologram) holoSurface(object, own ? rgb : null);
    return object;
  }

  private buildLocation(location: DeskLocation) {
    const { sun, scene } = this;
    const shadowExtent = shadowExtentForLocation(location);
    sun.shadow.camera.left = sun.shadow.camera.bottom = -shadowExtent;
    sun.shadow.camera.right = sun.shadow.camera.top = shadowExtent;
    sun.shadow.camera.updateProjectionMatrix();
    for (const box of location.boxes ?? []) {
      const object = this.mesh([box.gray ?? 0.5, box.gray ?? 0.5, box.gray ?? 0.5]);
      const low = xyz(box.min), high = xyz(box.max);
      object.scale.set(...(high.map((value, axis) => value - low[axis]!) as Vec3));
      object.position.set(...(high.map((value, axis) => (value + low[axis]!) / 2) as Vec3));
      object.userData.base = object.position.clone();
      this.boxes.set(box.id, object);
      scene.add(object);
    }
    for (const item of location.components ?? []) {
      const object = componentMesh(item.component, null, this.hologram);
      object.userData.origin = item.position ?? [0, 0, 0];
      object.userData.yaw = item.yaw ?? 0;
      this.components.set(item.id, object);
      scene.add(object);
    }
  }

  // job_scene keys a figure on JSON.stringify([component, rgb]); frames come from one parsed payload, so cache per object.
  private figureKey(component: DeskComponent, rgb: number[] | undefined) {
    let key = this.componentKeys.get(component);
    if (key === undefined) {
      key = JSON.stringify(component);
      this.componentKeys.set(component, key);
    }
    return `${key}|${JSON.stringify(rgb ?? null)}`;
  }

  /** Actors, props and the cutaway of one frame; `cutaway` replaces the frame's own (computed for the camera it was sampled with). */
  applyFrame(frame: DeskFrame, cutaway?: DeskCutaway | null) {
    const { components, boxes, figures, scene } = this;
    const hidden = cutaway?.hidden ?? frame.hidden;
    const hiddenParts = cutaway?.hidden_parts ?? frame.hidden_parts;
    for (const [id, object] of components) {
      const transform = frame.component_transforms?.[id];
      object.position.fromArray(transform?.position ?? object.userData.origin);
      object.rotation.y = THREE.MathUtils.degToRad(transform?.yaw ?? object.userData.yaw);
      spinWheels(object, transform?.distance ?? 0);
    }
    applyComponentVisibility(components, hidden, hiddenParts);
    for (const [id, object] of boxes) {
      object.visible = !(hidden ?? []).includes(id);
      object.position.copy(object.userData.base);
      object.rotation.y = 0;
      const offset = frame.box_offsets?.[id];
      if (offset) object.position.add(new THREE.Vector3(...xyz(offset)));
      const boxTransform = frame.box_transforms?.[id];
      if (boxTransform) {
        object.position.fromArray(xyz(boxTransform.pos));
        object.rotation.y = -boxTransform.rot_z;
      }
    }
    for (const figure of figures.values()) figure.visible = false;
    for (const [id, state] of Object.entries(frame.chars ?? {})) {
      const character = this.characters[id];
      const component = state.component ?? (state.pose_a ? character?.pose_components?.[state.pose_a] : undefined);
      if (component) {
        const key = this.figureKey(component, state.rgb);
        let object = figures.get(id);
        if (!object || object.userData.key !== key) {
          if (object) { scene.remove(object); disposeComponent(object); }
          object = componentMesh(component, state.rgb ?? character?.rgb, this.hologram);
          object.userData.key = key;
          figures.set(id, object);
          scene.add(object);
        }
        object.visible = true;
        object.position.set(state.pos[0], state.elev ?? 0, state.pos[1]);
        object.rotation.y = -state.rot_z;
        continue;
      }
      let figure = figures.get(id) as THREE.Group | undefined;
      if (!figure || figure.userData.key !== undefined) {
        if (figure) { scene.remove(figure); disposeComponent(figure); }
        figure = new THREE.Group();
        figure.add(this.mesh([0.5, 0.5, 0.5], true), this.mesh([0.5, 0.5, 0.5], true), this.mesh([0.3, 0.3, 0.3], true));
        figures.set(id, figure);
        scene.add(figure);
      }
      figure.visible = true;
      const height = (character?.height ?? 1.75) * (state.height_factor ?? 1);
      const width = character?.radius ? character.radius * 2 : 0.4;
      const head = Math.min(0.3, height * 0.22);
      const [body, skull, nose] = figure.children as THREE.Mesh[];
      body!.scale.set(width, height - head, width * 0.7);
      body!.position.set(0, (height - head) / 2, 0);
      skull!.scale.set(head, head, head);
      skull!.position.set(0, height - head / 2, 0);
      nose!.scale.set(head * 0.45, head * 0.3, head * 0.5);
      nose!.position.set(0, height - head / 2, head * 0.7);
      const rgb = state.rgb ?? character?.rgb ?? [0.5, 0.5, 0.5];
      (body!.material as THREE.MeshLambertMaterial).color.setRGB(rgb[0]!, rgb[1]!, rgb[2]!);
      (skull!.material as THREE.MeshLambertMaterial).color.setRGB(rgb[0]!, rgb[1]!, rgb[2]!);
      figure.position.set(state.pos[0], state.elev ?? 0, state.pos[1]);
      figure.rotation.y = -state.rot_z;
    }
  }

  /** job_scene's camera model with a Y-up pose (the job's [x, z, y] swap is already undone by the sidecar). */
  applyCamera(camera: THREE.PerspectiveCamera, pose: DeskCameraPose) {
    camera.position.set(pose.pos[0], pose.pos[1], pose.pos[2]);
    const target = new THREE.Vector3(pose.look[0], pose.look[1], pose.look[2]);
    camera.up.set(0, 1, 0);
    if (Math.hypot(target.x - camera.position.x, target.z - camera.position.z) < 0.001) camera.up.set(0, 0, -1);
    camera.fov = pose.fov;
    camera.updateProjectionMatrix();
    camera.lookAt(target);
    camera.rotateZ(-(pose.roll ?? 0) * Math.PI / 180);
    this.aimSun(target);
  }

  /** job_scene's sun follows the look target. The desk re-renders while the camera moves, so the target is snapped to
   * whole shadow-map texels in light space: every world point keeps the same shadow texel and shadows stop crawling. */
  private aimSun(target: THREE.Vector3) {
    const { sun } = this;
    const shadow = sun.shadow.camera;
    const texel = (shadow.right - shadow.left) / sun.shadow.mapSize.x;
    const z = SUN_OFFSET.clone().normalize();
    const x = new THREE.Vector3(0, 1, 0).cross(z).normalize();
    const y = z.clone().cross(x);
    const snap = (value: number) => Math.round(value / texel) * texel;
    const snapped = x.multiplyScalar(snap(target.dot(x))).add(y.multiplyScalar(snap(target.dot(y)))).add(z.multiplyScalar(target.dot(z)));
    sun.position.copy(snapped).add(SUN_OFFSET);
    sun.target.position.copy(snapped);
  }

  dispose() {
    for (const object of [...this.boxes.values(), ...this.components.values(), ...this.figures.values()]) disposeComponent(object);
    this.geometry.dispose();
    this.ground.geometry.dispose();
    (this.ground.material as THREE.Material).dispose();
    this.grid.geometry.dispose();
    (this.grid.material as THREE.Material).dispose();
    this.sun.shadow.map?.dispose();
    this.boxes.clear();
    this.components.clear();
    this.figures.clear();
    this.scene.clear();
  }
}
