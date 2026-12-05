import {
  BufferGeometry, CatmullRomCurve3, Color, DoubleSide, ExtrudeGeometry, Float32BufferAttribute, Group,
  MathUtils, Mesh, MeshBasicMaterial, PerspectiveCamera, RingGeometry, Scene, ShaderMaterial, Shape, SphereGeometry,
  TubeGeometry, Vector3,
} from 'three';
import geography from './geography.json';

const TORONTO = [-79.38, 43.65] as const;
// Routes use illustrative endpoints and encode no member locations.
const ENDPOINTS = [
  [-123.12, 49.28], [-99.13, 19.43], [2.35, 48.86], [-46.63, -23.55], [-0.20, 5.60],
  [-118.24, 34.05], [28.05, -26.20], [139.69, 35.68], [77.21, 28.61], [151.21, -33.87],
  [103.82, 1.35], [23.73, 37.98],
] as const;
const INK = '#4651d4';
const COLORS = ['#4a5cff', '#9d5cff'];
const NORTH = new Vector3(0, 0, 1);
const PREVIEW_ROUTES = 9;
const FIELD_OF_VIEW = 35;
const CAMERA_DISTANCE = 4.74;
const TAU = Math.PI * 2;
// The see-through globe draws its lines first, then writes the near hemisphere's depth so routes behind it stay hidden.
const OCCLUDER_ORDER = 1;
const ROUTE_ORDER = 2;

const MARK_SCALE = 1.32 / 400;
// The globe spans about a third of the view, so this keeps the dragged surface under the finger.
const DRAG_TURN = 3;

function point(longitude: number, latitude: number, radius = 1) {
  const lat = MathUtils.degToRad(latitude);
  const lon = MathUtils.degToRad(longitude);
  return new Vector3(Math.cos(lat) * Math.sin(lon), Math.sin(lat), Math.cos(lat) * Math.cos(lon)).multiplyScalar(radius);
}

function greatCircle(from: Vector3, to: Vector3, angle: number, progress: number) {
  return from.clone().multiplyScalar(Math.sin((1 - progress) * angle))
    .addScaledVector(to, Math.sin(progress * angle)).normalize();
}

function outlines(lines: readonly number[][], halfWidth: number, front: number, back: number) {
  const positions: number[] = [];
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
      positions.push(...current.clone().multiplyScalar(1.008).add(side).toArray(),
        ...current.clone().multiplyScalar(1.008).sub(side).toArray());
      if (i) {
        const right = start + i * 2;
        indices.push(right - 2, right - 1, right, right, right - 1, right + 1);
      }
    });
  }
  const geometry = new BufferGeometry().setAttribute('position', new Float32BufferAttribute(positions, 3)).setIndex(indices);
  // Lines on the far side of the globe show through, fainter, so the globe reads as glass.
  return new Mesh(geometry, new ShaderMaterial({
    transparent: true, depthWrite: false, side: DoubleSide,
    uniforms: { tint: { value: new Color(INK) }, front: { value: front }, back: { value: back } },
    vertexShader: `
      varying float facing;
      void main() {
        vec4 eye = modelViewMatrix * vec4(position, 1.0);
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

function rim() {
  // The silhouette of a sphere seen from the camera is a circle on a plane facing it.
  const radius = 1.014;
  const depth = radius ** 2 / CAMERA_DISTANCE;
  const silhouette = Math.sqrt(radius ** 2 - depth ** 2);
  const ring = new Mesh(new RingGeometry(silhouette - 0.0042, silhouette + 0.0042, 256), new MeshBasicMaterial({
    color: INK, opacity: 0.55, transparent: true, depthWrite: false,
  }));
  ring.position.z = depth;
  return ring;
}

function markMaterial() {
  return new ShaderMaterial({
    transparent: true,
    depthWrite: false,
    uniforms: {
      shade: { value: new Color('#5242b5') },
      highlight: { value: new Color('#aaa0ea') },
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
      varying vec3 eyeNormal;
      varying vec3 eyePosition;
      void main() {
        vec3 n = normalize(eyeNormal);
        vec3 view = normalize(-eyePosition);
        float facing = max(dot(n, view), 0.0);
        float light = dot(n, normalize(vec3(-0.5, 0.65, 0.65))) * 0.5 + 0.5;
        float opacity = 0.16 + 0.075 * (1.0 - facing);
        gl_FragColor = vec4(mix(shade, highlight, light), opacity);
        #include <colorspace_fragment>
      }
    `,
  });
}

function stanMark() {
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
  const mark = new Mesh(geometry, markMaterial());
  mark.rotation.set(-0.1, 0.21, 0);
  mark.renderOrder = -1;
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

function connection(destination: readonly [number, number], index: number) {
  const from = point(...TORONTO);
  const to = point(...destination);
  const angle = from.angleTo(to);
  const height = 0.10 + Math.min(angle * 0.135, 0.21) + index % 3 * 0.009;
  const path = new CatmullRomCurve3(Array.from({ length: 25 }, (_, step) => {
    const t = step / 24;
    return greatCircle(from, to, angle, t).multiplyScalar(1.012 + Math.sin(Math.PI * t) * height);
  }));
  const color = COLORS[index % COLORS.length];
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

export function createGlobeScene() {
  const camera = new PerspectiveCamera(FIELD_OF_VIEW, 1, 0.1, 20);
  camera.position.z = CAMERA_DISTANCE;
  const scene = new Scene();

  const axis = new Group();
  axis.rotation.set(0.54, 0, -0.13);
  const occluder = new Mesh(new SphereGeometry(1, 64, 48), new MeshBasicMaterial({ colorWrite: false, transparent: true }));
  occluder.renderOrder = OCCLUDER_ORDER;
  const world = new Group().add(occluder,
    outlines(geography.coastlines, 0.0030, 0.62, 0.15),
    outlines(geography.borders, 0.0024, 0.42, 0.09),
    outlines(geography.lakeShorelines, 0.0022, 0.42, 0.09));
  world.rotation.y = MathUtils.degToRad(44);
  // The mark stays at the scene origin while the world rotates on its own axis.
  scene.add(rim(), stanMark(), axis.add(world));

  const hub = routeLayer(marker(0.012, '#3445ff'), marker(0.024, '#4a5cff', 0.3));
  hub.position.copy(point(...TORONTO, 1.018));
  const routes = ENDPOINTS.map(connection);
  world.add(hub, ...routes.map(route => route.objects));
  let elapsed = 0;
  let spin = 0;
  let dragged = 0;
  let held = false;

  return {
    scene, camera,
    resize(width: number, height: number) {
      camera.aspect = width / height;
      const scale = Math.tan(MathUtils.degToRad(FIELD_OF_VIEW / 2)) / Math.min(camera.aspect, 1);
      camera.fov = MathUtils.radToDeg(2 * Math.atan(scale));
      camera.updateProjectionMatrix();
    },
    // Spinning pauses while held and resumes from wherever the globe was let go.
    hold(value: boolean) { held = value; },
    // Distance is a fraction of the view's width.
    drag(distance: number) { dragged += distance * DRAG_TURN; },
    advance(delta: number, count?: number) {
      elapsed += delta;
      if (!held) spin += delta;
      // Give Toronto longer at the front without interrupting the full rotation.
      const turn = (spin * 0.148) % TAU;
      world.rotation.y = MathUtils.degToRad(44) + dragged + turn - 0.49 * Math.sin(turn);
      const routeCount = Math.min(count ?? PREVIEW_ROUTES, ENDPOINTS.length);
      hub.visible = routeCount > 0;
      routes.forEach(({ objects, pulse, ring, path, trail }, index) => {
        objects.visible = index < routeCount;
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
      scene.traverse(object => {
        if (object instanceof Mesh) {
          object.geometry.dispose();
          object.material.dispose();
        }
      });
    },
  };
}
