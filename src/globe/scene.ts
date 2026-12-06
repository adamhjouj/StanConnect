import { stan } from '../ui/theme';
import {
  BufferGeometry, CatmullRomCurve3, CircleGeometry, Color, DataTexture, DoubleSide, ExtrudeGeometry, Float32BufferAttribute,
  Group, LinearFilter, MathUtils, Mesh, MeshBasicMaterial, type Object3D, PerspectiveCamera, Quaternion, RedFormat,
  RepeatWrapping, RingGeometry, Scene, ShaderMaterial, Shape, SphereGeometry, TubeGeometry, Vector3,
} from 'three';
import geography from './geography.json';

export const TORONTO = [-79.38, 43.65] as const;
// Routes use illustrative endpoints and encode no member locations.
const ENDPOINTS = [
  [-123.12, 49.28], [-99.13, 19.43], [2.35, 48.86], [-46.63, -23.55], [-0.20, 5.60],
  [-118.24, 34.05], [28.05, -26.20], [139.69, 35.68], [77.21, 28.61], [151.21, -33.87],
  [103.82, 1.35], [23.73, 37.98],
] as const;
/** The globe's colours. `paperLook`, the default, draws it on white; a screen on another surface passes its own. */
export type GlobeLook = {
  ink: string; land: string; routes: readonly string[]; hub: readonly [string, string]; shade: string; highlight: string; search: string;
};
export const paperLook: GlobeLook = {
  ink: '#4651d4', land: '#f1f0fa', routes: ['#4a5cff', '#9d5cff'], hub: ['#3445ff', '#4a5cff'], shade: '#5242b5', highlight: '#aaa0ea',
  search: stan.accent,
};
const NORTH = new Vector3(0, 0, 1);
const PREVIEW_ROUTES = 9;
const FIELD_OF_VIEW = 35;
const CAMERA_DISTANCE = 4.74;
const TAU = Math.PI * 2;
// The mark goes first so land drawn over it hides it. The mark and land write their depth so far-side lines behind them stay hidden.
// The see-through globe draws its lines next, then writes the near hemisphere's depth so routes behind it stay hidden.
const MARK_ORDER = -2;
const LAND_ORDER = -1;
const OCCLUDER_ORDER = 1;
const ROUTE_ORDER = 2;

const MARK_SCALE = 1.32 / 400;
// The globe spans about a third of the view, so this keeps the dragged surface under the finger.
const DRAG_TURN = 3;
// Radians a second; about 42 seconds a turn.
const SPIN_RATE = 0.148;
const UPRIGHT = new Quaternion();
const TILT_X = 0.54;
const TILT_Z = -0.13;
const FOCUS_ZOOM = 4;
const FLIGHT_SECONDS = 1.4;
const RADAR = 0.11;
const SWEEP_SPEED = 2.2;

type View = { yaw: number; pitch: number; tilt: number; zoom: number };
const wrap = (angle: number) => MathUtils.euclideanModulo(angle + Math.PI, TAU) - Math.PI;
const easeInOut = (t: number) => t < 0.5 ? 4 * t ** 3 : 1 - (2 - 2 * t) ** 3 / 2;

function point(longitude: number, latitude: number, radius = 1) {
  const lat = MathUtils.degToRad(latitude);
  const lon = MathUtils.degToRad(longitude);
  return new Vector3(Math.cos(lat) * Math.sin(lon), Math.sin(lat), Math.cos(lat) * Math.cos(lon)).multiplyScalar(radius);
}

function greatCircle(from: Vector3, to: Vector3, angle: number, progress: number) {
  return from.clone().multiplyScalar(Math.sin((1 - progress) * angle))
    .addScaledVector(to, Math.sin(progress * angle)).normalize();
}

function outlines(lines: readonly number[][], halfWidth: number, front: number, back: number, look: GlobeLook) {
  const positions: number[] = [];
  const offsets: number[] = [];
  const indices: number[] = [];
  for (const line of lines) {
    const path: Vector3[] = [];
    for (let i = 0; i < line.length; i += 2) {
      const longitude = line[i] / 100;
      const latitude = line[i + 1] / 100;
      if (i) {
        const previousLongitude = line[i - 2] / 100;
        const previousLatitude = line[i - 1] / 100;
        const dLongitude = MathUtils.euclideanModulo(longitude - previousLongitude + 180, 360) - 180;
        const dLatitude = latitude - previousLatitude;
        const steps = Math.ceil(Math.hypot(dLongitude, dLatitude));
        if (!steps) continue;
        // Preserve boundaries drawn along parallels, such as the 49th parallel, and wrap the date line.
        for (let step = 1; step < steps; step++) {
          path.push(point(previousLongitude + dLongitude * step / steps, previousLatitude + dLatitude * step / steps));
        }
      }
      path.push(point(longitude, latitude));
    }
    if (path.length < 2) continue;
    const start = positions.length / 3;
    path.forEach((current, i) => {
      const direction = path[Math.min(i + 1, path.length - 1)].clone().sub(path[Math.max(i - 1, 0)]);
      const side = direction.cross(current).normalize().multiplyScalar(halfWidth);
      const center = current.clone().multiplyScalar(1.008).toArray();
      positions.push(...center, ...center);
      offsets.push(...side.toArray(), ...side.negate().toArray());
      if (i) {
        const right = start + i * 2;
        indices.push(right - 2, right - 1, right, right, right - 1, right + 1);
      }
    });
  }
  const geometry = new BufferGeometry().setAttribute('position', new Float32BufferAttribute(positions, 3))
    .setAttribute('offset', new Float32BufferAttribute(offsets, 3)).setIndex(indices);
  // Lines on the far side of the globe show through, fainter, so the globe reads as glass.
  return new Mesh(geometry, new ShaderMaterial({
    transparent: true, depthWrite: false, side: DoubleSide,
    // Thinning shrinks the lines as the camera zooms so they stay hairlines.
    uniforms: { tint: { value: new Color(look.ink) }, front: { value: front }, back: { value: back }, thinning: { value: 1 } },
    vertexShader: `
      attribute vec3 offset;
      uniform float thinning;
      varying float facing;
      void main() {
        vec4 eye = modelViewMatrix * vec4(position + offset * thinning, 1.0);
        facing = dot(normalize(normalMatrix * position), normalize(-eye.xyz));
        gl_Position = projectionMatrix * eye;
      }
    `,
    fragmentShader: `
      uniform vec3 tint;
      uniform float front;
      uniform float back;
      varying float facing;
      void main() {
        gl_FragColor = vec4(tint, mix(back, front, smoothstep(-0.12, 0.22, facing)));
        #include <colorspace_fragment>
      }
    `,
  }));
}

/** Land as a red mask, from 180°W and the south pole. */
export function landMask() {
  const rows = geography.land;
  const width = rows.length * 2;
  const data = new Uint8Array(width * rows.length);
  rows.forEach((edges, row) => {
    for (let i = 0; i < edges.length; i += 2) data.fill(255, row * width + edges[i], row * width + edges[i + 1]);
  });
  const mask = new DataTexture(data, width, rows.length, RedFormat);
  mask.wrapS = RepeatWrapping;
  mask.magFilter = mask.minFilter = LinearFilter;
  mask.needsUpdate = true;
  return mask;
}

function land(look: GlobeLook) {
  // Only the near side is drawn, so land covers the mark while water and the far side stay see-through.
  const mesh = new Mesh(new SphereGeometry(1.004, 128, 64), new ShaderMaterial({
    transparent: true,
    uniforms: { mask: { value: landMask() }, tint: { value: new Color(look.land) } },
    vertexShader: `
      varying vec3 surface;
      void main() {
        surface = position;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }
    `,
    fragmentShader: `
      uniform sampler2D mask;
      uniform vec3 tint;
      varying vec3 surface;
      void main() {
        vec2 place = vec2(atan(surface.x, surface.z) / 6.28319 + 0.5, atan(surface.y, length(surface.xz)) / 3.14159 + 0.5);
        float land = smoothstep(0.3, 0.7, texture2D(mask, place).r);
        if (land == 0.0) discard;
        gl_FragColor = vec4(tint, 0.75 * land);
        #include <colorspace_fragment>
      }
    `,
  }));
  mesh.renderOrder = LAND_ORDER;
  return mesh;
}

function rim(look: GlobeLook) {
  // The silhouette of a sphere seen from the camera is a circle on a plane facing it.
  const radius = 1.014;
  const depth = radius ** 2 / CAMERA_DISTANCE;
  const silhouette = Math.sqrt(radius ** 2 - depth ** 2);
  const ring = new Mesh(new RingGeometry(silhouette - 0.0042, silhouette + 0.0042, 256), new MeshBasicMaterial({
    color: look.ink, opacity: 0.55, transparent: true, depthWrite: false,
  }));
  ring.position.z = depth;
  return ring;
}

function markMaterial(look: GlobeLook) {
  return new ShaderMaterial({
    transparent: true,
    uniforms: {
      shade: { value: new Color(look.shade) },
      highlight: { value: new Color(look.highlight) },
      fade: { value: 1 },
    },
    vertexShader: `
      varying vec3 eyeNormal;
      varying vec3 eyePosition;
      void main() {
        vec4 eye = modelViewMatrix * vec4(position, 1.0);
        eyePosition = eye.xyz;
        eyeNormal = normalize(normalMatrix * normal);
        gl_Position = projectionMatrix * eye;
      }
    `,
    fragmentShader: `
      uniform vec3 shade;
      uniform vec3 highlight;
      uniform float fade;
      varying vec3 eyeNormal;
      varying vec3 eyePosition;
      void main() {
        vec3 n = normalize(eyeNormal);
        vec3 view = normalize(-eyePosition);
        float facing = max(dot(n, view), 0.0);
        float light = dot(n, normalize(vec3(-0.5, 0.65, 0.65))) * 0.5 + 0.5;
        float opacity = 0.16 + 0.075 * (1.0 - facing);
        gl_FragColor = vec4(mix(shade, highlight, light), opacity * fade);
        #include <colorspace_fragment>
      }
    `,
  });
}

function stanMark(look: GlobeLook) {
  // One hook and its stem, traced around the center of the Stan mark's 400 px artboard.
  const hook = [
    [5, 123, 11, 117, 11, 110],
    [11, 105, 11, 99, 11, 94],
    [20, 91, 28, 87, 36, 80],
    [41, 76, 47, 71, 52, 67],
    [58, 62, 59, 54, 54, 49],
    [49, 43, 41, 43, 35, 48],
    [29, 53, 23, 58, 17, 63],
    [9, 70, 2, 72, -7, 72],
    [-27, 72, -43, 56, -43, 38],
    [-43, 26, -37, 16, -28, 9],
    [-18, 2, -8, -6, 2, -13],
    [8, -18, 10, -26, 5, -32],
    [0, -38, -8, -39, -14, -34],
    [-24, -26, -35, -18, -45, -10],
    [-61, 2, -70, 19, -70, 38],
    [-70, 68, -47, 92, -16, 97],
    [-16, 101, -16, 106, -16, 110],
    [-16, 117, -10, 123, -2, 123],
  ];
  const profiles = [1, -1].map(direction => {
    const profile = new Shape().moveTo(-2 * direction, 123 * direction);
    for (const [x1, y1, x2, y2, x, y] of hook) {
      profile.bezierCurveTo(x1 * direction, y1 * direction, x2 * direction, y2 * direction, x * direction, y * direction);
    }
    return profile.closePath();
  });
  // Extrude both contours without bridging the gap between them.
  const depth = 10;
  const geometry = new ExtrudeGeometry(profiles, {
    depth, curveSegments: 10, bevelThickness: 4, bevelSize: 3, bevelSegments: 3,
  }).translate(0, 0, -depth / 2).scale(MARK_SCALE, MARK_SCALE, MARK_SCALE);
  const mark = new Mesh(geometry, markMaterial(look));
  mark.rotation.set(-0.1, 0.21, 0);
  mark.renderOrder = MARK_ORDER;
  return mark;
}

function marker(radius: number, color: string, opacity = 1) {
  return new Mesh(new SphereGeometry(radius, 10, 8), new MeshBasicMaterial({
    color, opacity, transparent: true, depthWrite: false,
  }));
}

function routeLayer(...objects: (Mesh | Group)[]) {
  const group = new Group().add(...objects);
  group.renderOrder = ROUTE_ORDER;
  return group;
}

function connection(destination: readonly [number, number], index: number, look: GlobeLook) {
  const from = point(...TORONTO);
  const to = point(...destination);
  const angle = from.angleTo(to);
  const height = 0.10 + Math.min(angle * 0.135, 0.21) + index % 3 * 0.009;
  const path = new CatmullRomCurve3(Array.from({ length: 25 }, (_, step) => {
    const t = step / 24;
    return greatCircle(from, to, angle, t).multiplyScalar(1.012 + Math.sin(Math.PI * t) * height);
  }));
  const color = look.routes[index % look.routes.length]!;
  const trail = new Mesh(new TubeGeometry(path, 64, 0.0039, 5, false), new ShaderMaterial({
    transparent: true, depthWrite: false,
    uniforms: { head: { value: 0 }, tint: { value: new Color(color) } },
    vertexShader: `
      varying float progress;
      void main() {
        progress = uv.x;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }
    `,
    fragmentShader: `
      uniform float head;
      uniform vec3 tint;
      varying float progress;
      void main() {
        float trail = (1.0 - smoothstep(0.0, 0.30, head - progress)) * step(progress, head);
        gl_FragColor = vec4(mix(tint, tint * 0.62, trail * trail), 0.2 + 0.8 * trail);
        #include <colorspace_fragment>
      }
    `,
  }));
  const endpoint = marker(0.010, color);
  endpoint.position.copy(to.multiplyScalar(1.013));
  const pulse = routeLayer(marker(0.011, color), marker(0.022, color, 0.26));
  const ring = new Mesh(new RingGeometry(0.013, 0.017, 24), new MeshBasicMaterial({
    color, transparent: true, depthWrite: false, side: DoubleSide,
  }));
  ring.position.copy(to).setLength(1.014);
  ring.quaternion.setFromUnitVectors(NORTH, to.normalize());
  return { objects: routeLayer(trail, endpoint, pulse, ring), pulse, ring, path, trail };
}

function release(root: Object3D) {
  root.traverse(object => {
    if (object instanceof Mesh) {
      object.geometry.dispose();
      object.material.dispose();
    }
  });
}

function fading(color: string) {
  return new MeshBasicMaterial({ color, opacity: 0, transparent: true, depthWrite: false, side: DoubleSide });
}

/** A radar on the surface: a sweeping wedge, rings rippling out, and blips that flash as the sweep passes. */
function radar(look: GlobeLook) {
  const disc = new Mesh(new CircleGeometry(RADAR, 64), fading(look.search));
  const edge = new Mesh(new RingGeometry(RADAR - 0.0022, RADAR, 96), fading(look.search));
  const ripples = [0, 1, 2].map(() => new Mesh(new RingGeometry(0.93, 1, 64), fading(look.search)));
  const sweep = new Mesh(new CircleGeometry(RADAR, 48, 0, Math.PI / 2), new ShaderMaterial({
    transparent: true, depthWrite: false, side: DoubleSide,
    uniforms: { tint: { value: new Color(look.search) }, level: { value: 0 } },
    vertexShader: `
      varying vec2 local;
      void main() {
        local = position.xy;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }
    `,
    fragmentShader: `
      uniform vec3 tint;
      uniform float level;
      varying vec2 local;
      void main() {
        float trail = atan(local.y, local.x) / 1.5708;
        gl_FragColor = vec4(tint, trail * trail * 0.4 * level);
        #include <colorspace_fragment>
      }
    `,
  }));
  const blips = Array.from({ length: 7 }, (_, index) => {
    const angle = index * 2.4;
    const distance = RADAR * (0.3 + (index * 0.37) % 0.6);
    const blip = new Mesh(new CircleGeometry(0.0042, 16), fading(look.search));
    blip.position.set(Math.cos(angle) * distance, Math.sin(angle) * distance, 0.001);
    return { blip, angle };
  });
  const group = routeLayer(disc, edge, sweep, ...ripples, ...blips.map(({ blip }) => blip));
  group.visible = false;
  let level = 0;
  return {
    group,
    advance(delta: number, elapsed: number, searching: boolean) {
      level += ((searching ? 1 : 0) - level) * (1 - Math.exp(-delta * 5));
      group.visible = level > 0.01;
      if (!group.visible) return;
      const turn = elapsed * SWEEP_SPEED;
      sweep.rotation.z = turn;
      sweep.material.uniforms.level.value = level;
      disc.material.opacity = 0.07 * level;
      edge.material.opacity = 0.45 * level;
      ripples.forEach((ripple, index) => {
        const t = (elapsed * 0.5 + index / ripples.length) % 1;
        ripple.scale.setScalar(Math.max(RADAR * t, 0.0001));
        ripple.material.opacity = (1 - t) * 0.5 * level;
      });
      // The leading edge of the wedge sits a quarter turn ahead of its rotation.
      for (const { blip, angle } of blips) {
        const since = MathUtils.euclideanModulo(turn + Math.PI / 2 - angle, TAU) / SWEEP_SPEED;
        blip.material.opacity = Math.exp(-since * 1.8) * level;
        blip.scale.setScalar(1 + Math.exp(-since * 4) * 0.8);
      }
    },
  };
}

export type GlobeScene = ReturnType<typeof createGlobeScene>;

export function createGlobeScene(spinRate = SPIN_RATE, look: GlobeLook = paperLook) {
  const camera = new PerspectiveCamera(FIELD_OF_VIEW, 1, 0.1, 20);
  camera.position.z = CAMERA_DISTANCE;
  const scene = new Scene();

  // The spin turns inside the tilted axis and the tumble sits inside the spin. However a drag leaves the globe facing,
  // it keeps spinning the same way across the view.
  const turn = new Group();
  const axis = new Group();
  axis.rotation.set(TILT_X, 0, TILT_Z);
  const occluder = new Mesh(new SphereGeometry(1, 64, 48), new MeshBasicMaterial({ colorWrite: false, transparent: true }));
  occluder.renderOrder = OCCLUDER_ORDER;
  const lines = [
    outlines(geography.coastlines, 0.0030, 0.62, 0.15, look),
    outlines(geography.borders, 0.0024, 0.42, 0.09, look),
    outlines(geography.lakeShorelines, 0.0022, 0.42, 0.09, look),
  ];
  const ground = land(look);
  const world = new Group().add(ground, occluder, ...lines);
  turn.rotation.y = MathUtils.degToRad(44);
  const mark = stanMark(look);
  // The mark stays at the scene origin while the world rotates around it.
  scene.add(rim(look), mark, axis.add(turn.add(world)));

  const hub = routeLayer(marker(0.012, look.hub[0]), marker(0.024, look.hub[1], 0.3));
  hub.position.copy(point(...TORONTO, 1.018));
  let routes = ENDPOINTS.map((place, index) => connection(place, index, look));
  let custom = false;
  const search = radar(look);
  world.add(hub, search.group, ...routes.map(route => route.objects));
  let elapsed = 0;
  let spin = 0;
  let offset = 0;
  let held = false;
  let searching = false;
  let lens = Math.tan(MathUtils.degToRad(FIELD_OF_VIEW / 2));
  // Flights blend from where the globe was shown toward a place, or back to the spin.
  let aim: View | null = null;
  let from: View | null = null;
  let shown: View = { yaw: turn.rotation.y, pitch: TILT_X, tilt: TILT_Z, zoom: 1 };
  let flight = 1;
  const probe = new Vector3();
  const sight = new Vector3();
  const pivot = new Vector3();
  const nudge = new Quaternion();
  const frame = new Quaternion();
  // Where the tumble started when a flight to a place began; the flight turns it back upright.
  let unwind: Quaternion | null = null;

  function spinning(): View {
    // Give Toronto longer at the front without interrupting the full rotation.
    const turn = (spin * spinRate) % TAU;
    return { yaw: MathUtils.degToRad(44) + offset + turn - 0.49 * Math.sin(turn), pitch: TILT_X, tilt: TILT_Z, zoom: 1 };
  }

  // Drags tumble the whole globe like a trackball: it turns about an axis fixed in the view, whichever way it faces.
  function tumble(x: number, y: number, z: number, angle: number) {
    if (!angle) return;
    pivot.set(x, y, z).normalize().applyQuaternion(frame.copy(axis.quaternion).multiply(turn.quaternion).invert());
    world.quaternion.premultiply(nudge.setFromAxisAngle(pivot, angle));
  }

  return {
    scene, camera,
    resize(width: number, height: number) {
      camera.aspect = width / height;
      lens = Math.tan(MathUtils.degToRad(FIELD_OF_VIEW / 2)) / Math.min(camera.aspect, 1);
      camera.fov = MathUtils.radToDeg(2 * Math.atan(lens / shown.zoom));
      camera.updateProjectionMatrix();
    },
    // Spinning pauses while held and resumes from wherever the globe was let go.
    hold(value: boolean) { held = value; },
    // Distances are fractions of the view's shorter side; y grows downward. The surface under the finger follows it.
    drag(x: number, y = 0) { tumble(y, x, 0, Math.hypot(x, y) * DRAG_TURN / (aim?.zoom ?? 1)); },
    /** Rolls the globe about the line of sight, clockwise in radians, to set it straight again. */
    twist(angle: number) { tumble(0, 0, 1, -angle); },
    /** Flies to a [longitude, latitude] and holds it there, or back to spinning with null. */
    focus(place: readonly [number, number] | null) {
      from = shown;
      flight = 0;
      unwind = place ? world.quaternion.clone() : null;
      if (place) {
        aim = { yaw: -MathUtils.degToRad(place[0]), pitch: MathUtils.degToRad(place[1]), tilt: 0, zoom: FOCUS_ZOOM };
        search.group.position.copy(point(place[0], place[1], 1.012));
        search.group.quaternion.setFromUnitVectors(NORTH, search.group.position.clone().normalize());
      } else if (aim) {
        // Resume the spin from where the globe faces now instead of swinging back.
        offset += wrap(shown.yaw - spinning().yaw);
        aim = null;
      }
    },
    /** Runs the radar at the focused place. */
    search(value: boolean) { searching = value; },
    /** Replaces the illustrative routes with arcs from Toronto to these [longitude, latitude] pairs. */
    setEndpoints(places: (readonly [number, number])[]) {
      for (const route of routes) {
        world.remove(route.objects);
        release(route.objects);
      }
      const home = point(...TORONTO);
      routes = places.filter(place => point(...place).angleTo(home) > 0.02).map((place, index) => connection(place, index, look));
      if (routes.length) world.add(...routes.map(route => route.objects));
      custom = true;
    },
    /** Where a [longitude, latitude] lands in the view, as fractions of its size, and how squarely it faces the camera. */
    project(longitude: number, latitude: number) {
      world.updateWorldMatrix(true, false);
      camera.updateMatrixWorld();
      probe.copy(point(longitude, latitude, 1.02)).applyMatrix4(world.matrixWorld);
      const facing = sight.copy(camera.position).sub(probe).normalize().dot(probe.clone().normalize());
      probe.project(camera);
      return { x: (probe.x + 1) / 2, y: (1 - probe.y) / 2, facing };
    },
    // Still stops the spin and route pulses for reduced motion; flights and the radar still move.
    advance(delta: number, count?: number, still = false) {
      if (!still) elapsed += delta;
      if (!held && !still && !aim) spin += delta;
      flight = Math.min(1, flight + delta / FLIGHT_SECONDS);
      const target = aim ?? spinning();
      const t = easeInOut(flight);
      shown = flight < 1 && from ? {
        yaw: from.yaw + wrap(target.yaw - from.yaw) * t,
        pitch: MathUtils.lerp(from.pitch, target.pitch, t),
        tilt: MathUtils.lerp(from.tilt, target.tilt, t),
        zoom: MathUtils.lerp(from.zoom, target.zoom, t),
      } : target;
      if (unwind) {
        world.quaternion.slerpQuaternions(unwind, UPRIGHT, t);
        if (flight === 1) unwind = null;
      }
      turn.rotation.y = shown.yaw;
      axis.rotation.set(shown.pitch, 0, shown.tilt);
      camera.fov = MathUtils.radToDeg(2 * Math.atan(lens / shown.zoom));
      camera.updateProjectionMatrix();
      for (const line of lines) line.material.uniforms.thinning.value = 1 / shown.zoom;
      mark.material.uniforms.fade.value = MathUtils.clamp(2 - shown.zoom, 0, 1);
      // A faded mark would still cut its shape out of the lines behind it.
      mark.visible = mark.material.uniforms.fade.value > 0;
      search.advance(delta, elapsed, searching && !!aim);

      // Routes and the hub would loom over the avatars up close, so they only show from afar.
      const far = shown.zoom < 2;
      const routeCount = custom ? routes.length : Math.min(count ?? PREVIEW_ROUTES, routes.length);
      hub.visible = far && (custom || routeCount > 0);
      routes.forEach(({ objects, pulse, ring, path, trail }, index) => {
        objects.visible = far && index < routeCount;
        if (!objects.visible) return;
        const phase = (index * 0.263 + 0.36) % 1;
        const head = ((elapsed / (3.8 + index % 4 * 0.47) + phase) % 1) * 1.32;
        trail.material.uniforms.head.value = head;
        pulse.visible = head < 1;
        if (pulse.visible) path.getPointAt(head, pulse.position);
        const arrival = (head - 1) / 0.32;
        ring.visible = arrival >= 0;
        if (ring.visible) {
          ring.scale.setScalar(0.75 + arrival * 2.9);
          ring.material.opacity = (1 - arrival) ** 2 * 0.76;
        }
      });
    },
    dispose() {
      ground.material.uniforms.mask.value.dispose();
      release(scene);
    },
  };
}
