// Export offline native campus resources from the shared web survey.
import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { syncAppIcon } from './sync-app-icon.mjs';
import { exportCampusScene } from './sync-campus-scene.mjs';
import { campusPlaces, campusSources } from '../../web/src/maps/campus/catalog.ts';
import { campusBounds } from '../../web/src/maps/campus/survey.ts';
import { overviewBoundary, overviewCenters } from '../../web/src/maps/campus/overview.ts';
import { overviewGates } from '../../web/src/maps/campus/overview-plan.ts';
const root = fileURLToPath(new URL('../../../', import.meta.url));
const output = path.join(root, 'apps/ios/Sytime/Resources');
const mapOnly = process.argv.includes('--map-only');
const [west, south] = campusBounds[0],
  [east, north] = campusBounds[1];
const longitudeScale = Math.cos((((north + south) / 2) * Math.PI) / 180);
const scale = Math.min(840 / ((east - west) * longitudeScale), 1460 / (north - south));
const project = ([x, y]) => [
  500 + (x - (east + west) / 2) * longitudeScale * scale,
  770 + ((north + south) / 2 - y) * scale,
];
await exportCampusScene(output, project, scale / 111000);
const nativePlaces = campusPlaces.map((p) => {
  const points = overviewBoundary(p.id)
    .flatMap((f) => (f.geometry.type === 'Polygon' ? f.geometry.coordinates.flat() : []))
    .map(project);
  const xs = points.map(([x]) => x);
  const ys = points.map(([, y]) => y);
  const size = xs.length ? Math.max(...xs) - Math.min(...xs) : 40;
  const height = ys.length ? Math.max(...ys) - Math.min(...ys) : 30;
  const [x, y] = xs.length
    ? [(Math.min(...xs) + Math.max(...xs)) / 2, (Math.min(...ys) + Math.max(...ys)) / 2]
    : project(overviewCenters.get(p.id));
  return {
    ...p,
    icon: p.category,
    x,
    y,
    size: Math.max(size, 24),
    height: Math.max(height, 20),
    ...(overviewGates.has(p.id) ? { groundLabel: true } : {}),
  };
});
await fs.writeFile(
  path.join(output, 'CampusPlaces.json'),
  JSON.stringify({ places: nativePlaces, sources: campusSources }, null, 2) + '\n',
);
if (mapOnly) process.exit(0);
await fs.copyFile(
  path.join(root, 'apps/web/public/img/fan-zhongyan-user.png'),
  path.join(output, 'FanZhongyan.png'),
);
await syncAppIcon();
