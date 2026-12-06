import { MercatorCoordinate, type Map as MapLibreMap } from 'maplibre-gl';
import type { PlanPoint } from '../model';
import type { CampusTheme } from '../style';
import type { indoorCutaway } from './cutaway-layer';
import { indoorPalette } from './palette';
import { boundsOf, containsPoint, indoorCoordinate, interiorAnchor } from './registry';
import type {
  BuildingIndoorPlan,
  IndoorCorridor,
  IndoorFloor,
  IndoorSpace,
  SpaceCategory,
} from './types';

const priority: SpaceCategory[] = [
  'classroom',
  'office',
  'meeting',
  'hall',
  'service',
  'elevator',
  'stair',
  'restroom',
  'storage',
  'other',
];
const anchors = new WeakMap<IndoorCorridor, PlanPoint>();
const boundsOverlap = (a: Box, b: Box) =>
  a.left < b.right && a.right > b.left && a.top < b.bottom && a.bottom > b.top;

// At the anchor's Y, the two nearest edge crossings bound the local
// horizontal span, including for rotated and concave rooms.
function widthAtAnchor(ring: PlanPoint[], [x, y]: PlanPoint) {
  let left = -Infinity;
  let right = Infinity;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const [ax, ay] = ring[j];
    const [bx, by] = ring[i];
    if (ay > y === by > y) continue;
    const crossing = ax + ((bx - ax) * (y - ay)) / (by - ay);
    if (crossing <= x) left = Math.max(left, crossing);
    else right = Math.min(right, crossing);
  }
  return 2 * Math.min(x - left, right - x);
}

type Box = ReturnType<typeof boundsOf>;
type FloorView = {
  plan: BuildingIndoorPlan;
  floor: IndoorFloor;
  mode: '2d' | '2.5d';
};
type ScreenRoom = {
  room: IndoorSpace;
  ring: PlanPoint[];
  anchor: PlanPoint;
  box: Box;
};

export function indoorLabelOverlay(
  map: MapLibreMap,
  host: HTMLElement,
  cutaway: ReturnType<typeof indoorCutaway>,
  reduced: boolean,
) {
  const canvas = document.createElement('canvas');
  canvas.className = 'indoor-labels-canvas';
  canvas.setAttribute('aria-hidden', 'true');
  canvas.hidden = true;
  host.append(canvas);
  const ctx = canvas.getContext('2d');
  let view: FloorView | undefined;
  let theme: CampusTheme = 'light';
  let started = 0;
  let prepared: ReturnType<typeof prepare> | undefined;
  let rooms: ScreenRoom[] = [];

  function prepare({ plan, floor }: FloorView) {
    const position = (point: PlanPoint) => {
      const lngLat = indoorCoordinate(plan.anchor, point);
      return { lngLat, mercator: MercatorCoordinate.fromLngLat(lngLat) };
    };
    const entry = <T extends IndoorCorridor>(space: T) => {
      let anchor = anchors.get(space);
      if (!anchor) {
        anchor = interiorAnchor(space.ring);
        anchors.set(space, anchor);
      }
      return { space, anchor: position(anchor), ring: space.ring.map(position) };
    };
    return {
      rooms: [...floor.spaces]
        .sort((a, b) => priority.indexOf(a.category) - priority.indexOf(b.category))
        .map(entry),
      corridors: floor.corridors.map(entry),
    };
  }

  function wrap(name: string, maxWidth: number, context: CanvasRenderingContext2D) {
    if (context.measureText(name).width <= maxWidth) return [name];
    const semantic = /^(匡亚明)(实验班\d+)$/.exec(name) ?? /^(.+?)(（.+）)$/.exec(name);
    const candidates = semantic
      ? [[semantic[1], semantic[2]]]
      : Array.from({ length: name.length - 1 }, (_, i) => i + 1)
          .filter((i) => !/\d|[）]/.test(name[i]) && name[i - 1] !== '（')
          .map((i) => [name.slice(0, i), name.slice(i)])
          .sort(
            (a, b) => Math.abs(a[0].length - a[1].length) - Math.abs(b[0].length - b[1].length),
          );
    return candidates.find((lines) =>
      lines.every((line) => context.measureText(line).width <= maxWidth),
    );
  }

  function draw() {
    if (!view || !ctx || !prepared) return;
    const width = map.getCanvas().clientWidth;
    const height = map.getCanvas().clientHeight;
    const ratio = window.devicePixelRatio || 1;
    const pixelWidth = Math.round(width * ratio);
    const pixelHeight = Math.round(height * ratio);
    if (canvas.width !== pixelWidth || canvas.height !== pixelHeight) {
      canvas.width = pixelWidth;
      canvas.height = pixelHeight;
    }
    ctx.setTransform(ratio, 0, 0, ratio, 0, 0);
    ctx.clearRect(0, 0, width, height);
    const projection = view.mode === '2.5d' ? cutaway.projection() : undefined;
    if (view.mode === '2.5d' && !projection) return;
    const z =
      projection && projection.elevation * projection.origin.meterInMercatorCoordinateUnits();
    function project(p: {
      lngLat: PlanPoint;
      mercator: MercatorCoordinate;
    }): PlanPoint | undefined {
      if (!projection || z === undefined) {
        const { x, y } = map.project(p.lngLat);
        return [x, y];
      }
      const { matrix: m, origin } = projection;
      const x = p.mercator.x - origin.x;
      const y = p.mercator.y - origin.y;
      const w = m[3] * x + m[7] * y + m[11] * z + m[15];
      if (w <= 0) return;
      return [
        ((1 + (m[0] * x + m[4] * y + m[8] * z + m[12]) / w) * width) / 2,
        ((1 - (m[1] * x + m[5] * y + m[9] * z + m[13]) / w) * height) / 2,
      ];
    }
    rooms = [];
    for (const entry of prepared.rooms) {
      const anchor = project(entry.anchor);
      if (!anchor) continue;
      const ring = entry.ring.map(project);
      if (!ring.every((point) => point !== undefined)) continue;
      rooms.push({ room: entry.space, ring, anchor, box: boundsOf(ring) });
    }
    const progress = reduced ? 1 : Math.min(1, (performance.now() - started) / 240);
    ctx.globalAlpha = 1 - (1 - progress) ** 3;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.lineJoin = 'round';
    ctx.lineWidth = 2.6;
    ctx.strokeStyle = indoorPalette[theme].halo;
    ctx.fillStyle = indoorPalette[theme].ink;
    const placed: Box[] = [];
    for (const {
      room,
      ring,
      box,
      anchor: [x, y],
    } of rooms) {
      const w = Math.min(box.right - box.left, widthAtAnchor(ring, [x, y]) + 6);
      const h = box.bottom - box.top;
      if (x < 0 || x > width || y < 0 || y > height || h < 10 || w < 12) continue;
      const maxFont = Math.min(13, Math.max(9, Math.floor(h * 0.47)));
      const name = room.shortName ?? room.name;
      for (let size = maxFont; size >= 9; size--) {
        const lineHeight = size + 2;
        ctx.font = `600 ${size}px system-ui, sans-serif`;
        const lines = wrap(name, Math.max(25, w - 2), ctx);
        if (!lines || (lines.length > 1 && h < lineHeight * 1.65)) continue;
        const dx = Math.max(...lines.map((line) => ctx.measureText(line).width)) / 2 + 3;
        const dy = (lines.length * lineHeight) / 2 + 1;
        const label = { left: x - dx, right: x + dx, top: y - dy, bottom: y + dy };
        if (
          label.left < 0 ||
          label.right > width ||
          label.top < 0 ||
          label.bottom > height ||
          placed.some((other) => boundsOverlap(label, other))
        )
          continue;
        for (const [i, line] of lines.entries()) {
          const baseline = y + (i - (lines.length - 1) / 2) * lineHeight;
          ctx.strokeText(line, x, baseline);
          ctx.fillText(line, x, baseline);
        }
        placed.push(label);
        break;
      }
    }
    // Corridors get a quieter caption along their long axis, after all rooms
    // have been placed. Use the rotated caption's bounds for the same collision check.
    ctx.font = '500 10px system-ui, sans-serif';
    ctx.globalAlpha *= 0.83;
    for (const corridor of prepared.corridors) {
      const anchor = project(corridor.anchor);
      const points = corridor.ring.map(project);
      if (!anchor || !points.every((point) => point !== undefined)) continue;
      const [x, y] = anchor;
      let length = 0;
      let angle = 0;
      for (let i = 0; i < points.length; i++) {
        const [ax, ay] = points[i];
        const [bx, by] = points[(i + 1) % points.length];
        const distance = Math.hypot(bx - ax, by - ay);
        if (distance <= length) continue;
        length = distance;
        angle = Math.atan2(by - ay, bx - ax);
      }
      if (angle < -Math.PI / 2) angle += Math.PI;
      if (angle > Math.PI / 2) angle -= Math.PI;
      const name = corridor.space.name.replace(/（走廊）$/, '');
      const textWidth = ctx.measureText(name).width;
      if (length < textWidth + 16) continue;
      const c = Math.abs(Math.cos(angle));
      const s = Math.abs(Math.sin(angle));
      const dx = (textWidth * c + 12 * s) / 2 + 3;
      const dy = (textWidth * s + 12 * c) / 2 + 3;
      const label = { left: x - dx, right: x + dx, top: y - dy, bottom: y + dy };
      if (
        label.left < 0 ||
        label.right > width ||
        label.top < 0 ||
        label.bottom > height ||
        placed.some((other) => boundsOverlap(label, other))
      )
        continue;
      ctx.save();
      ctx.translate(x, y);
      ctx.rotate(angle);
      ctx.strokeText(name, 0, 0);
      ctx.fillText(name, 0, 0);
      ctx.restore();
      placed.push(label);
    }
    if (progress < 1) map.triggerRepaint();
  }
  map.on('render', draw);
  return {
    setFloor(next: FloorView | undefined, nextTheme: CampusTheme) {
      if (next?.floor !== view?.floor) {
        started = performance.now();
        prepared = next ? prepare(next) : undefined;
      }
      if (next?.floor !== view?.floor || next?.mode !== view?.mode) rooms = [];
      view = next;
      theme = nextTheme;
      canvas.hidden = !view;
    },
    hitTestRoom([x, y]: PlanPoint) {
      return rooms.find(
        ({ box, ring }) =>
          x >= box.left &&
          x <= box.right &&
          y >= box.top &&
          y <= box.bottom &&
          containsPoint(ring, [x, y]),
      )?.room;
    },
    destroy() {
      map.off('render', draw);
      canvas.remove();
    },
  };
}
