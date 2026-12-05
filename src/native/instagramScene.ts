import { ExtrudeGeometry, Group, Mesh, Path, PerspectiveCamera, Scene, ShaderMaterial, Shape } from 'three';

const TURN = Math.PI * 2;

function roundedSquare<T extends Path>(path: T, half: number, radius: number) {
  const edge = half - radius;
  path.moveTo(-edge, -half);
  path.absarc(edge, -edge, radius, -TURN / 4, 0, false);
  path.absarc(edge, edge, radius, 0, TURN / 4, false);
  path.absarc(-edge, edge, radius, TURN / 4, TURN / 2, false);
  path.absarc(-edge, -edge, radius, TURN / 2, TURN * 0.75, false);
  return path;
}

const circle = <T extends Path>(path: T, x: number, y: number, radius: number) => path.absarc(x, y, radius, 0, TURN, false);

// Lit in the shader, so the icon needs no lights or textures. Colours are written as sRGB, like the globe's.
function material(glyph: boolean) {
  return new ShaderMaterial({
    uniforms: { glyph: { value: glyph ? 1 : 0 } },
    vertexShader: `
      varying vec3 vNormal;
      varying vec3 vEye;
      varying vec2 vAt;
      void main() {
        vec4 view = modelViewMatrix * vec4(position, 1.0);
        vNormal = normalMatrix * normal;
        vEye = -view.xyz;
        vAt = position.xy * 0.5 + 0.5;
        gl_Position = projectionMatrix * view;
      }`,
    fragmentShader: `
      uniform float glyph;
      varying vec3 vNormal;
      varying vec3 vEye;
      varying vec2 vAt;
      void main() {
        // Instagram's gradient: a glow from below the bottom left, through orange and pink, to blue.
        float t = distance(vAt, vec2(0.3, -0.07)) / 1.28;
        vec3 color = mix(vec3(0.992, 0.957, 0.592), vec3(0.992, 0.349, 0.286), smoothstep(0.05, 0.45, t));
        color = mix(color, vec3(0.839, 0.141, 0.624), smoothstep(0.45, 0.6, t));
        color = mix(color, vec3(0.157, 0.353, 0.922), smoothstep(0.6, 0.9, t));
        color = mix(color, vec3(1.0), glyph);
        vec3 normal = normalize(vNormal);
        vec3 eye = normalize(vEye);
        vec3 light = normalize(vec3(-0.45, 0.7, 0.9));
        float ambient = 0.7 + 0.18 * glyph;
        float diffuse = max(dot(normal, light), 0.0);
        float shine = pow(max(dot(normal, normalize(light + eye)), 0.0), 48.0);
        float rim = pow(1.0 - max(dot(normal, eye), 0.0), 3.0);
        gl_FragColor = vec4(color * (ambient + (1.0 - ambient) * diffuse) + shine * 0.4 + rim * 0.16, 1.0);
      }`,
  });
}

/** Instagram's icon as a solid tile two units wide. It sways on its own, and a tap spins it once round. */
export function createInstagramScene() {
  const scene = new Scene();
  const camera = new PerspectiveCamera(30, 1, 0.1, 20);
  camera.position.z = 7.6;

  const tile = new ExtrudeGeometry(roundedSquare(new Shape(), 0.9, 0.35),
    { depth: 0.36, bevelThickness: 0.1, bevelSize: 0.1, bevelSegments: 6, curveSegments: 16 }).translate(0, 0, -0.18);
  // The camera outline, lens and flash, in Instagram's proportions. They run right through the tile, so both faces carry them.
  const frame = roundedSquare(new Shape(), 0.585, 0.31);
  frame.holes.push(roundedSquare(new Path(), 0.505, 0.23));
  const lens = circle(new Shape(), 0, 0, 0.29);
  lens.holes.push(circle(new Path(), 0, 0, 0.21));
  const marks = new ExtrudeGeometry([frame, lens, circle(new Shape(), 0.325, 0.325, 0.06)],
    { depth: 0.62, bevelThickness: 0.02, bevelSize: 0.015, bevelSegments: 2, curveSegments: 24 }).translate(0, 0, -0.31);

  const icon = new Group().add(new Mesh(tile, material(false)), new Mesh(marks, material(true)));
  scene.add(icon);

  let time = 0;
  let angle = 0;
  let speed = 0;
  let target = 0;
  let pop = 0;

  return {
    scene,
    camera,
    icon,
    tap() {
      target += TURN;
      pop = 1;
    },
    /** `still` drops the idle sway, for people who ask for less motion. A tap still spins. */
    advance(delta: number, still = false) {
      time += delta;
      // A damped spring: quick off the mark, with one small overshoot before it settles.
      speed += ((target - angle) * 60 - speed * 10) * delta;
      angle += speed * delta;
      // Whole turns look the same, so a settled icon goes back to zero and the numbers stay small.
      if (Math.abs(target - angle) < 0.001 && Math.abs(speed) < 0.001) angle = target = speed = 0;
      pop *= Math.exp(-delta * 7);
      const sway = still ? 0 : 1;
      icon.rotation.set(-0.1 + Math.sin(time * 0.9) * 0.1 * sway, angle + Math.sin(time * 0.7) * 0.32 * sway, 0);
      icon.position.y = Math.sin(time * 1.3) * 0.07 * sway;
      icon.scale.setScalar(1 + Math.sin(pop * Math.PI) * 0.08);
    },
    dispose() {
      for (const mesh of icon.children as Mesh<ExtrudeGeometry, ShaderMaterial>[]) {
        mesh.geometry.dispose();
        mesh.material.dispose();
      }
    },
  };
}
