import type {
  LayerSpecification,
  LightSpecification,
  Map as MapLibreMap,
  StyleSpecification,
  ExpressionSpecification,
} from 'maplibre-gl';
import { campusData } from './survey';
import { overviewData, overviewHeight, overviewLabels, overviewRoadSurface } from './overview';
import { indoorPalette } from './indoor/palette';

export type CampusTheme = 'light' | 'dark';

const kind = (...values: string[]): ExpressionSpecification => [
  'in',
  ['get', 'kind'],
  ['literal', values],
];

const overviewBuildingDarkColor: ExpressionSpecification = [
  'match',
  ['get', 'color'],
  '#ede3cc',
  '#4a483f',
  '#dfb58e',
  '#664c38',
  '#e8c990',
  '#695637',
  '#c5cddb',
  '#434e61',
  '#e4b89e',
  '#684b3e',
  '#d6d8cf',
  '#474d49',
  '#4a483f',
];

const experimentalVolumeDarkColor: ExpressionSpecification = [
  'case',
  ['boolean', ['feature-state', 'selected'], false],
  '#8f6d45',
  ['boolean', ['feature-state', 'hover'], false],
  '#785c3d',
  [
    'match',
    ['get', 'color'],
    '#eee8da',
    '#524f46',
    '#cfbea5',
    '#594c3d',
    '#e9deca',
    '#595143',
    '#c58566',
    '#6b4333',
    '#9f6e54',
    '#5a3b2c',
    '#524f46',
  ],
];

const experimentalVolumeLightColor: ExpressionSpecification = [
  'case',
  ['boolean', ['feature-state', 'selected'], false],
  '#dab890',
  ['boolean', ['feature-state', 'hover'], false],
  '#e6cfae',
  ['get', 'color'],
];

function lightForTheme(theme: CampusTheme): LightSpecification {
  return theme === 'dark'
    ? { anchor: 'viewport', color: '#cfd9e3', intensity: 0.36, position: [1.5, 200, 35] }
    : { anchor: 'viewport', color: '#fff9e9', intensity: 0.28, position: [1.5, 200, 35] };
}

type PaintProp = Parameters<MapLibreMap['setPaintProperty']>[1];
type PaintValue = Parameters<MapLibreMap['setPaintProperty']>[2];

function paintForTheme(theme: CampusTheme): Record<string, Record<string, PaintValue>> {
  if (theme === 'light') {
    return {
      paper: { 'background-color': '#f0eee5' },
      'context-blocks': { 'fill-color': '#e3dfd6' },
      'campus-ground': { 'fill-color': '#e4e9d4' },
      'street-surface': { 'fill-color': '#e5ddc8' },
      'street-lines': { 'line-color': '#e5ddc8' },
      'street-divider': { 'line-color': '#fffaf0' },
      paving: { 'fill-color': '#e2daca', 'fill-outline-color': '#d5cdbb' },
      planting: { 'fill-color': ['match', ['get', 'kind'], 'garden', '#cbdcb8', '#c1d7ac'] },
      'water-basins': { 'fill-color': '#a3d2d8', 'fill-outline-color': '#84bdc6' },
      'court-surfaces': { 'fill-color': '#82b3ac', 'fill-outline-color': '#f8fbef' },
      'running-surface': { 'fill-color': '#cb927e' },
      'stadium-grass': {
        'fill-color': ['match', ['get', 'kind'], 'infield', '#8cae8d', '#a0bb81'],
      },
      'turf-stripes': { 'fill-color': '#a9c696', 'fill-opacity': 0.5 },
      'paths-edge': { 'line-color': '#d0d3bf' },
      'paths-paving': { 'line-color': '#fffdf4' },
      'court-inlay': { 'line-color': '#b2ada0' },
      'sport-markings': { 'line-color': '#fffbed', 'line-opacity': 0.85 },
      'tree-shadows': { 'circle-color': '#82976b', 'circle-opacity': 0.18 },
      'wall-shadows': { 'fill-color': '#777e67', 'fill-opacity': 0.15 },
      volumes: { 'fill-extrusion-color': experimentalVolumeLightColor },
      'overview-context-blocks': { 'fill-color': '#e3dfd6' },
      'overview-campus-ground': { 'fill-color': '#e4e9d4' },
      'overview-planting': { 'fill-color': '#c1d7ac', 'fill-opacity': 0.9 },
      'overview-water-basins': { 'fill-color': '#a3d2d8', 'fill-outline-color': '#84bdc6' },
      'overview-court-surfaces': { 'fill-color': '#d8a185', 'fill-outline-color': '#ffffff' },
      'overview-running-surface': { 'fill-color': '#bb675b' },
      'overview-stadium-grass': { 'fill-color': '#84b078' },
      'overview-turf-stripes': { 'fill-color': '#91b980' },
      'overview-sport-markings': { 'line-color': '#fffbed', 'line-opacity': 0.85 },
      'overview-streets': { 'fill-color': '#d5d6c7' },
      'overview-paths': { 'fill-color': '#fffdf4', 'fill-outline-color': '#d5d6c7' },
      'overview-shadows': { 'fill-color': '#707b60', 'fill-opacity': 0.13 },
      'overview-roofs': { 'fill-color': ['get', 'color'], 'fill-outline-color': '#bfb69f' },
      'overview-blocks': { 'fill-extrusion-color': ['get', 'color'] },
    };
  }
  return {
    paper: { 'background-color': '#141916' },
    'context-blocks': { 'fill-color': '#1c231f' },
    'campus-ground': { 'fill-color': '#1a241e' },
    'street-surface': { 'fill-color': '#252c28' },
    'street-lines': { 'line-color': '#252c28' },
    'street-divider': { 'line-color': '#47524b' },
    paving: { 'fill-color': '#232925', 'fill-outline-color': '#2f3732' },
    planting: { 'fill-color': ['match', ['get', 'kind'], 'garden', '#29402e', '#243829'] },
    'water-basins': { 'fill-color': '#1d3c47', 'fill-outline-color': '#295361' },
    'court-surfaces': { 'fill-color': '#234542', 'fill-outline-color': '#5a7a75' },
    'running-surface': { 'fill-color': '#5c3932' },
    'stadium-grass': { 'fill-color': ['match', ['get', 'kind'], 'infield', '#253f2a', '#2c472c'] },
    'turf-stripes': { 'fill-color': '#325236', 'fill-opacity': 0.55 },
    'paths-edge': { 'line-color': '#202723' },
    'paths-paving': { 'line-color': '#343e38' },
    'court-inlay': { 'line-color': '#474e48' },
    'sport-markings': { 'line-color': '#8fa195', 'line-opacity': 0.72 },
    'tree-shadows': { 'circle-color': '#090d0b', 'circle-opacity': 0.35 },
    'wall-shadows': { 'fill-color': '#080b09', 'fill-opacity': 0.38 },
    volumes: { 'fill-extrusion-color': experimentalVolumeDarkColor },
    'overview-context-blocks': { 'fill-color': '#1c231f' },
    'overview-campus-ground': { 'fill-color': '#1a241e' },
    'overview-planting': { 'fill-color': '#243829', 'fill-opacity': 0.92 },
    'overview-water-basins': { 'fill-color': '#1d3c47', 'fill-outline-color': '#295361' },
    'overview-court-surfaces': { 'fill-color': '#5b4136', 'fill-outline-color': '#8d7468' },
    'overview-running-surface': { 'fill-color': '#633630' },
    'overview-stadium-grass': { 'fill-color': '#26422a' },
    'overview-turf-stripes': { 'fill-color': '#2e4e32' },
    'overview-sport-markings': { 'line-color': '#8fa195', 'line-opacity': 0.72 },
    'overview-streets': { 'fill-color': '#252c28' },
    'overview-paths': { 'fill-color': '#343e38', 'fill-outline-color': '#262e29' },
    'overview-shadows': { 'fill-color': '#080b09', 'fill-opacity': 0.34 },
    'overview-roofs': { 'fill-color': overviewBuildingDarkColor, 'fill-outline-color': '#686b60' },
    'overview-blocks': { 'fill-extrusion-color': overviewBuildingDarkColor },
  };
}

function withThemePaint(
  layer: LayerSpecification,
  paints: Record<string, Record<string, PaintValue>>,
): LayerSpecification {
  const override = paints[layer.id];
  if (!override) return layer;
  return {
    ...layer,
    paint: { ...('paint' in layer ? layer.paint : {}), ...override },
  } as LayerSpecification;
}

export function applyStyleTheme(map: MapLibreMap, theme: CampusTheme) {
  map.setLight(lightForTheme(theme));
  const paints = { ...paintForTheme(theme), ...indoorPaint(theme) };
  for (const [layerId, props] of Object.entries(paints)) {
    if (!map.getLayer(layerId)) continue;
    for (const [prop, value] of Object.entries(props)) {
      map.setPaintProperty(layerId, prop as PaintProp, value);
    }
  }
}
export function placeLabelOrder(selected?: string): ExpressionSpecification {
  return [
    'case',
    ['==', ['get', 'place'], selected ?? ''],
    -2,
    ['==', ['get', 'barrier'], 'gate'],
    -1,
    0,
  ];
}

const layers: LayerSpecification[] = [
  { id: 'paper', type: 'background', paint: { 'background-color': '#f0eee5' } },
  {
    id: 'context-blocks',
    type: 'fill',
    source: 'survey',
    filter: kind('context'),
    paint: { 'fill-color': '#e3dfd6' },
  },
  {
    id: 'campus-ground',
    type: 'fill',
    source: 'survey',
    filter: kind('campus'),
    paint: { 'fill-color': '#e4e9d4' },
  },
  {
    id: 'street-surface',
    type: 'fill',
    source: 'survey',
    filter: ['all', kind('street'), ['==', ['geometry-type'], 'Polygon']],
    paint: { 'fill-color': '#e5ddc8' },
  },
  {
    id: 'street-lines',
    type: 'line',
    source: 'survey',
    filter: ['all', kind('street'), ['==', ['geometry-type'], 'LineString']],
    layout: { 'line-cap': 'round' },
    paint: {
      'line-color': '#e5ddc8',
      'line-width': [
        'interpolate',
        ['exponential', 2],
        ['zoom'],
        16,
        ['get', 'width'],
        21,
        ['*', ['get', 'width'], 32],
      ],
    },
  },
  {
    id: 'street-divider',
    type: 'line',
    source: 'survey',
    filter: kind('street-center'),
    paint: { 'line-color': '#fffaf0', 'line-width': 1.2, 'line-dasharray': [5, 4] },
  },
  {
    id: 'paving',
    type: 'fill',
    source: 'survey',
    filter: kind('paving'),
    paint: { 'fill-color': '#e2daca', 'fill-outline-color': '#d5cdbb' },
  },
  {
    id: 'planting',
    type: 'fill',
    source: 'survey',
    filter: kind('green', 'garden'),
    paint: { 'fill-color': ['match', ['get', 'kind'], 'garden', '#cbdcb8', '#c1d7ac'] },
  },
  {
    id: 'water-basins',
    type: 'fill',
    source: 'survey',
    filter: kind('water'),
    paint: { 'fill-color': '#a3d2d8', 'fill-outline-color': '#84bdc6' },
  },
  {
    id: 'court-surfaces',
    type: 'fill',
    source: 'survey',
    filter: kind('court'),
    paint: { 'fill-color': '#82b3ac', 'fill-outline-color': '#f8fbef' },
  },
  {
    id: 'running-surface',
    type: 'fill',
    source: 'survey',
    filter: kind('track'),
    paint: { 'fill-color': '#cb927e' },
  },
  {
    id: 'stadium-grass',
    type: 'fill',
    source: 'survey',
    filter: kind('infield', 'field'),
    paint: { 'fill-color': ['match', ['get', 'kind'], 'infield', '#8cae8d', '#a0bb81'] },
  },
  {
    id: 'turf-stripes',
    type: 'fill',
    source: 'survey',
    filter: kind('field-stripe'),
    paint: { 'fill-color': '#a9c696', 'fill-opacity': 0.5 },
  },
  {
    id: 'paths-edge',
    type: 'line',
    source: 'survey',
    filter: kind('path', 'walk'),
    layout: { 'line-cap': 'round', 'line-join': 'round' },
    paint: {
      'line-color': '#d0d3bf',
      'line-width': [
        'interpolate',
        ['exponential', 2],
        ['zoom'],
        16,
        ['*', ['get', 'width'], 1.3],
        19,
        ['*', ['get', 'width'], 10.4],
      ],
    },
  },
  {
    id: 'paths-paving',
    type: 'line',
    source: 'survey',
    filter: kind('path', 'walk'),
    layout: { 'line-cap': 'round', 'line-join': 'round' },
    paint: {
      'line-color': '#fffdf4',
      'line-width': [
        'interpolate',
        ['exponential', 2],
        ['zoom'],
        16,
        ['get', 'width'],
        19,
        ['*', ['get', 'width'], 8],
      ],
    },
  },
  {
    id: 'court-inlay',
    type: 'line',
    source: 'survey',
    minzoom: 18,
    filter: kind('court-inlay'),
    paint: {
      'line-color': '#b2ada0',
      'line-width': ['interpolate', ['exponential', 2], ['zoom'], 18, 1, 22, 16],
    },
  },

  {
    id: 'sport-markings',
    type: 'line',
    source: 'survey',
    filter: kind('marking'),
    paint: {
      'line-color': '#fffbed',
      'line-width': ['interpolate', ['linear'], ['zoom'], 16, 0.35, 20, 1.6],
      'line-opacity': 0.85,
    },
  },
  {
    id: 'tree-shadows',
    type: 'circle',
    source: 'survey',
    filter: kind('tree'),
    paint: {
      'circle-radius': [
        'interpolate',
        ['exponential', 2],
        ['zoom'],
        16,
        ['*', ['get', 'radius'], 0.95],
        21,
        ['*', ['get', 'radius'], 30],
      ],
      'circle-color': '#82976b',
      'circle-opacity': 0.18,
      'circle-translate': [2, 3],
      'circle-pitch-alignment': 'map',
    },
  },

  {
    id: 'wall-shadows',
    type: 'fill',
    source: 'survey',
    filter: kind('building'),
    paint: { 'fill-color': '#777e67', 'fill-opacity': 0.15, 'fill-translate': [4, 6] },
  },

  {
    id: 'volumes',
    type: 'fill-extrusion',
    source: 'survey',
    filter: ['all', kind('building', 'structure'), ['!=', ['get', 'planOnly'], true]],
    paint: {
      'fill-extrusion-height': ['get', 'height'],
      'fill-extrusion-base': ['get', 'base'],
      'fill-extrusion-color': [
        'case',
        ['boolean', ['feature-state', 'selected'], false],
        '#dab890',
        ['boolean', ['feature-state', 'hover'], false],
        '#e6cfae',
        ['get', 'color'],
      ],
      'fill-extrusion-opacity': 1,
    },
  },
  {
    id: 'selected-ground',
    type: 'fill',
    source: 'selected',
    paint: { 'fill-color': '#bf8d55', 'fill-opacity': 0.18 },
  },
  {
    id: 'selected-edge',
    type: 'line',
    source: 'selected',
    paint: { 'line-color': '#b47e42', 'line-width': 2, 'line-dasharray': [2, 1] },
  },
  {
    id: 'street-labels',
    type: 'symbol',
    source: 'map-labels',
    filter: kind('road-name'),
    layout: {
      'symbol-placement': 'line',
      'icon-image': ['concat', 'street-', ['get', 'name']],
      'icon-size': 0.5,
      'icon-padding': 8,
      'icon-rotation-alignment': 'map',
    },
  },
  // MapLibre places higher layers first, so road names yield to place labels.
  {
    id: 'place-labels',
    type: 'symbol',
    source: 'map-labels',
    filter: kind('place'),
    layout: {
      'symbol-sort-key': placeLabelOrder(),
      'icon-image': ['concat', 'place-', ['get', 'place']],
      'icon-size': 0.5,
      'icon-anchor': 'center',
      'icon-padding': 6,
      'icon-allow-overlap': false,
      'icon-pitch-alignment': 'viewport',
      'icon-rotation-alignment': 'viewport',
    },
  },
];
// The experimental layers retain their original source and paint. Both overview modes
// share the same ground plan, with a separate layer for the uniform block height.
const overviewLayers: LayerSpecification[] = [
  ...layers.flatMap((layer): LayerSpecification[] => {
    if (
      !('source' in layer) ||
      ![
        'context-blocks',
        'campus-ground',
        'planting',
        'water-basins',
        'court-surfaces',
        'running-surface',
        'stadium-grass',
        'turf-stripes',
        'sport-markings',
      ].includes(layer.id)
    )
      return [];
    const copy = {
      ...layer,
      id: 'overview-' + layer.id,
      source: 'overview',
    } as LayerSpecification;
    if (copy.type !== 'fill') return [copy];
    if (layer.id === 'planting') copy.paint = { 'fill-color': '#c1d7ac', 'fill-opacity': 0.9 };
    if (layer.id === 'court-surfaces')
      copy.paint = { 'fill-color': '#d8a185', 'fill-outline-color': '#ffffff' };
    if (layer.id === 'running-surface') copy.paint = { 'fill-color': '#bb675b' };
    if (layer.id === 'stadium-grass') copy.paint = { 'fill-color': '#84b078' };
    if (layer.id === 'turf-stripes') copy.paint = { 'fill-color': '#91b980' };
    return [copy];
  }),
  {
    id: 'overview-streets',
    type: 'fill',
    source: 'overview-roads',
    filter: kind('street'),
    paint: { 'fill-color': '#d5d6c7' },
  },
  {
    id: 'overview-paths',
    type: 'fill',
    source: 'overview-roads',
    filter: kind('path'),
    paint: { 'fill-color': '#fffdf4', 'fill-outline-color': '#d5d6c7' },
  },
  {
    id: 'overview-shadows',
    type: 'fill',
    source: 'overview',
    filter: kind('building'),
    paint: { 'fill-color': '#707b60', 'fill-opacity': 0.13, 'fill-translate': [3, 5] },
  },
  {
    id: 'overview-roofs',
    type: 'fill',
    source: 'overview',
    filter: kind('building'),
    paint: { 'fill-color': ['get', 'color'], 'fill-outline-color': '#bfb69f' },
  },
  {
    id: 'overview-blocks',
    type: 'fill-extrusion',
    source: 'overview',
    filter: kind('building'),
    paint: { 'fill-extrusion-height': overviewHeight, 'fill-extrusion-color': ['get', 'color'] },
  },
];
const shared = new Set([
  'paper',
  'place-labels',
  'street-labels',
  'selected-ground',
  'selected-edge',
]);
export const experimentalLayers = layers.filter(({ id }) => !shared.has(id)).map(({ id }) => id);
export const overviewLayerIds = overviewLayers.map(({ id }) => id);

const indoor2dLayers: LayerSpecification[] = [
  { id: 'indoor-2d-footprint', type: 'fill', source: 'indoor', filter: kind('footprint') },
  { id: 'indoor-2d-corridors', type: 'fill', source: 'indoor', filter: kind('corridor') },
  { id: 'indoor-2d-rooms', type: 'fill', source: 'indoor', filter: kind('room') },
  {
    id: 'indoor-2d-walls',
    type: 'line',
    source: 'indoor',
    filter: kind('room'),
    layout: { 'line-join': 'round' },
  },
  {
    id: 'indoor-2d-outline',
    type: 'line',
    source: 'indoor',
    filter: kind('footprint'),
    layout: { 'line-join': 'round' },
  },
];

export const indoor2dLayerIds = indoor2dLayers.map(({ id }) => id);

function indoorPaint(theme: CampusTheme): Record<string, Record<string, PaintValue>> {
  const { deck, corridor, rooms, wall, frame, highlight } = indoorPalette[theme];
  const { classroom, ...otherRooms } = rooms;
  const roomColor: ExpressionSpecification = [
    'match',
    ['get', 'category'],
    'classroom',
    classroom,
    ...Object.entries(otherRooms).flat(),
    deck,
  ];
  return {
    'indoor-2d-footprint': { 'fill-color': deck },
    'indoor-2d-corridors': { 'fill-color': corridor },
    'indoor-2d-rooms': {
      'fill-color': [
        'case',
        ['boolean', ['feature-state', 'selected'], false],
        highlight,
        ['boolean', ['feature-state', 'hover'], false],
        ['interpolate', ['linear'], 0.52, 0, roomColor, 1, highlight],
        roomColor,
      ],
      'fill-antialias': false,
    },
    'indoor-2d-walls': { 'line-color': wall, 'line-width': 1.05 },
    'indoor-2d-outline': { 'line-color': frame, 'line-width': 1.6 },
  };
}

export const experimentalLabels = {
  type: 'FeatureCollection' as const,
  features: campusData.features.filter(
    (f) => f.properties.kind === 'place' || f.properties.kind === 'road-name',
  ),
};

export function makeStyle(options?: {
  experimentalData?: boolean;
  theme?: CampusTheme;
}): StyleSpecification {
  const experimentalData = options?.experimentalData ?? true;
  const theme = options?.theme ?? 'light';
  const paints = { ...paintForTheme(theme), ...indoorPaint(theme) };
  const selectionIndex = layers.findIndex(({ id }) => id === 'selected-ground');
  return {
    version: 8,
    light: lightForTheme(theme),
    sources: {
      survey: {
        type: 'geojson',
        data: experimentalData ? campusData : { type: 'FeatureCollection', features: [] },
        generateId: true,
      },
      'map-labels': {
        type: 'geojson',
        data: experimentalData ? experimentalLabels : overviewLabels,
      },
      overview: { type: 'geojson', data: overviewData },
      'overview-roads': { type: 'geojson', data: overviewRoadSurface },
      selected: { type: 'geojson', data: { type: 'FeatureCollection', features: [] } },
      indoor: { type: 'geojson', data: { type: 'FeatureCollection', features: [] } },
    },
    layers: [
      ...layers.slice(0, selectionIndex).map((layer): LayerSpecification =>
        withThemePaint(
          layer.id === 'paper'
            ? layer
            : ({
                ...layer,
                layout: { ...layer.layout, visibility: 'none' },
              } as LayerSpecification),
          paints,
        ),
      ),
      ...overviewLayers.map((layer): LayerSpecification =>
        withThemePaint(
          {
            ...layer,
            layout: {
              ...layer.layout,
              visibility: layer.id === 'overview-roofs' ? 'none' : 'visible',
            },
          } as LayerSpecification,
          paints,
        ),
      ),
      ...indoor2dLayers.map((layer) =>
        withThemePaint(
          { ...layer, layout: { ...layer.layout, visibility: 'none' } } as LayerSpecification,
          paints,
        ),
      ),
      ...layers.slice(selectionIndex).map((layer) => withThemePaint(layer, paints)),
    ],
  };
}

export const selectableLayers = [
  'overview-blocks',
  'overview-roofs',
  'overview-planting',
  'overview-water-basins',
  'overview-court-surfaces',
  'overview-running-surface',
  'overview-stadium-grass',
  'volumes',
  'place-labels',
  'paving',
  'planting',
  'water-basins',
  'court-surfaces',
  'running-surface',
  'stadium-grass',
];
