import type { CampusTheme } from '../style';
import type { SpaceCategory } from './types';

export const indoorPalette = {
  light: {
    deck: '#ebe3d5',
    corridor: '#f8f1e5',
    rooms: {
      classroom: '#c9dfba',
      office: '#cbdadf',
      meeting: '#e2d3e7',
      hall: '#e9dbc4',
      service: '#efdcad',
      elevator: '#c8d3d3',
      stair: '#e5cea9',
      restroom: '#bededa',
      storage: '#dcd4c8',
      other: '#dcdad0',
    },
    wall: '#c9bca7',
    wallCap: '#fbf2de',
    shell: '#ded0b4',
    shellCap: '#f2e6cc',
    section: '#b8844c',
    frame: '#9b896f',
    highlight: '#78ac85',
    ink: '#29362e',
    halo: '#fffdf4',
  },
  dark: {
    deck: '#353b32',
    corridor: '#4e4e40',
    rooms: {
      classroom: '#385744',
      office: '#354d55',
      meeting: '#51455b',
      hall: '#55503d',
      service: '#5c4d35',
      elevator: '#3e5052',
      stair: '#544632',
      restroom: '#34534f',
      storage: '#45463d',
      other: '#414742',
    },
    wall: '#605c4b',
    wallCap: '#8e8771',
    shell: '#615b4c',
    shellCap: '#8c8067',
    section: '#d4a263',
    frame: '#aaa084',
    highlight: '#609a72',
    ink: '#f1f2e6',
    halo: '#202b24',
  },
} satisfies Record<
  CampusTheme,
  Record<
    | 'deck'
    | 'corridor'
    | 'wall'
    | 'wallCap'
    | 'shell'
    | 'shellCap'
    | 'section'
    | 'frame'
    | 'highlight'
    | 'ink'
    | 'halo',
    string
  > & { rooms: Record<SpaceCategory, string> }
>;
