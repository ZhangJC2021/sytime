import type { FeatureCollection, Geometry, Polygon as GeoPolygon } from 'geojson';
import clipping, { type MultiPolygon, type Polygon, type Ring } from 'polygon-clipping';
import { type PlanPoint, type Properties, type SurveyFeature } from './model';
import { campusData } from './survey';
import {
  fromOverviewPlan as toMap,
  overviewGates,
  overviewRoutes,
  toOverviewPlan as toMetres,
} from './overview-plan';

function rectangle(w: number, s: number, e: number, n: number): Polygon {
  return [
    [
      [w, s],
      [e, s],
      [e, n],
      [w, n],
      [w, s],
    ],
  ];
}

// Keep long edges and courtyard recesses, rotating each individual wall to its closest axis.
function squareWalls(ring: Ring): Ring {
  const edges = ring.slice(1).map((b, i) => {
    const a = ring[i];
    const axis = Math.abs(b[0] - a[0]) > Math.abs(b[1] - a[1]) ? 1 : 0;
    return { axis, fixed: Math.round((a[axis] + b[axis]) * 2) / 4 };
  });
  const corners: Ring = [];
  for (const [i, edge] of edges.entries()) {
    const previous = edges.at(i - 1)!;
    if (previous.axis !== edge.axis) {
      corners.push(edge.axis === 0 ? [edge.fixed, previous.fixed] : [previous.fixed, edge.fixed]);
    } else if (previous.fixed !== edge.fixed) {
      const join = Math.round(ring[i][1 - edge.axis] * 4) / 4;
      corners.push(
        ...(edge.axis === 0
          ? ([
              [previous.fixed, join],
              [edge.fixed, join],
            ] satisfies Ring)
          : ([
              [join, previous.fixed],
              [join, edge.fixed],
            ] satisfies Ring)),
      );
    }
  }
  return [...corners, corners[0]];
}

function roadPolygons(publicStreet: boolean): MultiPolygon {
  return overviewRoutes.flatMap(({ points, width, street }) => {
    if (Boolean(street) !== publicStreet) return [];
    const radius = width / 2;
    const joints = points.map(([x, y]): Polygon => [
      Array.from({ length: 32 }, (_, i): PlanPoint => [
        x + radius * Math.cos((i * Math.PI) / 16),
        y + radius * Math.sin((i * Math.PI) / 16),
      ]),
    ]);
    return points
      .slice(1)
      .map((b, i): Polygon => {
        const a = points[i];
        const length = Math.hypot(b[0] - a[0], b[1] - a[1]);
        const dx = (radius * (b[1] - a[1])) / length;
        const dy = (radius * (a[0] - b[0])) / length;
        return [
          [
            [a[0] - dx, a[1] - dy],
            [b[0] - dx, b[1] - dy],
            [b[0] + dx, b[1] + dy],
            [a[0] + dx, a[1] + dy],
          ],
        ];
      })
      .concat(joints);
  });
}

// Merge near-coincident wall positions before uniting the wings. A shared wall
// should not become a thin step just because its traces came from different roofs.
function alignWalls(polygons: Polygon[]): Polygon[] {
  const snap = ([0, 1] as const).map((axis) => {
    const positions = [...new Set(polygons.flatMap(([ring]) => ring.map((p) => p[axis])))].sort(
      (a, b) => a - b,
    );
    const groups: number[][] = [];
    for (const n of positions) {
      const group = groups.at(-1);
      if (group && n - group[0] <= 1.5) group.push(n);
      else groups.push([n]);
    }
    return new Map(
      groups.flatMap((group) => {
        const shared = Math.round((group[0] + group.at(-1)!) * 2) / 4;
        return group.map((n) => [n, shared] as const);
      }),
    );
  });
  return polygons.map(([ring]) => [ring.map(([x, y]) => [snap[0].get(x)!, snap[1].get(y)!])]);
}

// Cover road cuts with orthogonal rectangles. A cut against the exact diagonal line would
// reintroduce walls off the campus axes. Only roads that actually touch the footprint can cause a cut.
function roadClearance(building: MultiPolygon): MultiPolygon {
  const overlap = clipping.intersection(building, roads);
  return overlap.flatMap(([ring]) => {
    const xs = ring.map(([x]) => x);
    const ys = ring.map(([, y]) => y);
    const roundDown = (n: number) => Math.floor((n - 0.15) * 4) / 4;
    const roundUp = (n: number) => Math.ceil((n + 0.15) * 4) / 4;
    return [
      rectangle(
        roundDown(Math.min(...xs)),
        roundDown(Math.min(...ys)),
        roundUp(Math.max(...xs)),
        roundUp(Math.max(...ys)),
      ),
    ];
  });
}

const streets = clipping.union(roadPolygons(true));
const paths = clipping.union(roadPolygons(false));
const roads = clipping.union(streets, paths);
const buildings = new Map<string, Polygon[]>();
for (const { properties, geometry } of campusData.features) {
  const { place, kind } = properties;
  if (!place || overviewGates.has(place) || kind !== 'building' || geometry.type !== 'Polygon')
    continue;
  const squared = squareWalls(geometry.coordinates[0].map(toMetres));
  if (squared.length < 4) continue;
  const group = buildings.get(place) ?? [];
  group.push([squared]);
  buildings.set(place, group);
}

// The two Red Halls share a frontage across the central avenue.
const halls = ['west-red', 'east-red'];
const alignedHalls = alignWalls(halls.map((id) => buildings.get(id)![0]));
halls.forEach((id, i) => buildings.set(id, [alignedHalls[i]]));
for (const [id, polygons] of buildings) buildings.set(id, alignWalls(polygons));

// These ranges border the south avenue. Use whole wings set back from the
// avenue and adjacent courtyards, rather than retaining the narrow cutoffs.
buildings.set('panshui', [
  rectangle(-79, -277, -46.5, -263.5),
  rectangle(-54, -315, -38, -273),
  rectangle(-79, -315, -38, -296),
  rectangle(-79, -297, -71.5, -284.5),
]);
buildings.set('daomeng', [rectangle(-79, -221.5, -28, -212.5), rectangle(-44, -231, -28, -221.5)]);

export const overviewHeight = 6;
// Building colors from the YourTJ-Hub map palette.
const buildingPalette: Record<string, string> = {
  library: '#dfb58e',
  panshui: '#e8c990',
  caiqin: '#c5cddb',
  gym: '#e4b89e',
};
function area(ring: Ring) {
  return Math.abs(
    ring.slice(1).reduce((sum, [x, y], i) => sum + ring[i][0] * y - x * ring[i][1], 0) / 2,
  );
}

const simplified: SurveyFeature[] = [];
for (const [place, polygons] of buildings) {
  const joined =
    place === 'laixiu'
      ? clipping.difference(polygons, buildings.get('library')!)
      : clipping.union(polygons);
  const clearance = roadClearance(joined);
  const parts = clearance.length ? clipping.difference(joined, clearance) : joined;
  for (const rings of parts) {
    if (area(rings[0]) < 1) continue;
    simplified.push({
      type: 'Feature',
      geometry: { type: 'Polygon', coordinates: rings.map((ring) => ring.map(toMap)) },
      properties: {
        place,
        kind: 'building',
        color: buildingPalette[place] ?? '#ede3cc',
        height: overviewHeight,
      },
    });
  }
}

// Represent each pond as a simple geometric fill. Preserve the two separate basins at 泮池.
const pondPlans = new Map<string, Ring[]>([
  [
    'bixia',
    [
      [
        [-148, -79],
        [-136, -76],
        [-106, -75],
        [-100, -79],
        [-101, -90],
        [-110, -101],
        [-144, -101.5],
        [-148, -95],
      ],
    ],
  ],
  [
    'panchi',
    [
      rectangle(-79, -253.5, -62, -230)[0].slice(0, -1),
      rectangle(-57, -253.5, -32, -230)[0].slice(0, -1),
    ],
  ],
]);
const retainedKinds = new Set([
  'campus',
  'context',
  'green',
  'garden',
  'water',
  'court',
  'track',
  'field',
  'infield',
  'field-stripe',
  'marking',
]);
for (const feature of campusData.features) {
  const { kind, place } = feature.properties;
  if (!retainedKinds.has(kind) || (kind === 'water' && place && pondPlans.has(place))) continue;
  if (kind === 'garden' && place !== 'daoshan') continue;
  const lawnBounds =
    place === 'west-lawn' ? [-141, -96] : place === 'east-lawn' ? [-74, -26] : undefined;
  if (kind === 'green' && lawnBounds) {
    simplified.push({
      ...feature,
      geometry: {
        type: 'Polygon',
        coordinates: [rectangle(lawnBounds[0], 34.25, lawnBounds[1], 65.5)[0].map(toMap)],
      },
    });
    continue;
  }
  if (kind === 'garden' && place === 'daoshan') {
    const hill: Ring = [
      [-144, -42],
      [-131, -34],
      [-108, -34],
      [-88, -44],
      [-89, -56],
      [-103, -65.5],
      [-137, -65],
      [-146, -56],
    ];
    simplified.push({
      ...feature,
      geometry: { type: 'Polygon', coordinates: [[...hill, hill[0]].map(toMap)] },
    });
  } else {
    simplified.push(feature);
  }
}
for (const [place, rings] of pondPlans) {
  for (const ring of rings) {
    simplified.push({
      type: 'Feature',
      geometry: { type: 'Polygon', coordinates: [[...ring, ring[0]].map(toMap)] },
      properties: { place, kind: 'water' },
    });
  }
}

export const overviewData: FeatureCollection<Geometry, Properties> = {
  type: 'FeatureCollection',
  features: simplified,
};
export const overviewRoadSurface: FeatureCollection<GeoPolygon, Properties> = {
  type: 'FeatureCollection',
  features: [
    ...streets.map((rings) => ({ rings, kind: 'street' })),
    ...paths.map((rings) => ({ rings, kind: 'path' })),
  ].map(({ rings, kind }) => ({
    type: 'Feature',
    geometry: { type: 'Polygon', coordinates: rings.map((ring) => ring.map(toMap)) },
    properties: { kind },
  })),
};
export const overviewCenters = new Map(
  campusData.features.flatMap(
    ({ geometry, properties: { kind, place } }): [string, PlanPoint][] => {
      if (kind !== 'place' || !place || geometry.type !== 'Point') return [];
      const gate = overviewGates.get(place);
      return [[place, gate ? toMap(gate) : (geometry.coordinates as PlanPoint)]];
    },
  ),
);
export const overviewLabels: FeatureCollection<Geometry, Properties> = {
  type: 'FeatureCollection',
  features: [
    ...Array.from(overviewCenters, ([place, coordinates]): SurveyFeature => ({
      type: 'Feature',
      geometry: { type: 'Point', coordinates },
      properties: {
        kind: 'place',
        place,
        ...(overviewGates.has(place) ? { barrier: 'gate' } : {}),
      },
    })),
    ...overviewRoutes.flatMap(({ name, points }): SurveyFeature[] =>
      name
        ? [
            {
              type: 'Feature',
              geometry: { type: 'LineString', coordinates: points.map(toMap) },
              properties: { kind: 'road-name', name },
            },
          ]
        : [],
    ),
  ],
};
export function overviewBoundary(id: string) {
  return simplified.filter((f) => f.geometry.type === 'Polygon' && f.properties.place === id);
}
