import { MercatorCoordinate, type CustomLayerInterface } from 'maplibre-gl';
import type { PlanPoint } from '../model';
import type { CampusTheme } from '../style';
import { indoorPalette } from './palette';
import { indoorCoordinate, signedArea, triangulate } from './registry';
import type { BuildingIndoorPlan, IndoorFloor, IndoorRing } from './types';

export const floorHeight = 3.4;
const stride = 11;

const vertexSource = `#version 300 es
layout(location=0) in vec2 position;
layout(location=1) in float height;
layout(location=2) in vec2 normal;
layout(location=3) in float material;
layout(location=4) in float room;
layout(location=5) in vec3 color;
layout(location=6) in float shade;
uniform mat4 matrix;
uniform float metres;
uniform float base;
uniform float reveal;
uniform float hoverRoom;
uniform float selectedRoom;
uniform vec2 toCamera;
uniform vec3 sectionColor;
uniform vec3 highlight;
out vec3 faceColor;
out float elevation;
flat out float faceMaterial;
void main() {
  float cut = smoothstep(-0.08, 0.22, dot(normal, toCamera));
  float z = base + height;
  if (material == 1.0) z = base + height * reveal;
  if (material == 2.0 || material == 3.0) {
    z = base + height * mix(2.7, 0.35, cut) * reveal;
  }
  if (material == 4.0) z = mix(-0.16, base, height);
  vec3 tint = material == 3.0 ? mix(color, sectionColor, cut) : color;
  float amount = room < 0.0 ? 0.0 : room == selectedRoom ? 0.62 : room == hoverRoom ? 0.38 : 0.0;
  faceColor = mix(tint, highlight, amount) * shade;
  elevation = z;
  faceMaterial = material;
  gl_Position = matrix * vec4(position, z * metres, 1.0);
}`;

const fragmentSource = `#version 300 es
precision highp float;
in vec3 faceColor;
in float elevation;
flat in float faceMaterial;
uniform float base;
out vec4 pixel;
void main() {
  float shade = 1.0;
  if (faceMaterial == 4.0) {
    float storey = mod(elevation, ${floorHeight});
    float slab = smoothstep(0.02, 0.11, abs(storey - 0.14));
    float light = smoothstep(0.0, 1.7, storey);
    shade = (0.82 + 0.14 * light) * mix(0.83, 1.0, slab);
    shade *= mix(0.92, 1.0, clamp(elevation / max(base, 0.1), 0.0, 1.0));
  }
  pixel = vec4(faceColor * shade, 1.0);
}`;

function compile(gl: WebGL2RenderingContext, type: number, source: string) {
  const shader = gl.createShader(type);
  if (!shader) throw new Error('Indoor shader allocation failed');
  gl.shaderSource(shader, source);
  gl.compileShader(shader);
  if (gl.getShaderParameter(shader, gl.COMPILE_STATUS)) return shader;
  const message = gl.getShaderInfoLog(shader);
  gl.deleteShader(shader);
  throw new Error(message || 'Indoor shader compilation failed');
}

const rgb = (hex: string) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255);

type Projection = {
  matrix: Float32Array;
  origin: MercatorCoordinate;
  elevation: number;
};

type Input = {
  plan: BuildingIndoorPlan;
  floor: IndoorFloor;
  theme: CampusTheme;
};

function createMesh({ plan, floor, theme }: Input, origin: MercatorCoordinate) {
  const data: number[] = [];
  const palette = indoorPalette[theme];
  const colors = new Map<string, number[]>();
  const positions = new Map<PlanPoint, [number, number]>();
  function vertex(
    p: PlanPoint,
    z: number,
    n: PlanPoint,
    material: number,
    room: number,
    color: string,
    shade = 1,
  ) {
    let position = positions.get(p);
    if (!position) {
      const projected = MercatorCoordinate.fromLngLat(indoorCoordinate(plan.anchor, p));
      position = [projected.x - origin.x, projected.y - origin.y];
      positions.set(p, position);
    }
    let fill = colors.get(color);
    if (!fill) {
      fill = rgb(color);
      colors.set(color, fill);
    }
    data.push(...position, z, ...n, material, room, ...fill, shade);
  }
  function surface(ring: IndoorRing, z: number, color: string, room = -1) {
    for (const triangle of triangulate(ring))
      for (const point of triangle) vertex(point, z, [0, 0], 0, room, color);
  }
  function walls(ring: IndoorRing, exterior: boolean) {
    const direction = Math.sign(signedArea(ring));
    const angle = (plan.anchor.rotationDeg * Math.PI) / 180;
    // Include the local grid's offset from true north in the wall normals.
    const [lng, lat] = indoorCoordinate(plan.anchor, [0, 0]);
    const [eastLng, eastLat] = indoorCoordinate(plan.anchor, [1, 0]);
    const heading = Math.atan2(eastLat - lat, (eastLng - lng) * Math.cos((lat * Math.PI) / 180));
    const rotation = Number.isFinite(heading) ? heading : angle;
    const thickness = exterior ? 0.28 : 0.145;
    const wallTop = exterior ? 1 : 1.05;
    const wallMaterial = exterior ? 2 : 1;
    const capMaterial = exterior ? 3 : 1;
    const wallColor = exterior ? palette.shell : palette.wall;
    const capColor = exterior ? palette.shellCap : palette.wallCap;
    // Miter neighboring strips so corners are closed even when their heights differ.
    const normals: PlanPoint[] = ring.map(([ax, ay], index) => {
      const [bx, by] = ring[(index + 1) % ring.length];
      const dx = bx - ax;
      const dy = by - ay;
      const length = Math.hypot(dx, dy) || 1;
      return [(direction * dy) / length, (-direction * dx) / length];
    });
    const inset = ring.map(([x, y], index): PlanPoint => {
      const [ax, ay] = normals[(index + ring.length - 1) % ring.length];
      const [bx, by] = normals[index];
      const weight = thickness / Math.max(0.5, 1 + ax * bx + ay * by);
      return [x - (ax + bx) * weight, y - (ay + by) * weight];
    });
    for (let i = 0; i < ring.length; i++) {
      const j = (i + 1) % ring.length;
      const a = ring[i],
        b = ring[j],
        c = inset[j],
        d = inset[i];
      const [nx, ny] = normals[i];
      if (!nx && !ny) continue;
      const n: PlanPoint = [
        nx * Math.cos(rotation) - ny * Math.sin(rotation),
        nx * Math.sin(rotation) + ny * Math.cos(rotation),
      ];
      const lit = 0.89 + 0.08 * (-0.6 * n[0] + 0.8 * n[1]);
      const quad = (
        p: PlanPoint,
        q: PlanPoint,
        r: PlanPoint,
        s: PlanPoint,
        low: number,
        high: number,
        material: number,
        color: string,
        shade: number,
      ) => {
        for (const [point, z] of [
          [p, low],
          [q, low],
          [r, high],
          [p, low],
          [r, high],
          [s, high],
        ] as const)
          vertex(point, z, n, material, -1, color, shade);
      };
      if (exterior) quad(a, b, b, a, 0, 1, 4, palette.shell, lit);
      quad(a, b, b, a, 0, wallTop, wallMaterial, wallColor, lit);
      quad(d, c, c, d, 0, wallTop, wallMaterial, wallColor, 1.8 - lit);
      quad(a, b, c, d, wallTop, wallTop, capMaterial, capColor, 1);
      if (exterior) {
        // Adjacent segments can cut to different heights; close each end face.
        quad(a, d, d, a, 0, wallTop, wallMaterial, wallColor, 0.92);
        quad(b, c, c, b, 0, wallTop, wallMaterial, wallColor, 0.92);
      }
    }
  }
  surface(floor.outline, 0.015, palette.deck);
  for (const corridor of floor.corridors) surface(corridor.ring, 0.039, palette.corridor);
  for (const [i, room] of floor.spaces.entries()) {
    surface(room.ring, 0.065 + i * 0.00015, palette.rooms[room.category], i);
    walls(room.ring, false);
  }
  walls(floor.outline, true);
  return new Float32Array(data);
}

export function indoorCutaway(onError: () => void) {
  let program: WebGLProgram | null = null;
  let buffer: WebGLBuffer | null = null;
  let vao: WebGLVertexArrayObject | null = null;
  let uniforms: Record<string, WebGLUniformLocation | null> = {};
  let input: Input | undefined;
  let uploaded: Input | undefined;
  let vertexCount = 0;
  let map: Parameters<NonNullable<CustomLayerInterface['onAdd']>>[0];
  let depth: { start: number; from: number; to: number; motion: boolean } | undefined;
  let hovered = -1;
  let selected = -1;
  let projection: Projection | undefined;
  const matrix = new Float32Array(16);
  const ease = (t: number) => 1 - (1 - t) ** 3;
  const progress = (now: number, ms: number) =>
    depth?.motion ? Math.min(1, Math.max(0, (now - depth.start) / ms)) : 1;
  const baseAt = (now: number) =>
    depth ? depth.from + (depth.to - depth.from) * ease(progress(now, 280)) : 0;

  const layer: CustomLayerInterface = {
    id: 'indoor-cutaway',
    type: 'custom',
    renderingMode: '3d',
    onAdd(instance, gl) {
      map = instance;
      try {
        program = gl.createProgram();
        buffer = gl.createBuffer();
        vao = gl.createVertexArray();
        if (!program || !buffer || !vao) throw new Error('Indoor mesh allocation failed');
        for (const [type, source] of [
          [gl.VERTEX_SHADER, vertexSource],
          [gl.FRAGMENT_SHADER, fragmentSource],
        ] as const) {
          const shader = compile(gl, type, source);
          gl.attachShader(program, shader);
          gl.deleteShader(shader);
        }
        gl.linkProgram(program);
        if (!gl.getProgramParameter(program, gl.LINK_STATUS))
          throw new Error(gl.getProgramInfoLog(program) || 'Indoor shader link failed');
        uniforms = Object.fromEntries(
          [
            'matrix',
            'metres',
            'base',
            'reveal',
            'hoverRoom',
            'selectedRoom',
            'toCamera',
            'sectionColor',
            'highlight',
          ].map((name) => [name, gl.getUniformLocation(program!, name)]),
        );
        const binding = gl.getParameter(gl.ARRAY_BUFFER_BINDING);
        gl.bindVertexArray(vao);
        gl.bindBuffer(gl.ARRAY_BUFFER, buffer);
        let offset = 0;
        for (const [index, size] of [2, 1, 2, 1, 1, 3, 1].entries()) {
          gl.enableVertexAttribArray(index);
          gl.vertexAttribPointer(index, size, gl.FLOAT, false, stride * 4, offset * 4);
          offset += size;
        }
        gl.bindVertexArray(null);
        gl.bindBuffer(gl.ARRAY_BUFFER, binding);
      } catch {
        layer.onRemove?.(map, gl);
        onError();
      }
    },
    onRemove(_map, gl) {
      gl.deleteVertexArray(vao);
      gl.deleteBuffer(buffer);
      gl.deleteProgram(program);
      program = buffer = vao = null;
      uploaded = projection = undefined;
    },
    render(gl, { defaultProjectionData: { mainMatrix } }) {
      if (!input || !program || !buffer || !vao) return;
      const { plan, theme } = input;
      const origin =
        projection?.origin ?? MercatorCoordinate.fromLngLat(indoorCoordinate(plan.anchor, [0, 0]));
      if (uploaded !== input) {
        const data = createMesh(input, origin);
        const binding = gl.getParameter(gl.ARRAY_BUFFER_BINDING);
        gl.bindBuffer(gl.ARRAY_BUFFER, buffer);
        gl.bufferData(gl.ARRAY_BUFFER, data, gl.STATIC_DRAW);
        gl.bindBuffer(gl.ARRAY_BUFFER, binding);
        vertexCount = data.length / stride;
        uploaded = input;
      }
      // Translate in double precision before uploading the local matrix.
      matrix.set(mainMatrix);
      for (let row = 0; row < 4; row++)
        matrix[12 + row] =
          mainMatrix[row] * origin.x + mainMatrix[4 + row] * origin.y + mainMatrix[12 + row];
      const now = performance.now();
      const base = baseAt(now);
      const reveal = 0.4 + 0.6 * ease(progress(now, 240));
      projection = { matrix, origin, elevation: base + 0.28 };
      const bearing = (map.getBearing() * Math.PI) / 180;
      const writeDepth = gl.getParameter(gl.DEPTH_WRITEMASK);
      const blend = gl.isEnabled(gl.BLEND);
      const cull = gl.isEnabled(gl.CULL_FACE);
      gl.depthMask(true);
      gl.disable(gl.BLEND);
      gl.disable(gl.CULL_FACE);
      try {
        gl.useProgram(program);
        gl.bindVertexArray(vao);
        gl.uniformMatrix4fv(uniforms.matrix, false, matrix);
        gl.uniform1f(uniforms.metres, origin.meterInMercatorCoordinateUnits());
        gl.uniform1f(uniforms.base, base);
        gl.uniform1f(uniforms.reveal, reveal);
        gl.uniform1f(uniforms.hoverRoom, hovered);
        gl.uniform1f(uniforms.selectedRoom, selected);
        gl.uniform2f(uniforms.toCamera, -Math.sin(bearing), -Math.cos(bearing));
        gl.uniform3fv(uniforms.sectionColor, rgb(indoorPalette[theme].section));
        gl.uniform3fv(uniforms.highlight, rgb(indoorPalette[theme].highlight));
        gl.drawArrays(gl.TRIANGLES, 0, vertexCount);
      } finally {
        gl.bindVertexArray(null);
        gl.depthMask(writeDepth);
        if (blend) gl.enable(gl.BLEND);
        if (cull) gl.enable(gl.CULL_FACE);
      }
      // MapLibre schedules the next animation frame; settled floors need no repaint.
      if (progress(now, 280) < 1) map.triggerRepaint();
    },
  };
  return {
    layer,
    projection: () => projection,
    setFloor(next: Input | undefined, reduced: boolean) {
      if (!next) {
        input = projection = depth = undefined;
        return;
      }
      if (input?.floor !== next.floor) {
        const instant = reduced;
        const now = performance.now();
        const to = (next.floor.level - 1) * floorHeight;
        depth = {
          start: now,
          from: input?.plan === next.plan ? baseAt(now) : to,
          to,
          motion: !instant,
        };
        if (input?.plan !== next.plan) projection = undefined;
      }
      if (input?.floor !== next.floor || input?.theme !== next.theme) input = next;
    },
    highlight(hover: string | undefined, selection: string | undefined) {
      hovered = input?.floor.spaces.findIndex((room) => room.id === hover) ?? -1;
      selected = input?.floor.spaces.findIndex((room) => room.id === selection) ?? -1;
    },
  };
}
