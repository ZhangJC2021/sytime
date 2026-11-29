import { MercatorCoordinate, type CustomLayerInterface, type Point } from 'maplibre-gl';
import { coordinate, scanOrigin, type Vertex } from './model';
import { getSurfaces } from './survey';
import type { CampusTheme } from './style';

const vertexSource = `#version 300 es
layout(location = 0) in vec3 position;
layout(location = 1) in vec3 color;
layout(location = 2) in float place;
uniform mat4 matrix;
uniform float selected;
uniform float hovered;
uniform float darkMode;
out vec3 faceColor;
void main() {
  float luma = dot(color, vec3(0.299, 0.587, 0.114));
  vec3 desat = mix(vec3(luma), color, 0.85);
  vec3 darkBase = clamp(desat * vec3(0.45, 0.47, 0.48) + vec3(0.05, 0.06, 0.06), 0.0, 1.0);
  vec3 base = mix(color, darkBase, darkMode);
  vec3 accent = mix(vec3(0.88, 0.69, 0.43), vec3(0.84, 0.67, 0.42), darkMode);
  float amount = place == selected
    ? mix(0.14, 0.24, darkMode)
    : place == hovered
      ? mix(0.09, 0.16, darkMode)
      : 0.0;
  faceColor = mix(base, accent, amount);
  gl_Position = matrix * vec4(position, 1.0);
}`;
const fragmentSource = `#version 300 es
precision mediump float;
in vec3 faceColor;
out vec4 pixel;
void main() {
  pixel = vec4(faceColor, 1.0);
}`;

function shader(gl: WebGL2RenderingContext, type: number, source: string) {
  const result = gl.createShader(type);
  if (!result) throw new Error('Campus surface shader allocation failed');
  gl.shaderSource(result, source);
  gl.compileShader(result);
  if (gl.getShaderParameter(result, gl.COMPILE_STATUS)) return result;
  const log = gl.getShaderInfoLog(result);
  gl.deleteShader(result);
  throw new Error(log || 'Campus surface shader compilation failed');
}

type SurfaceBuffers = {
  origin: MercatorCoordinate;
  placeNumbers: Map<string, number>;
  pickable: Map<string, { triangles: Vertex[][]; low: Vertex; high: Vertex }>;
  data: Float32Array;
};

let built: SurfaceBuffers | null = null;
function ensureBuilt(): SurfaceBuffers {
  if (built) return built;
  const origin = MercatorCoordinate.fromLngLat(scanOrigin);
  const placeNumbers = new Map<string, number>();
  const pickable = new Map<string, { triangles: Vertex[][]; low: Vertex; high: Vertex }>();
  const rgbCache = new Map<string, [number, number, number]>();
  const surfaces = getSurfaces();
  const data = new Float32Array(surfaces.length * 3 * 7);
  for (let i = 0; i < surfaces.length; i++) {
    const {
      points: [a, b, c],
      color,
      place,
    } = surfaces[i]!;
    const ux = b[0] - a[0],
      uy = b[1] - a[1],
      uz = b[2] - a[2];
    const vx = c[0] - a[0],
      vy = c[1] - a[1],
      vz = c[2] - a[2];
    const nx = uy * vz - uz * vy,
      ny = uz * vx - ux * vz,
      nz = ux * vy - uy * vx;
    const norm = Math.hypot(nx, ny, nz);
    const orientation = nz < 0 ? -1 : 1;
    const light = norm
      ? 0.8 + (0.2 * (orientation * (-0.31 * nx + 0.43 * ny + 0.83 * nz))) / norm
      : 0.8;
    let baseRgb = rgbCache.get(color);
    if (!baseRgb) {
      baseRgb = [
        parseInt(color.slice(1, 3), 16) / 255,
        parseInt(color.slice(3, 5), 16) / 255,
        parseInt(color.slice(5, 7), 16) / 255,
      ];
      rgbCache.set(color, baseRgb);
    }
    const r = baseRgb[0] * light;
    const g = baseRgb[1] * light;
    const bl = baseRgb[2] * light;
    let id = 0;
    if (place) {
      id = placeNumbers.get(place) ?? 0;
      if (!id) {
        id = placeNumbers.size + 1;
        placeNumbers.set(place, id);
      }
    }
    const baseOffset = i * 21;
    const pa = MercatorCoordinate.fromLngLat(coordinate([a[0], a[1]]), a[2]);
    const pb = MercatorCoordinate.fromLngLat(coordinate([b[0], b[1]]), b[2]);
    const pc = MercatorCoordinate.fromLngLat(coordinate([c[0], c[1]]), c[2]);
    const ax = pa.x - origin.x,
      ay = pa.y - origin.y,
      az = pa.z;
    const bx = pb.x - origin.x,
      by = pb.y - origin.y,
      bz = pb.z;
    const cx = pc.x - origin.x,
      cy = pc.y - origin.y,
      cz = pc.z;
    data[baseOffset] = ax;
    data[baseOffset + 1] = ay;
    data[baseOffset + 2] = az;
    data[baseOffset + 3] = r;
    data[baseOffset + 4] = g;
    data[baseOffset + 5] = bl;
    data[baseOffset + 6] = id;
    data[baseOffset + 7] = bx;
    data[baseOffset + 8] = by;
    data[baseOffset + 9] = bz;
    data[baseOffset + 10] = r;
    data[baseOffset + 11] = g;
    data[baseOffset + 12] = bl;
    data[baseOffset + 13] = id;
    data[baseOffset + 14] = cx;
    data[baseOffset + 15] = cy;
    data[baseOffset + 16] = cz;
    data[baseOffset + 17] = r;
    data[baseOffset + 18] = g;
    data[baseOffset + 19] = bl;
    data[baseOffset + 20] = id;
    if (place) {
      const t0: Vertex = [ax, ay, az];
      const t1: Vertex = [bx, by, bz];
      const t2: Vertex = [cx, cy, cz];
      let group = pickable.get(place);
      if (!group) {
        group = {
          triangles: [],
          low: [ax, ay, az],
          high: [ax, ay, az],
        };
        pickable.set(place, group);
      }
      group.triangles.push([t0, t1, t2]);
      group.low[0] = Math.min(group.low[0], ax, bx, cx);
      group.low[1] = Math.min(group.low[1], ay, by, cy);
      group.low[2] = Math.min(group.low[2], az, bz, cz);
      group.high[0] = Math.max(group.high[0], ax, bx, cx);
      group.high[1] = Math.max(group.high[1], ay, by, cy);
      group.high[2] = Math.max(group.high[2], az, bz, cz);
    }
  }
  built = { origin, placeNumbers, pickable, data };
  return built;
}

export function campusSurfaces() {
  let program: WebGLProgram | null = null;
  let buffer: WebGLBuffer | null = null;
  let vao: WebGLVertexArrayObject | null = null;
  let matrixUniform: WebGLUniformLocation | null;
  let selectedUniform: WebGLUniformLocation | null;
  let hoveredUniform: WebGLUniformLocation | null;
  let darkModeUniform: WebGLUniformLocation | null;
  let enabled = false,
    dark = false,
    activePlace: string | undefined,
    hoverPlace: string | undefined,
    active = -1,
    hover = -1;
  // Translate on the CPU before sending to WebGL. Small local coordinates retain
  // the precision needed to line up eaves and walls even at the closest zoom.
  const matrix = new Float32Array(16);
  let width = 0,
    height = 0;
  const layer: CustomLayerInterface = {
    id: 'campus-surfaces',
    type: 'custom',
    renderingMode: '3d',
    onAdd(_map, gl) {
      try {
        const { data, placeNumbers } = ensureBuilt();
        active = activePlace ? (placeNumbers.get(activePlace) ?? -1) : -1;
        hover = hoverPlace ? (placeNumbers.get(hoverPlace) ?? -1) : -1;
        program = gl.createProgram();
        buffer = gl.createBuffer();
        vao = gl.createVertexArray();
        if (!program || !buffer || !vao) throw new Error('Campus surface allocation failed');
        const vertex = shader(gl, gl.VERTEX_SHADER, vertexSource);
        gl.attachShader(program, vertex);
        gl.deleteShader(vertex);
        const fragment = shader(gl, gl.FRAGMENT_SHADER, fragmentSource);
        gl.attachShader(program, fragment);
        gl.deleteShader(fragment);
        gl.linkProgram(program);
        if (!gl.getProgramParameter(program, gl.LINK_STATUS))
          throw new Error(gl.getProgramInfoLog(program) || 'Campus surface program link failed');
        matrixUniform = gl.getUniformLocation(program, 'matrix');
        selectedUniform = gl.getUniformLocation(program, 'selected');
        hoveredUniform = gl.getUniformLocation(program, 'hovered');
        darkModeUniform = gl.getUniformLocation(program, 'darkMode');
        gl.bindVertexArray(vao);
        gl.bindBuffer(gl.ARRAY_BUFFER, buffer);
        gl.bufferData(gl.ARRAY_BUFFER, data, gl.STATIC_DRAW);
        for (const [index, offset, size] of [
          [0, 0, 3],
          [1, 12, 3],
          [2, 24, 1],
        ]) {
          gl.enableVertexAttribArray(index);
          gl.vertexAttribPointer(index, size, gl.FLOAT, false, 28, offset);
        }
        gl.bindVertexArray(null);
        gl.bindBuffer(gl.ARRAY_BUFFER, null);
      } catch (error) {
        gl.deleteProgram(program);
        gl.deleteBuffer(buffer);
        gl.deleteVertexArray(vao);
        throw error;
      }
    },
    onRemove(_map, gl) {
      gl.deleteProgram(program);
      gl.deleteBuffer(buffer);
      gl.deleteVertexArray(vao);
    },
    render(gl, { defaultProjectionData }) {
      if (!enabled || !built) return;
      const { origin, data } = built;
      const source = defaultProjectionData.mainMatrix;
      matrix.set(source);
      for (let row = 0; row < 4; row++)
        matrix[12 + row] = source[row] * origin.x + source[4 + row] * origin.y + source[12 + row];
      width = gl.canvas instanceof HTMLCanvasElement ? gl.canvas.clientWidth : gl.canvas.width;
      height = gl.canvas instanceof HTMLCanvasElement ? gl.canvas.clientHeight : gl.canvas.height;
      gl.disable(gl.CULL_FACE);
      gl.useProgram(program);
      gl.bindVertexArray(vao);
      gl.uniformMatrix4fv(matrixUniform, false, matrix);
      gl.uniform1f(selectedUniform, active);
      gl.uniform1f(hoveredUniform, hover);
      gl.uniform1f(darkModeUniform, dark ? 1 : 0);
      gl.drawArrays(gl.TRIANGLES, 0, data.length / 7);
      gl.bindVertexArray(null);
    },
  };

  function project([x, y, z]: Vertex) {
    const w = matrix[3] * x + matrix[7] * y + matrix[11] * z + matrix[15];
    return [
      (matrix[0] * x + matrix[4] * y + matrix[8] * z + matrix[12]) / w,
      (matrix[1] * x + matrix[5] * y + matrix[9] * z + matrix[13]) / w,
      (matrix[2] * x + matrix[6] * y + matrix[10] * z + matrix[14]) / w,
    ];
  }
  function pick(point: Point): string | undefined {
    if (!enabled || !built || !width || !height) return;
    const x = (2 * point.x) / width - 1,
      y = 1 - (2 * point.y) / height;
    let closest = 1,
      id: string | undefined;
    for (const [place, { triangles, low, high }] of built.pickable) {
      const corners = [];
      for (const u of [low[0], high[0]])
        for (const v of [low[1], high[1]])
          for (const w of [low[2], high[2]]) corners.push(project([u, v, w]));
      // If the near plane crosses the bounds, test the faces directly.
      if (
        corners.every((p) => p[2] >= -1 && p[2] <= 1) &&
        (corners.every((p) => p[0] < x) ||
          corners.every((p) => p[0] > x) ||
          corners.every((p) => p[1] < y) ||
          corners.every((p) => p[1] > y))
      )
        continue;
      for (const triangle of triangles) {
        const [a, b, c] = triangle.map(project);
        const area = (b[0] - a[0]) * (c[1] - a[1]) - (c[0] - a[0]) * (b[1] - a[1]);
        if (Math.abs(area) < 1e-10) continue;
        const u = ((x - a[0]) * (c[1] - a[1]) - (y - a[1]) * (c[0] - a[0])) / area;
        const v = ((b[0] - a[0]) * (y - a[1]) - (b[1] - a[1]) * (x - a[0])) / area;
        if (u < 0 || v < 0 || u + v > 1) continue;
        const depth = a[2] * (1 - u - v) + b[2] * u + c[2] * v;
        if (depth > -1 && depth < closest) {
          id = place;
          closest = depth;
        }
      }
    }
    return id;
  }
  return {
    layer,
    pick,
    mode(value: boolean) {
      enabled = value;
      if (value) {
        const { placeNumbers } = ensureBuilt();
        active = activePlace ? (placeNumbers.get(activePlace) ?? -1) : -1;
        hover = hoverPlace ? (placeNumbers.get(hoverPlace) ?? -1) : -1;
      }
    },
    theme(value: CampusTheme) {
      dark = value === 'dark';
    },
    select(id?: string) {
      activePlace = id;
      active = id && built ? (built.placeNumbers.get(id) ?? -1) : -1;
    },
    hover(id?: string) {
      hoverPlace = id;
      hover = id && built ? (built.placeNumbers.get(id) ?? -1) : -1;
    },
  };
}
