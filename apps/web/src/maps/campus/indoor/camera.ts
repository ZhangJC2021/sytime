import { MercatorCoordinate, type Map as MapLibreMap, type PaddingOptions } from 'maplibre-gl';
import { floorHeight } from './cutaway-layer';
import { indoorCoordinate } from './registry';
import type { BuildingIndoorPlan } from './types';

export const cutawayPitch = 47;
export const noPadding = { top: 0, right: 0, bottom: 0, left: 0 };

export function indoorCamera(
  map: MapLibreMap,
  plan: BuildingIndoorPlan,
  pitch: number,
  padding: Required<PaddingOptions>,
  maxZoom: number,
) {
  const canvas = map.getCanvas();
  const w = Math.max(1, (canvas.clientWidth - padding.left - padding.right) / 2);
  const h = Math.max(1, (canvas.clientHeight - padding.top - padding.bottom) / 2);
  const distance =
    canvas.clientHeight / (2 * Math.tan((map.getVerticalFieldOfView() * Math.PI) / 360));
  const bearing = map.getBearing();
  const a = (-bearing * Math.PI) / 180;
  const c = Math.cos(a),
    s = Math.sin(a);
  const p = (pitch * Math.PI) / 180;
  const cp = Math.cos(p),
    sp = Math.sin(p);
  const origin = MercatorCoordinate.fromLngLat(
    indoorCoordinate(plan.anchor, [plan.anchor.width / 2, plan.anchor.depth / 2]),
  );
  const metres = origin.meterInMercatorCoordinateUnits();
  const points = plan.floors.flatMap((floor) =>
    floor.outline.flatMap((point) => {
      const lngLat = indoorCoordinate(plan.anchor, point);
      return (pitch ? [0, (floor.level - 1) * floorHeight + 2.7] : [0]).map((elevation) => {
        const mc = MercatorCoordinate.fromLngLat(lngLat);
        const x = mc.x - origin.x,
          y = mc.y - origin.y;
        return [c * x - s * y, s * x + c * y, elevation * metres] as const;
      });
    }),
  );
  // Fit the perspective projection at its destination pitch. At any zoom, the
  // top/bottom screen constraints bound the ground center's Y; then the left/
  // right constraints bound X. Include all storeys so changing floors needs no fly.
  function fit(zoom: number) {
    const scale = 512 * 2 ** zoom;
    const yRatio = h / distance;
    const yLow = Math.max(
      ...points.map(([, y, z]) => y - (h / scale + (sp - yRatio * cp) * z) / (cp + yRatio * sp)),
    );
    const yHigh = Math.min(
      ...points.map(([, y, z]) => y - (-h / scale + (sp + yRatio * cp) * z) / (cp - yRatio * sp)),
    );
    if (yLow > yHigh) return;
    const cy = (yLow + yHigh) / 2;
    const xRatio = w / distance;
    const limits = points.map(([x, y, z]) => {
      const extent = w / scale - xRatio * (sp * (y - cy) + cp * z);
      return [x - extent, x + extent];
    });
    const xLow = Math.max(...limits.map(([low]) => low));
    const xHigh = Math.min(...limits.map(([, high]) => high));
    if (xLow > xHigh) return;
    const cx = (xLow + xHigh) / 2;
    return {
      center: new MercatorCoordinate(
        origin.x + c * cx + s * cy,
        origin.y - s * cx + c * cy,
      ).toLngLat(),
      zoom,
      pitch,
      bearing,
      padding,
    };
  }
  const closest = fit(maxZoom);
  if (closest) return closest;
  let low = map.getMinZoom(),
    high = maxZoom;
  for (let i = 0; i < 18; i++) {
    const middle = (low + high) / 2;
    if (fit(middle)) low = middle;
    else high = middle;
  }
  return fit(low);
}
