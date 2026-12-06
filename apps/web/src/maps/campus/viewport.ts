import {
  Map,
  Popup,
  setWorkerUrl,
  type MapMouseEvent,
  type GeoJSONSource,
  type ExpressionSpecification,
} from 'maplibre-gl';
import workerUrl from 'maplibre-gl/dist/maplibre-gl-worker.mjs?worker&url';
import 'maplibre-gl/dist/maplibre-gl.css';
import { campusPlaces, type Place } from './catalog';
import { campusData, campusBounds, centers, boundaryFor } from './survey';
import {
  applyStyleTheme,
  experimentalLabels,
  experimentalLayers,
  indoor2dLayerIds,
  makeStyle,
  overviewLayerIds,
  selectableLayers,
  type CampusTheme,
} from './style';
import { overviewBoundary, overviewCenters, overviewLabels } from './overview';
import type { PlanPoint } from './model';
import { installTrackpadGestures } from './trackpad';
import { campusSurfaces } from './surfaces';
import { detailReadings } from './detail-readings';
import { cutawayPitch, indoorCamera, noPadding } from './indoor/camera';
import { indoorCutaway } from './indoor/cutaway-layer';
import { indoorLabelOverlay } from './indoor/label-overlay';
import { floorGeoJSON, getIndoorPlan, lowestFloor } from './indoor/registry';
import type { IndoorFloor, IndoorSpace } from './indoor/types';
export type CampusMode = '2.5d' | '2d' | 'experimental';
const overviewBearing = -22;
const overviewPitch = 32;
const overviewFocusZoom = 18.8;
const streetNames = ['书院巷', '人民路', '蔚然大道'] as const;
export type CampusViewport = Awaited<ReturnType<typeof mountCampus>>;
export async function mountCampus(
  host: HTMLDivElement,
  onPick: (place: Place) => void,
  signal: AbortSignal,
  initialMode: CampusMode = '2.5d',
  initialTheme: CampusTheme = 'light',
  onRoom: (room?: IndoorSpace) => void = () => {},
) {
  setWorkerUrl(workerUrl);
  const meshes = campusSurfaces();
  let currentTheme: CampusTheme = initialTheme;
  meshes.theme(currentTheme);
  let experimentalSurveyLoaded = initialMode === 'experimental';
  const map = new Map({
    container: host,
    style: makeStyle({ experimentalData: experimentalSurveyLoaded, theme: currentTheme }),
    center: centers.get('daoshan'),
    zoom: 17,
    pitch: initialMode === '2d' ? 0 : initialMode === 'experimental' ? 42 : overviewPitch,
    bearing: initialMode === 'experimental' ? -18 : overviewBearing,
    maxPitch: initialMode === '2d' ? 0 : 55,
    bearingSnap: 0,
    touchPitch: false,
    minZoom: 15,
    maxZoom: 22,
    attributionControl: false,
    canvasContextAttributes: { antialias: true },
    renderWorldCopies: false,
  });
  map.on('styleimagemissing', (event) => {
    const p = campusPlaces.find((p) => 'place-' + p.id === event.id);
    if (p) map.addImage(event.id, labelImage(p.name));
    else if (event.id.startsWith('street-'))
      map.addImage(event.id, labelImage(event.id.slice(7), true));
  });
  const reduced = matchMedia('(prefers-reduced-motion: reduce)').matches;
  let currentMode = initialMode;
  let experimentalPitch = 42;
  const cutaway = indoorCutaway(fail);
  const labels = indoorLabelOverlay(map, host, cutaway, reduced);
  let floor: IndoorFloor | undefined;
  let visibleFloor: IndoorFloor | undefined;
  let hoveredRoom: IndoorSpace | undefined;
  let selectedRoom: IndoorSpace | undefined;
  let labelIds: Set<string> | undefined;
  const activeIndoorPlan = () =>
    active && currentMode !== 'experimental' ? getIndoorPlan(active) : undefined;
  let meshMounted = false;
  meshes.mode(false);
  let disposed = false,
    overview = true,
    active: string | undefined,
    hover: string | undefined;
  const hoverPopup = new Popup({
    closeButton: false,
    closeOnClick: false,
    offset: 14,
    className: 'campus-hover',
  });
  const removeTrackpad = installTrackpadGestures(map, () => {
    overview = false;
    hoverPopup.remove();
  });
  function reset(duration = 600) {
    overview = true;
    const compact = host.clientWidth < 650 || host.clientHeight < 440;
    if (currentMode !== 'experimental') {
      map.fitBounds(campusBounds, {
        bearing: overviewBearing,
        pitch: currentMode === '2d' ? 0 : overviewPitch,
        maxZoom: 18.2,
        padding: compact
          ? { top: 54, bottom: 55, left: 24, right: 24 }
          : { top: 55, bottom: 65, left: 45, right: 85 },
        duration: reduced ? 0 : duration,
      });
      return;
    }
    const camera = map.cameraForBounds(campusBounds, {
      // Replace the asymmetric padding left behind by a focused place.
      absolutePadding: true,
      padding: compact
        ? { top: 42, bottom: 52, left: 22, right: 22 }
        : { top: 65, bottom: 90, left: 58, right: 58 },
      bearing: -18,
      offset: [0, !compact ? -host.clientHeight * 0.06 : 0],
    });
    if (!camera || camera.zoom === undefined) return;
    map.easeTo({
      ...camera,
      zoom: camera.zoom + (!compact ? 0.26 : 0),
      pitch: 42,
      duration: reduced ? 0 : duration,
    });
  }
  function fail() {
    if (!disposed) host.dispatchEvent(new Event('campus-failed'));
  }
  const canvas = map.getCanvas();
  map.on('webglcontextlost', fail);
  canvas.addEventListener('webglcontextlost', fail, true);
  const abort = () => destroy();
  signal.addEventListener('abort', abort, { once: true });
  const resize = new ResizeObserver(() => {
    map.resize();
    if (overview) reset(0);
    else if (activeIndoorPlan()) focusIndoor(0);
  });
  await new Promise<void>((resolve, reject) => {
    map.once('error', (e) => {
      reject(e.error);
      destroy();
    });
    map.once('load', () => {
      if (signal.aborted) {
        destroy();
        reject(new DOMException('aborted', 'AbortError'));
        return;
      }
      resolve();
    });
  });
  // Offline rasterized text is placed by MapLibre's native collision engine, not DOM chips.
  function labelImage(text: string, road = false) {
    const dark = currentTheme === 'dark';
    const c = document.createElement('canvas'),
      ctx = c.getContext('2d')!;
    c.width = Math.ceil(text.length * (road ? 25 : 27) + 24);
    c.height = 50;
    ctx.font = `${road ? '400' : '600'} 26px system-ui, sans-serif`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.lineJoin = 'round';
    ctx.strokeStyle = dark ? '#141916' : '#fffdf4';
    ctx.lineWidth = 6;
    ctx.strokeText(text, c.width / 2, 25);
    ctx.fillStyle = dark ? (road ? '#8b998f' : '#e4ece6') : road ? '#96937e' : '#465348';
    ctx.fillText(text, c.width / 2, 25);
    return ctx.getImageData(0, 0, c.width, c.height);
  }
  function refreshLabels() {
    for (const p of campusPlaces) {
      const id = 'place-' + p.id;
      const img = labelImage(p.name);
      if (map.hasImage(id)) map.updateImage(id, img);
      else map.addImage(id, img);
    }
    for (const name of streetNames) {
      const id = 'street-' + name;
      const img = labelImage(name, true);
      if (map.hasImage(id)) map.updateImage(id, img);
      else map.addImage(id, img);
    }
  }
  refreshLabels();
  const states = (id: string | undefined, key: 'selected' | 'hover', value: boolean) => {
    if (!id || !experimentalSurveyLoaded) return;
    campusData.features.forEach((f, index) => {
      if (f.properties.place === id)
        map.setFeatureState({ source: 'survey', id: index }, { [key]: value });
    });
  };
  function pick(e: MapMouseEvent) {
    const hits = map.queryRenderedFeatures(e.point, { layers: selectableLayers });
    const label = hits.find((f) => f.layer.id === 'place-labels');
    const volume = hits.find(
      (f) =>
        ['volumes', 'overview-blocks', 'overview-roofs'].includes(f.layer.id) && f.properties.place,
    );
    const id =
      label?.properties.place ??
      volume?.properties.place ??
      (currentMode === 'experimental' ? meshes.pick(e.point) : undefined) ??
      hits.find((f) => f.properties.place)?.properties.place;
    return campusPlaces.find((p) => p.id === id);
  }
  function setHover(id?: string) {
    if (hover === id) return;
    states(hover, 'hover', false);
    hover = id;
    states(hover, 'hover', true);
    meshes.hover(id);
    map.triggerRepaint();
  }
  function clearHover() {
    if (hoveredRoom) setRoom(undefined);
    canvas.style.cursor = '';
    setHover();
    hoverPopup.remove();
  }
  map.on('click', (e) => {
    const room = labels.hitTestRoom([e.point.x, e.point.y]);
    if (room) {
      setRoom(room, true);
      return;
    }
    const place = pick(e);
    if (place && place.id !== activeIndoorPlan()?.placeId) onPick(place);
    else if (activeIndoorPlan()) setRoom(undefined, true);
  });
  map.on('mousemove', (e) => {
    const room = labels.hitTestRoom([e.point.x, e.point.y]);
    setRoom(room);
    if (room) {
      canvas.style.cursor = 'pointer';
      setHover();
      hoverPopup.remove();
      return;
    }
    const place = pick(e);
    if (!place) return clearHover();
    canvas.style.cursor = 'pointer';
    setHover(place.id);
    if (place.id === active) hoverPopup.remove();
    else {
      hoverPopup.setLngLat(e.lngLat).setText(place.name);
      if (!hoverPopup.isOpen()) hoverPopup.addTo(map);
    }
  });
  map.on('mouseout', clearHover);
  map.on('dragstart', () => {
    overview = false;
    clearHover();
  });
  for (const event of ['zoomstart', 'rotatestart'] as const) {
    map.on(event, (e) => {
      if ('originalEvent' in e) overview = false;
    });
  }
  const emitCamera = () => {
    host.dataset.zoom = map.getZoom().toFixed(3);
    host.dataset.bearing = map.getBearing().toFixed(2);
    const center = map.getCenter();
    host.dataset.center = `${center.lng.toFixed(8)},${center.lat.toFixed(8)}`;
    host.dataset.pitch = map.getPitch().toFixed(2);
  };
  map.on('move', emitCamera);
  map.on('error', fail);
  resize.observe(host);
  const updateSelection = () => {
    const dark = currentTheme === 'dark';
    map.setLayoutProperty('place-labels', 'symbol-sort-key', [
      'case',
      ['==', ['get', 'place'], active ?? ''],
      -1,
      0,
    ]);
    const features = active
      ? currentMode === 'experimental'
        ? boundaryFor(active)
        : overviewBoundary(active)
      : [];
    const base =
      currentMode === 'experimental'
        ? dark
          ? '#d9a464'
          : '#bf8d55'
        : dark
          ? '#62b879'
          : '#28654c';
    const edge =
      currentMode === 'experimental' ? (dark ? '#e3b170' : '#b47e42') : dark ? '#7ed69a' : base;
    map.setPaintProperty('selected-ground', 'fill-color', base);
    map.setPaintProperty(
      'selected-ground',
      'fill-opacity',
      activeIndoorPlan() ? 0 : dark ? 0.24 : 0.18,
    );
    map.setPaintProperty('selected-edge', 'line-width', currentMode === 'experimental' ? 2 : 2.5);
    map.setPaintProperty('selected-edge', 'line-color', edge);
    (map.getSource('selected') as GeoJSONSource).setData({
      type: 'FeatureCollection',
      features: activeIndoorPlan() ? [] : features,
    });
  };
  function roomState(key: 'hover' | 'selected', before?: IndoorSpace, after?: IndoorSpace) {
    if (before === after || !visibleFloor) return;
    if (before) map.removeFeatureState({ source: 'indoor', id: before.id }, key);
    if (after) map.setFeatureState({ source: 'indoor', id: after.id }, { [key]: true });
  }
  function setRoom(room?: IndoorSpace, select = false) {
    const previous = select ? selectedRoom : hoveredRoom;
    if (room === previous) return;
    roomState(select ? 'selected' : 'hover', previous, room);
    if (select) selectedRoom = room;
    else hoveredRoom = room;
    cutaway.highlight(hoveredRoom?.id, selectedRoom?.id);
    onRoom(hoveredRoom ?? selectedRoom);
    map.triggerRepaint();
  }
  function updateFilters() {
    const place = activeIndoorPlan()?.placeId;
    const exclude: ExpressionSpecification = ['!=', ['get', 'place'], place ?? ''];
    const includes: boolean | ExpressionSpecification = labelIds
      ? ['in', ['get', 'place'], ['literal', [...labelIds]]]
      : true;
    for (const id of ['overview-blocks', 'overview-roofs', 'overview-shadows']) {
      map.setFilter(id, ['all', ['==', ['get', 'kind'], 'building'], exclude]);
    }
    map.setFilter('place-labels', ['all', ['==', ['get', 'kind'], 'place'], exclude, includes]);
  }
  function updateIndoor() {
    const plan = activeIndoorPlan();
    const nextFloor = plan ? floor : undefined;
    const flat = Boolean(nextFloor && currentMode === '2d');
    if (nextFloor !== visibleFloor) {
      setRoom(undefined);
      setRoom(undefined, true);
      visibleFloor = nextFloor;
      (map.getSource('indoor') as GeoJSONSource).setData(
        plan && nextFloor
          ? floorGeoJSON(plan.anchor, nextFloor)
          : { type: 'FeatureCollection', features: [] },
      );
    }
    for (const id of indoor2dLayerIds) {
      map.setLayoutProperty(id, 'visibility', flat ? 'visible' : 'none');
    }
    const cutawayActive = Boolean(plan && nextFloor && currentMode === '2.5d');
    map.setLayoutProperty('street-labels', 'visibility', cutawayActive ? 'none' : 'visible');
    if (cutawayActive && plan && nextFloor) {
      if (!map.getLayer(cutaway.layer.id)) map.addLayer(cutaway.layer, 'selected-ground');
      cutaway.setFloor({ plan, floor: nextFloor, theme: currentTheme }, reduced);
    } else if (map.getLayer(cutaway.layer.id)) {
      cutaway.setFloor(undefined, reduced);
      map.removeLayer(cutaway.layer.id);
    }
    cutaway.highlight(hoveredRoom?.id, selectedRoom?.id);
    labels.setFloor(
      plan && nextFloor ? { plan, floor: nextFloor, mode: flat ? '2d' : '2.5d' } : undefined,
      currentTheme,
    );
    if (plan && nextFloor) {
      host.dataset.indoorPlace = plan.placeId;
      host.dataset.indoorFloor = nextFloor.code;
      host.dataset.indoorMode = currentMode;
    } else {
      delete host.dataset.indoorPlace;
      delete host.dataset.indoorFloor;
      delete host.dataset.indoorMode;
    }
    map.triggerRepaint();
  }
  function focusIndoor(duration: number) {
    const plan = activeIndoorPlan();
    if (!plan) return false;
    const mobile = matchMedia('(max-width: 700px)').matches;
    const landscape = matchMedia('(max-height: 520px) and (orientation: landscape)').matches;
    const height = host.clientHeight;
    const width = host.clientWidth;
    const camera = indoorCamera(
      map,
      plan,
      currentMode === '2d' ? 0 : cutawayPitch,
      mobile && !landscape
        ? { top: 62, right: 66, bottom: Math.round(height * 0.3) + 70, left: 18 }
        : {
            top: landscape ? 25 : 48,
            right: Math.min(landscape ? 404 : 403, Math.round(width * 0.76)),
            bottom: landscape ? 26 : 54,
            left: landscape ? 20 : 38,
          },
      mobile ? 20.2 : 20.6,
    );
    if (camera) {
      overview = false;
      map.flyTo({ ...camera, duration: reduced ? 0 : duration });
    }
    return true;
  }
  function select(id?: string, restoreOverview = true) {
    if (id === active) return;
    const wasIndoor = Boolean(activeIndoorPlan());
    states(active, 'selected', false);
    active = id;
    const plan = id ? getIndoorPlan(id) : undefined;
    floor = plan ? lowestFloor(plan) : undefined;
    meshes.select(id);
    states(id, 'selected', true);
    clearHover();
    updateFilters();
    updateIndoor();
    updateSelection();
    if (wasIndoor && !activeIndoorPlan() && restoreOverview) {
      map.easeTo({
        pitch: currentMode === '2.5d' ? overviewPitch : 0,
        padding: noPadding,
        duration: reduced || id ? 0 : 360,
      });
    }
  }
  function theme(next: CampusTheme) {
    if (disposed || currentTheme === next) return;
    currentTheme = next;
    applyStyleTheme(map, next);
    meshes.theme(next);
    refreshLabels();
    updateSelection();
    updateIndoor();
    host.dataset.theme = next;
    map.triggerRepaint();
  }
  function mode(next: CampusMode) {
    const wasIndoor = Boolean(activeIndoorPlan());
    map.stop();
    if (currentMode === 'experimental' && next !== currentMode)
      experimentalPitch = Math.max(15, map.getPitch());
    const wasExperimental = currentMode === 'experimental';
    currentMode = next;
    clearHover();
    const experimental = next === 'experimental';
    if (wasExperimental !== experimental) {
      (map.getSource('map-labels') as GeoJSONSource).setData(
        experimental ? experimentalLabels : overviewLabels,
      );
    }
    if (experimental && !experimentalSurveyLoaded) {
      experimentalSurveyLoaded = true;
      (map.getSource('survey') as GeoJSONSource).setData(campusData);
      states(active, 'selected', true);
    }
    if (experimental && !meshMounted) {
      try {
        map.addLayer(meshes.layer, 'selected-ground');
        meshMounted = true;
      } catch {
        fail();
        return;
      }
    }
    meshes.mode(experimental);
    const show = (id: string, visible: boolean) =>
      map.setLayoutProperty(id, 'visibility', visible ? 'visible' : 'none');
    for (const id of experimentalLayers) show(id, experimental);
    // Remove the inactive building layer from placement while its replacement loads.
    for (const id of overviewLayerIds)
      show(
        id,
        !experimental &&
          (id === 'overview-roofs'
            ? next === '2d'
            : id === 'overview-blocks'
              ? next === '2.5d'
              : true),
      );
    updateFilters();
    updateIndoor();
    updateSelection();
    const maxPitch = next === '2d' ? 0 : experimental ? 60 : 55;
    if (next !== '2d') map.setMaxPitch(maxPitch);
    if (!focusIndoor(500)) {
      map.easeTo({
        pitch: experimental ? experimentalPitch : next === '2d' ? 0 : overviewPitch,
        ...(!experimental || wasIndoor ? { padding: noPadding } : {}),
        duration: reduced ? 0 : 500,
      });
    }
    if (next === '2d') {
      if (reduced) map.setMaxPitch(0);
      else
        map.once('moveend', () => {
          if (currentMode === '2d') map.setMaxPitch(0);
        });
    }
    host.dataset.mode = next;
    emitCamera();
  }
  try {
    mode(initialMode);
    reset(0);
  } catch (error) {
    destroy();
    throw error;
  }
  host.dataset.engine = 'maplibre-survey';
  host.dataset.theme = currentTheme;
  function destroy() {
    if (disposed) return;
    disposed = true;
    resize.disconnect();
    hoverPopup.remove();
    removeTrackpad();
    signal.removeEventListener('abort', abort);
    canvas.removeEventListener('webglcontextlost', fail, true);
    labels.destroy();
    map.remove();
    delete host.dataset.indoorPlace;
    delete host.dataset.indoorFloor;
    delete host.dataset.indoorMode;
    delete host.dataset.engine;
    delete host.dataset.theme;
  }
  return {
    mode,
    theme,
    reset: () => {
      const indoorPadding = Boolean(activeIndoorPlan());
      select(undefined, false);
      if (indoorPadding) map.jumpTo({ padding: noPadding });
      reset();
    },
    zoom: (delta: number) => map.zoomTo(map.getZoom() + delta, { duration: reduced ? 0 : 260 }),
    north: () => map.easeTo({ bearing: 0, duration: reduced ? 0 : 400 }),
    orbit: () =>
      map.easeTo({
        bearing: map.getBearing() + 45,
        pitch:
          currentMode === 'experimental'
            ? 48
            : currentMode === '2d'
              ? 0
              : activeIndoorPlan()
                ? cutawayPitch
                : overviewPitch,
        duration: reduced ? 0 : 500,
      }),
    focus: (id: string) => {
      const center = (currentMode === 'experimental' ? centers : overviewCenters).get(id);
      if (!center) return;
      select(id);
      if (focusIndoor(650)) return;
      overview = false;
      const compact = host.clientWidth <= 700;
      const short = host.clientHeight < 440;
      if (currentMode !== 'experimental') {
        const shapes = overviewBoundary(id);
        const positions = shapes.flatMap(({ geometry }) =>
          geometry.type === 'Polygon' ? geometry.coordinates[0] : [],
        );
        const xs = positions.map(([x]) => x);
        const ys = positions.map(([, y]) => y);
        const bounds: [PlanPoint, PlanPoint] = positions.length
          ? [
              [Math.min(...xs), Math.min(...ys)],
              [Math.max(...xs), Math.max(...ys)],
            ]
          : [
              [center[0] - 0.00003, center[1] - 0.00003],
              [center[0] + 0.00003, center[1] + 0.00003],
            ];
        map.fitBounds(bounds, {
          bearing: map.getBearing(),
          maxZoom: overviewFocusZoom,
          padding:
            !compact || short
              ? {
                  top: short ? 35 : 90,
                  right: Math.min(350, host.clientWidth * 0.52),
                  bottom: short ? 30 : 70,
                  left: 45,
                }
              : { top: 64, right: 30, bottom: Math.min(host.clientHeight * 0.5, 290), left: 30 },
          duration: reduced ? 0 : 650,
        });
        return;
      }
      map.flyTo({
        center,
        zoom: detailReadings[id] ? 19.1 : 18.5,
        bearing: map.getBearing(),
        pitch: 48,
        padding: !compact
          ? { top: 80, right: 350, bottom: 80, left: 45 }
          : { top: 55, right: 30, bottom: Math.min(host.clientHeight * 0.5, 260), left: 30 },
        duration: reduced ? 0 : 700,
      });
    },
    select,
    floor: (level: number) => {
      const plan = activeIndoorPlan();
      const next = plan?.floors.find((f) => f.level === level);
      if (!next || next === floor) return;
      floor = next;
      updateIndoor();
    },
    filter: (ids: Set<string>) => {
      labelIds = ids;
      updateFilters();
    },
    snapshot: () => map.getCanvas(),
    destroy,
  };
}
