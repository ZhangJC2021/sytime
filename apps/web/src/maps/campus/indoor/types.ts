import type { PlanPoint } from '../model';

export type SpaceCategory =
  | 'classroom'
  | 'office'
  | 'meeting'
  | 'hall'
  | 'service'
  | 'stair'
  | 'elevator'
  | 'restroom'
  | 'storage'
  | 'other';

// Open polygon rings in metres [east, north] from the anchor's southwest corner.
export type IndoorRing = readonly PlanPoint[];

export type IndoorAnchor = {
  origin: PlanPoint;
  width: number;
  depth: number;
  rotationDeg: number;
};

export type IndoorCorridor = {
  id: string;
  name: string;
  ring: IndoorRing;
};

export type IndoorSpace = IndoorCorridor & {
  category: SpaceCategory;
  shortName?: string;
};

export type IndoorFloor = {
  level: number;
  name: string;
  code: string;
  outline: IndoorRing;
  corridors: readonly IndoorCorridor[];
  spaces: readonly IndoorSpace[];
};

export type BuildingIndoorPlan = {
  placeId: string;
  anchor: IndoorAnchor;
  floors: readonly IndoorFloor[];
};

export const spaceCategoryNames: Record<SpaceCategory, string> = {
  classroom: '教室',
  office: '办公室',
  meeting: '会议空间',
  hall: '门厅',
  service: '服务设施',
  stair: '楼梯',
  elevator: '电梯',
  restroom: '卫生间',
  storage: '储藏空间',
  other: '房间',
};
