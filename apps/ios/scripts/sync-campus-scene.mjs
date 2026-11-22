// Shared web survey -> offline, native iOS scene coordinates (north at the top).
import fs from 'node:fs/promises';
import { campusData, surfaces, coordinate, boundaryFor } from '../../web/src/maps/campus/survey.ts';
import {
  overviewData,
  overviewRoadSurface,
  overviewHeight,
} from '../../web/src/maps/campus/overview.ts';
import { detailReadings } from '../../web/src/maps/campus/detail-readings.ts';

export async function exportCampusScene(output, project, metresToPlan) {
  const colors = {
    context: '#e3dfd6',
    campus: '#e4e9d4',
    street: '#e5ddc8',
    paving: '#e2daca',
    green: '#c1d7ac',
    garden: '#cbdcb8',
    water: '#a3d2d8',
    court: '#82b3ac',
    track: '#cb927e',
    infield: '#8cae8d',
    field: '#a0bb81',
    'field-stripe': '#a9c696',
    path: '#fffdf4',
    walk: '#fffdf4',
    marking: '#fffbed',
    'court-inlay': '#b2ada0',
  };
  const overviewColors = {
    ...colors,
    street: '#d5d6c7',
    garden: '#c1d7ac',
    court: '#d8a185',
    track: '#bb675b',
    infield: '#84b078',
    field: '#84b078',
    'field-stripe': '#91b980',
  };
  const rank = [
    'context',
    'campus',
    'street',
    'paving',
    'green',
    'garden',
    'water',
    'court',
    'track',
    'infield',
    'field',
    'field-stripe',
    'path',
    'walk',
    'marking',
    'court-inlay',
    'building',
    'structure',
  ];
  const round = (v) => Math.round(v * 1000) / 1000;
  function shapes(features, overview) {
    return [...features]
      .sort((a, b) => rank.indexOf(a.properties.kind) - rank.indexOf(b.properties.kind))
      .flatMap(({ geometry: g, properties: p }, i) => {
        const volume = ['building', 'structure'].includes(p.kind);
        if (volume && !overview && p.planOnly) return [];
        const color = volume ? p.color : (overview ? overviewColors : colors)[p.kind];
        if (!color || !['Polygon', 'LineString'].includes(g.type)) return [];
        const rings = (g.type === 'Polygon' ? g.coordinates : [g.coordinates]).map((ring) =>
          ring.map((point) => project(point).map(round)),
        );
        return [
          {
            rings,
            line: g.type === 'LineString',
            width: round((p.width || 0.4) * metresToPlan),
            color,
            place: p.place,
            building: volume,
            height: volume ? round((overview ? overviewHeight : p.height || 0) * metresToPlan) : 0,
            base: volume ? round((p.base || 0) * metresToPlan) : round(i * 0.003),
          },
        ];
      });
  }
  const groups = new Map();
  for (const surface of surfaces) {
    const key = `${surface.place || ''}/${surface.color}`;
    if (!groups.has(key))
      groups.set(key, { place: surface.place, color: surface.color, vertices: [] });
    for (const [east, north, height] of surface.points) {
      const [x, y] = project(coordinate([east, north]));
      groups.get(key).vertices.push(round(x), round(height * metresToPlan), round(y));
    }
  }
  const details = Object.fromEntries(
    Object.entries(detailReadings).map(([id, text]) => [
      id,
      {
        text,
        height: Math.max(0, ...boundaryFor(id).map((f) => f.properties.height || 0)),
      },
    ]),
  );
  await fs.writeFile(
    `${output}/CampusScene.json`,
    JSON.stringify({
      overview: shapes([...overviewData.features, ...overviewRoadSurface.features], true),
      experimental: shapes(campusData.features, false),
      meshes: [...groups.values()],
      details,
    }) + '\n',
  );
}
