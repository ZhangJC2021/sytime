import { scanOrigin, type PlanPoint } from './model';

// Plan axes follow the main lawn walks and the north–south campus spine.
const angle = (4 * Math.PI) / 180;
const cos = Math.cos(angle);
const sin = Math.sin(angle);
const longitudeMetre = 0.00001049872108;
const latitudeMetre = 0.00000901499102;

export function toOverviewPlan([lng, lat]: number[]): PlanPoint {
  const east = (lng - scanOrigin[0]) / longitudeMetre;
  const north = (lat - scanOrigin[1]) / latitudeMetre;
  return [east * cos + north * sin, north * cos - east * sin];
}

export function fromOverviewPlan([x, y]: PlanPoint): PlanPoint {
  return [
    scanOrigin[0] + (x * cos - y * sin) * longitudeMetre,
    scanOrigin[1] + (x * sin + y * cos) * latitudeMetre,
  ];
}

const west = -147.75;
const spine = -82.25;
const east = -21.5;
const gateWalk = 30.75;
const westSouth = -155.75;
const crossing = -104.5;
const southGateX = -29.25;

export const overviewGates: ReadonlyMap<string, PlanPoint> = new Map([
  ['weichang-gate', [west, 102.75]],
  ['north-gate', [spine, 101.5]],
  ['zhide', [spine, gateWalk]],
  ['east-gate', [14, gateWalk]],
  ['south-gate', [southGateX, -318.5]],
]);

type Route = {
  points: PlanPoint[];
  width: number;
  rounding?: number;
  street?: boolean;
  name?: string;
};

// Endpoints at crossings land on the same centreline. The city streets retain
// their own bearings; the school paths use the axes above.
const routes: Route[] = [
  {
    points: [
      [36, 138],
      [47, -365],
    ],
    width: 24,
    street: true,
    name: '人民路',
  },
  {
    points: [
      [-242, 120],
      [36, 133.25],
    ],
    width: 15,
    street: true,
    name: '书院巷',
  },
  {
    points: [
      [-264, -331.5],
      [47, -340],
    ],
    width: 8,
    street: true,
  },
  {
    points: [
      [west, 124.5],
      [west, 22],
      [-152.5, 3],
      [-152.5, -73],
      [westSouth, -91],
      [westSouth, crossing],
    ],
    width: 5,
    rounding: 8,
  },
  {
    points: [
      [spine, 127.5],
      [spine, crossing],
    ],
    width: 5,
  },
  {
    points: [
      [spine, crossing],
      [spine, -328],
    ],
    width: 5,
    name: '蔚然大道',
  },
  {
    points: [
      [east, 94],
      [east, crossing],
    ],
    width: 4.8,
  },
  {
    points: [
      [west, 94],
      [east, 94],
    ],
    width: 5,
  },
  {
    points: [
      [west, 68.25],
      [east, 68.25],
    ],
    width: 4.1,
  },
  {
    points: [
      [west, gateWalk],
      [39, gateWalk],
    ],
    width: 4.6,
  },
  {
    points: [
      [-152.5, -25.5],
      [east, -25.5],
    ],
    width: 3.6,
  },
  {
    points: [
      [-152.5, -69],
      [east, -69],
    ],
    width: 3.5,
  },
  {
    points: [
      [westSouth, crossing],
      [east, crossing],
    ],
    width: 4,
  },
  {
    points: [
      [spine, -47.5],
      [east, -47.5],
    ],
    width: 2.1,
  },
  {
    points: [
      [-47.5, -25.5],
      [-47.5, -69],
    ],
    width: 2.3,
  },
  {
    points: [
      [westSouth, crossing],
      [-164, -110],
      [-164, -131.75],
      [-168, -136.75],
      [-178, -142],
      [-178, -232],
      [-163, -247],
      [-163, -326],
    ],
    width: 2.4,
    rounding: 9,
  },
  {
    points: [
      [-178, -202.5],
      [spine, -202.5],
    ],
    width: 3.5,
  },
  {
    points: [
      [-163, -246.5],
      [spine, -246.5],
    ],
    width: 3.4,
  },
  {
    points: [
      [spine, -256.5],
      [southGateX, -256.5],
    ],
    width: 3.4,
  },
  {
    points: [
      [-163, -326],
      [-92, -326],
      [spine, -328],
      [southGateX, -328],
    ],
    width: 4.2,
    rounding: 4,
  },
  {
    points: [
      [southGateX, -256.5],
      [southGateX, -338],
    ],
    width: 2.4,
  },
  {
    points: [
      [-130, -272],
      [-124, -283],
      [-124, -292],
      [-118, -298],
    ],
    width: 1.35,
    rounding: 3,
  },
  {
    points: [
      [2, -119.5],
      [2, -196],
    ],
    width: 3.8,
  },
];

// Replace each bend with a tangent circular arc, keeping the long sections straight.
function rounded(points: PlanPoint[], radius: number): PlanPoint[] {
  const result = [points[0]];
  for (let i = 1; i < points.length - 1; i++) {
    const [x, y] = points[i];
    const a = points[i - 1],
      b = points[i + 1];
    const before = Math.hypot(x - a[0], y - a[1]);
    const after = Math.hypot(b[0] - x, b[1] - y);
    const u = [(x - a[0]) / before, (y - a[1]) / before];
    const v = [(b[0] - x) / after, (b[1] - y) / after];
    const turn = Math.atan2(u[0] * v[1] - u[1] * v[0], u[0] * v[0] + u[1] * v[1]);
    if (Math.abs(turn) < 1e-6) continue;
    const tangent = Math.tan(Math.abs(turn) / 2);
    const cut = Math.min(radius * tangent, before / 2, after / 2);
    const r = cut / tangent;
    const start: PlanPoint = [x - u[0] * cut, y - u[1] * cut];
    const normal = [-u[1] * Math.sign(turn), u[0] * Math.sign(turn)];
    const center = [start[0] + normal[0] * r, start[1] + normal[1] * r];
    const phase = Math.atan2(-normal[1], -normal[0]);
    const segments = Math.ceil(Math.abs(turn) / (Math.PI / 24));
    for (let j = 0; j <= segments; j++) {
      const t = phase + (turn * j) / segments;
      result.push([center[0] + r * Math.cos(t), center[1] + r * Math.sin(t)]);
    }
  }
  result.push(points[points.length - 1]);
  return result;
}

export const overviewRoutes = routes.map((route) => ({
  ...route,
  points: route.rounding ? rounded(route.points, route.rounding) : route.points,
}));
