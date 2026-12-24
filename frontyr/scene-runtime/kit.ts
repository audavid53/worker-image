// Helpers handed to scene code as `kit`. They save typing; they do not limit what a scene can do:
// scene code has the whole of THREE and may build any body, creature, effect or camera path itself.
import * as THREE from "three";

export type V3 = [number, number, number];
const FRONT = "#b3121b";
const SIDE = "#0f7a35";
const BACK = "#0b0b0b";
const DEG = Math.PI / 180;

export const JOINTS = ["hips", "chest", "neck", "shoulderL", "shoulderR", "elbowL", "elbowR", "hipL", "hipR", "kneeL", "kneeR"] as const;
export type Joint = (typeof JOINTS)[number];
export type Pose = Partial<Record<Joint, V3>> & { drop?: number };
export type Person = THREE.Group & { joints: Record<Joint, THREE.Object3D>; hands: { L: THREE.Object3D; R: THREE.Object3D }; tall: number };

export function makeKit(scene: THREE.Object3D, aspect: number, solids: { name: string; box: THREE.Box3 }[]) {
  let into: THREE.Object3D = scene;
  const mats = new Map<string, THREE.Material>();
  const mat = (color: string, opts: { opacity?: number; glow?: number } = {}) => {
    const key = `${color}|${opts.opacity ?? 1}|${opts.glow ?? 0}`;
    let m = mats.get(key);
    if (!m) {
      m = new THREE.MeshLambertMaterial({ color, transparent: (opts.opacity ?? 1) < 1, opacity: opts.opacity ?? 1, emissive: opts.glow ? color : "#000000", emissiveIntensity: opts.glow ?? 0 });
      mats.set(key, m);
    }
    return m;
  };
  /** Red front (+z), green sides, black back: how the video model reads which way a block faces. */
  const coded = (top = SIDE) => [mat(SIDE), mat(SIDE), mat(top), mat(SIDE), mat(FRONT), mat(BACK)];

  type Opt = { at?: V3; ry?: number; rot?: V3; solid?: boolean; name?: string; parent?: THREE.Object3D; opacity?: number; glow?: number };
  const put = (geo: THREE.BufferGeometry, color: string, o: Opt = {}) => {
    const m = new THREE.Mesh(geo, mat(color, o));
    m.position.set(...(o.at ?? [0, 0, 0]));
    m.rotation.set((o.rot?.[0] ?? 0) * DEG, ((o.rot?.[1] ?? 0) + (o.ry ?? 0)) * DEG, (o.rot?.[2] ?? 0) * DEG);
    m.castShadow = m.receiveShadow = true;
    m.name = o.name ?? "";
    (o.parent ?? into).add(m);
    if (o.solid) {
      m.updateWorldMatrix(true, false);
      solids.push({ name: o.name || "a solid", box: new THREE.Box3().setFromObject(m) });
    }
    return m;
  };

  const lerp = (a: number, b: number, u: number) => a + (b - a) * u;
  const clamp = (v: number, a = 0, b = 1) => Math.min(b, Math.max(a, v));
  const ease = {
    linear: (u: number) => u,
    in: (u: number) => u * u * u,
    out: (u: number) => 1 - (1 - u) ** 3,
    inOut: (u: number) => (u < 0.5 ? 4 * u * u * u : 1 - (-2 * u + 2) ** 3 / 2),
    back: (u: number) => 1 + 2.7 * (u - 1) ** 3 + 1.7 * (u - 1) ** 2,
  };

  function person(o: { height?: number; build?: "slim" | "average" | "stocky"; color?: string } = {}): Person {
    const h = o.height ?? 1.7;
    const w = h * ({ slim: 0.2, average: 0.24, stocky: 0.32 }[o.build ?? "average"] ?? 0.24);
    const d = w * 0.62;
    const cap = o.color ?? "#333333";
    const g = new THREE.Group() as Person;
    const joint = (parent: THREE.Object3D, x: number, y: number, z = 0) => {
      const j = new THREE.Object3D();
      j.position.set(x, y, z);
      parent.add(j);
      return j;
    };
    const part = (parent: THREE.Object3D, s: V3, at: V3, top?: string) => {
      const m = new THREE.Mesh(new THREE.BoxGeometry(...s), coded(top));
      m.position.set(...at);
      m.castShadow = true;
      parent.add(m);
      return m;
    };
    const leg = h * 0.24;
    const hips = joint(g, 0, leg * 2);
    part(hips, [w, h * 0.1, d], [0, h * 0.03, 0]);
    const chest = joint(hips, 0, h * 0.08);
    part(chest, [w * 1.08, h * 0.25, d], [0, h * 0.125, 0]);
    const neck = joint(chest, 0, h * 0.265);
    part(neck, [h * 0.13, h * 0.15, h * 0.14], [0, h * 0.085, 0]);
    (part(neck, [h * 0.14, h * 0.03, h * 0.15], [0, h * 0.165, 0]) as THREE.Mesh).material = mat(cap);
    const t = w * 0.26;
    const arm = h * 0.165;
    const limb = (parent: THREE.Object3D, x: number, y: number, len: number, thick: number) => {
      const a = joint(parent, x, y);
      part(a, [thick, len, thick], [0, -len / 2, 0]);
      const b = joint(a, 0, -len);
      part(b, [thick * 0.85, len, thick * 0.85], [0, -len / 2, 0]);
      return [a, b, joint(b, 0, -len)] as const;
    };
    const [sL, eL, hL] = limb(chest, w * 0.54 + t / 2, h * 0.235, arm, t);
    const [sR, eR, hR] = limb(chest, -w * 0.54 - t / 2, h * 0.235, arm, t);
    const [pL, kL] = limb(hips, w * 0.26, 0, leg, t * 1.3);
    const [pR, kR] = limb(hips, -w * 0.26, 0, leg, t * 1.3);
    g.joints = { hips, chest, neck, shoulderL: sL, shoulderR: sR, elbowL: eL, elbowR: eR, hipL: pL, hipR: pR, kneeL: kL, kneeR: kR };
    g.hands = { L: hL, R: hR };
    g.tall = h;
    into.add(g);
    return g;
  }

  /** Joint rotations in degrees. Bending forward is +x for the spine; −x swings a limb forward; knees bend with +x. `drop` lowers the hips (fraction of height). */
  function pose(p: Person, j: Pose) {
    for (const k of JOINTS) {
      const r = j[k] ?? [0, 0, 0];
      p.joints[k].rotation.set(r[0] * DEG, r[1] * DEG, r[2] * DEG);
    }
    p.joints.hips.position.y = p.tall * (0.48 - (j.drop ?? 0));
  }
  function mix(a: Pose, b: Pose, u: number): Pose {
    const out: Pose = { drop: lerp(a.drop ?? 0, b.drop ?? 0, u) };
    for (const k of JOINTS) {
      const x = a[k] ?? [0, 0, 0];
      const y = b[k] ?? [0, 0, 0];
      out[k] = [lerp(x[0], y[0], u), lerp(x[1], y[1], u), lerp(x[2], y[2], u)];
    }
    return out;
  }
  /** Add a stride to a pose. `metres` is the distance travelled so far, so feet match the ground. */
  function stride(base: Pose, metres: number, tall = 1.7, amount = 1): Pose {
    const a = (metres / (tall * 0.8)) * Math.PI;
    const s = Math.sin(a) * 32 * amount;
    const add = (v: V3 | undefined, x: number): V3 => [(v?.[0] ?? 0) + x, v?.[1] ?? 0, v?.[2] ?? 0];
    return { ...base, hipL: add(base.hipL, -s), hipR: add(base.hipR, s), kneeL: add(base.kneeL, Math.max(0, Math.cos(a)) * 40 * amount), kneeR: add(base.kneeR, Math.max(0, -Math.cos(a)) * 40 * amount), shoulderL: add(base.shoulderL, s * 0.8), shoulderR: add(base.shoulderR, -s * 0.8) };
  }

  function path(points: V3[]) {
    const pts = points.map((p) => new THREE.Vector3(...p));
    const curve = pts.length > 1 ? new THREE.CatmullRomCurve3(pts, false, "centripetal") : null;
    const length = curve ? curve.getLength() : 0;
    return {
      length,
      at: (u: number) => (curve ? curve.getPointAt(clamp(u)) : pts[0].clone()),
      /** Facing along the path, in degrees (0 = +z). */
      heading: (u: number) => {
        if (!curve || length < 1e-4) return 0;
        const v = curve.getTangentAt(clamp(u));
        return Math.atan2(v.x, v.z) / DEG;
      },
    };
  }
  const place = (o: THREE.Object3D, p: V3 | THREE.Vector3, ry?: number) => {
    if (Array.isArray(p)) o.position.set(...p);
    else o.position.copy(p);
    if (ry !== undefined) o.rotation.y = ry * DEG;
  };
  /** Stand something on the floor (or on height `y`): its lowest point touches it, whatever the pose. */
  const feet = new THREE.Box3();
  const ground = (o: THREE.Object3D, y = 0) => {
    o.updateWorldMatrix(true, true);
    feet.setFromObject(o, true);
    if (!feet.isEmpty()) o.position.y += y - feet.min.y;
  };
  const fov = (mm: number) => (2 * Math.atan(12 / mm)) / DEG;

  /** Point a camera: position, target, lens in mm, optional roll in degrees. */
  function aim(camera: THREE.PerspectiveCamera, o: { from: V3 | THREE.Vector3; to: V3 | THREE.Vector3; lens?: number; roll?: number }) {
    place(camera, o.from);
    const to = Array.isArray(o.to) ? new THREE.Vector3(...o.to) : o.to;
    camera.lookAt(to);
    if (o.roll) camera.rotateZ(o.roll * DEG);
    if (o.lens) camera.fov = fov(o.lens);
  }
  /**
   * Frame something exactly. `fill` = share of the frame height it takes; `screen` = where its middle
   * sits, [-1..1, -1..1] from left-bottom to right-top; `azimuth` 0 = camera on +z, 90 = on +x; `elevation` in degrees.
   */
  function frame(camera: THREE.PerspectiveCamera, o: { on: V3 | THREE.Vector3; height: number; fill?: number; azimuth?: number; elevation?: number; lens?: number; screen?: [number, number]; roll?: number }) {
    const c = Array.isArray(o.on) ? new THREE.Vector3(...o.on) : o.on.clone();
    const lens = o.lens ?? 28;
    const f = fov(lens) * DEG;
    const dist = o.height / ((o.fill ?? 0.6) * 2 * Math.tan(f / 2));
    const az = (o.azimuth ?? 0) * DEG;
    const el = (o.elevation ?? 0) * DEG;
    const dir = new THREE.Vector3(Math.sin(az) * Math.cos(el), Math.sin(el), Math.cos(az) * Math.cos(el));
    const right = new THREE.Vector3(Math.cos(az), 0, -Math.sin(az));
    const up = new THREE.Vector3().crossVectors(dir, right);
    const [sx, sy] = o.screen ?? [0, 0];
    const half = dist * Math.tan(f / 2);
    const shift = right.multiplyScalar(-sx * half * aspect).add(up.multiplyScalar(-sy * half));
    const to = c.add(shift);
    const from = to.clone().add(dir.multiplyScalar(dist));
    if (from.y < 0.08) from.y = 0.08;
    aim(camera, { from, to, lens, roll: o.roll });
  }

  /** A deterministic burst of small pieces (gravel, sparks, splashes): call .at(seconds since it started). */
  function burst(o: { count?: number; color: string; from: V3; speed?: number; size?: number; life?: number; rand: () => number }) {
    const n = Math.min(200, o.count ?? 24);
    const m = new THREE.InstancedMesh(new THREE.BoxGeometry(1, 1, 1), mat(o.color), n);
    const v = Array.from({ length: n }, () => {
      const a = o.rand() * Math.PI * 2;
      const s = (o.speed ?? 2) * (0.4 + o.rand() * 0.6);
      return [Math.cos(a) * s * 0.7, s, Math.sin(a) * s * 0.7, 0.5 + o.rand()];
    });
    const x = new THREE.Matrix4();
    m.frustumCulled = false;
    into.add(m);
    return {
      object: m,
      at: (t: number) => {
        m.visible = t >= 0 && t <= (o.life ?? 1.2);
        if (!m.visible) return;
        v.forEach(([vx, vy, vz, k], i) => {
          const s = (o.size ?? 0.06) * k * (1 - t / (o.life ?? 1.2));
          x.makeScale(s, s, s).setPosition(o.from[0] + vx * t, Math.max(0.02, o.from[1] + vy * t - 4.9 * t * t), o.from[2] + vz * t);
          m.setMatrixAt(i, x);
        });
        m.instanceMatrix.needsUpdate = true;
      },
    };
  }

  const kit = {
    colors: { front: FRONT, side: SIDE, back: BACK },
    mat,
    coded,
    box: (size: V3, color: string, o?: Opt) => put(new THREE.BoxGeometry(...size), color, o),
    ball: (radius: number, color: string, o?: Opt) => put(new THREE.SphereGeometry(radius, 20, 14), color, o),
    cylinder: (radius: number, height: number, color: string, o?: Opt) => put(new THREE.CylinderGeometry(radius, radius, height, 20), color, o),
    cone: (radius: number, height: number, color: string, o?: Opt) => put(new THREE.ConeGeometry(radius, height, 20), color, o),
    floor: (width: number, depth: number, color: string) => {
      const m = put(new THREE.PlaneGeometry(width, depth), color, { rot: [-90, 0, 0], name: "floor" });
      m.castShadow = false;
      return m;
    },
    person,
    pose,
    mix,
    stride,
    path,
    place,
    ground,
    aim,
    frame,
    burst,
    ease,
    lerp,
    clamp,
    /** 0→1 while t goes from a to b. */
    seg: (t: number, a: number, b: number) => clamp((t - a) / Math.max(1e-6, b - a)),
    radians: (d: number) => d * DEG,
  };
  return { kit, use: (o: THREE.Object3D) => void (into = o) };
}
