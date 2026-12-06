import type { Feature, FeatureCollection, Polygon } from 'geojson';
import { coordinate, type PlanPoint } from '../model';
import sanyuan from './data/sanyuan.json';
import type {
  BuildingIndoorPlan,
  IndoorAnchor,
  IndoorFloor,
  IndoorRing,
  SpaceCategory,
} from './types';

// JSON imports infer arrays and strings; the registered files use the metric schema above.
const plans = new Map<string, BuildingIndoorPlan>(
  ([sanyuan] as unknown as BuildingIndoorPlan[]).map((plan) => [plan.placeId, plan]),
);

export const getIndoorPlan = (placeId: string) => plans.get(placeId);
export const hasIndoorPlan = (placeId: string) => plans.has(placeId);
export const lowestFloor = (plan: BuildingIndoorPlan) =>
  plan.floors.reduce((lowest, floor) => (floor.level < lowest.level ? floor : lowest));

export function toCampusMetres(anchor: IndoorAnchor, [east, north]: PlanPoint): PlanPoint {
  const rad = (anchor.rotationDeg * Math.PI) / 180;
  return [
    anchor.origin[0] + east * Math.cos(rad) - north * Math.sin(rad),
    anchor.origin[1] + east * Math.sin(rad) + north * Math.cos(rad),
  ];
}

export const indoorCoordinate = (anchor: IndoorAnchor, point: PlanPoint) =>
  coordinate(toCampusMetres(anchor, point));

type FloorProperties = {
  kind: 'footprint' | 'corridor' | 'room';
  name?: string;
  category?: SpaceCategory;
};

export function floorGeoJSON(
  anchor: IndoorAnchor,
  floor: IndoorFloor,
): FeatureCollection<Polygon, FloorProperties> {
  const feature = (
    ring: IndoorRing,
    properties: FloorProperties,
    id?: string,
  ): Feature<Polygon, FloorProperties> => {
    const points = (signedArea(ring) < 0 ? [...ring].reverse() : ring).map((point) =>
      indoorCoordinate(anchor, point),
    );
    points.push(points[0]);
    return {
      type: 'Feature',
      id,
      properties,
      geometry: { type: 'Polygon', coordinates: [points] },
    };
  };
  return {
    type: 'FeatureCollection',
    features: [
      feature(floor.outline, { kind: 'footprint' }),
      ...floor.corridors.map((c) => feature(c.ring, { kind: 'corridor', name: c.name }, c.id)),
      ...floor.spaces.map((s) =>
        feature(s.ring, { kind: 'room', name: s.name, category: s.category }, s.id),
      ),
    ],
  };
}

export function boundsOf(ring: IndoorRing) {
  const x = ring.map(([x]) => x);
  const y = ring.map(([, y]) => y);
  return {
    left: Math.min(...x),
    right: Math.max(...x),
    top: Math.min(...y),
    bottom: Math.max(...y),
  };
}

export function containsPoint(ring: IndoorRing, [x, y]: PlanPoint) {
  let inside = false;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const [ax, ay] = ring[j];
    const [bx, by] = ring[i];
    if (ay > y !== by > y && x < ax + ((bx - ax) * (y - ay)) / (by - ay)) inside = !inside;
  }
  return inside;
}

export function signedArea(ring: IndoorRing) {
  return (
    ring.reduce((sum, [x, y], i) => {
      const [nx, ny] = ring[(i + 1) % ring.length];
      return sum + x * ny - nx * y;
    }, 0) / 2
  );
}

export function interiorAnchor(ring: IndoorRing): PlanPoint {
  // Search for the point with most clearance. Subdivide only cells that can
  // improve on the best candidate (the signed distance is 1-Lipschitz).
  const { left, right, top, bottom } = boundsOf(ring);
  const distance = (p: PlanPoint) => {
    let closest = Infinity;
    for (let i = 0; i < ring.length; i++) {
      const [ax, ay] = ring[i];
      const [bx, by] = ring[(i + 1) % ring.length];
      const dx = bx - ax;
      const dy = by - ay;
      const t = Math.min(
        1,
        Math.max(0, ((p[0] - ax) * dx + (p[1] - ay) * dy) / (dx * dx + dy * dy || 1)),
      );
      closest = Math.min(closest, Math.hypot(ax + dx * t - p[0], ay + dy * t - p[1]));
    }
    return closest * (containsPoint(ring, p) ? 1 : -1);
  };
  let best: PlanPoint = [(left + right) / 2, (top + bottom) / 2];
  let bestDistance = distance(best);
  const search = (p: PlanPoint, half: number) => {
    const d = distance(p);
    if (d > bestDistance) {
      best = p;
      bestDistance = d;
    }
    if (half < 0.005 || d + half * Math.SQRT2 <= bestDistance + (bestDistance > 0 ? 0.04 : 0))
      return;
    const step = half / 2;
    for (const dx of [-step, step])
      for (const dy of [-step, step]) search([p[0] + dx, p[1] + dy], step);
  };
  search(best, Math.max(right - left, bottom - top) / 2);
  return best;
}

const cross = (a: PlanPoint, b: PlanPoint, c: PlanPoint) =>
  (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0]);

export function triangulate(ring: IndoorRing): [PlanPoint, PlanPoint, PlanPoint][] {
  const remaining = signedArea(ring) < 0 ? [...ring].reverse() : [...ring];
  const triangles: [PlanPoint, PlanPoint, PlanPoint][] = [];
  const epsilon = 1e-8;
  while (remaining.length > 3) {
    let clipped = false;
    for (let i = 0; i < remaining.length; i++) {
      const prev = (i + remaining.length - 1) % remaining.length;
      const next = (i + 1) % remaining.length;
      const [a, b, c] = [remaining[prev], remaining[i], remaining[next]];
      const turn = cross(a, b, c);
      if (turn < -epsilon) continue;
      if (turn > epsilon) {
        if (
          remaining.some(
            (p, j) =>
              j !== prev &&
              j !== i &&
              j !== next &&
              cross(a, b, p) >= -epsilon &&
              cross(b, c, p) >= -epsilon &&
              cross(c, a, p) >= -epsilon,
          )
        )
          continue;
        triangles.push([a, b, c]);
      }
      remaining.splice(i, 1);
      clipped = true;
      break;
    }
    if (!clipped) throw new Error('Indoor floor polygon is not a simple ring');
  }
  if (remaining.length === 3 && Math.abs(cross(remaining[0], remaining[1], remaining[2])) > epsilon)
    triangles.push([remaining[0], remaining[1], remaining[2]]);
  return triangles;
}
