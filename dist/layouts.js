// Reference-based planning dimensions in metres. Coordinates are relative to the room centre.
export const catalogue = {
  sofa: { name: 'Upholstered sofa', size: [2.72, 1.05] },
  sectional: { name: 'Corner sectional', size: [3.38, 1.7] },
  bed: { name: 'Linen bed', size: [2.04, 2.23] },
  bench: { name: 'Upholstered bench', size: [1.52, 0.5] },
  slab: { name: 'Travertine coffee table', size: [1.52, 0.83] },
  chair: { name: 'Lounge chair', size: [1.0, 0.91] },
  table: { name: 'Round coffee table', size: [1.12, 0.9] },
  rug: { name: 'Woven rug', size: [3.55, 2.49] },
  lamp: { name: 'Shaded floor lamp', size: [0.64, 0.64] },
  plant: { name: 'Potted greenery', size: [0.78, 0.78] },
  cabinet: { name: 'Timber sideboard', size: [1.44, 0.58] },
  nightstand: { name: 'Bedside table', size: [0.55, 0.45] },
  ottoman: { name: 'Round ottoman', size: [0.82, 0.82] },
};

export const layouts = {
  'walnut-house': {
    name: 'Walnut House',
    image: 'rooms/signature.jpg',
    width: 5.8,
    depth: 4.8,
    window: 'right',
    wall: 'walnut',
    angle: -0.33,
    palette: {
      wall: '#795335',
      floor: '#bc9c76',
      fabric: '#d0b494',
      rug: '#705340',
      accent: '#b5926f',
    },
    surfaces: { sofa: 'fabric', wall: 'wall', table: 'accent' },
    pieces: [
      ['rug', -0.05, 0.04, 0],
      ['sofa', -0.4, -1.48, 0],
      ['slab', -0.25, 0.08, 0],
      ['plant', -2.25, -1.72, 0],
    ],
  },
  'sunlit-gallery': {
    name: 'Sunlit Gallery',
    image: 'rooms/sunlit-gallery.jpg',
    width: 5.8,
    depth: 5.5,
    window: 'right',
    wall: 'gallery',
    angle: -0.12,
    palette: {
      wall: '#b9ae9e',
      floor: '#bcaa90',
      fabric: '#a47657',
      rug: '#c7bbaa',
      accent: '#b5946f',
    },
    surfaces: { wall: 'wall', upholstery: 'fabric', rug: 'rug' },
    pieces: [
      ['rug', 0, 0.1, 0],
      ['sofa', 2.14, 0.2, -90],
      ['table', 0.18, 0.15, 0],
      ['chair', -1.43, -0.58, 75],
      ['chair', -1.58, 1.12, 112],
      ['cabinet', -0.1, -2.34, 0],
      ['plant', 1.7, -1.92, 0],
      ['plant', -2.11, -1.81, 0],
    ],
  },
  'courtyard-house': {
    name: 'Courtyard House',
    image: 'rooms/courtyard-house.jpg',
    width: 5.6,
    depth: 7.2,
    window: 'left',
    wall: 'courtyard',
    angle: 0.1,
    palette: {
      wall: '#a98361',
      floor: '#c39767',
      fabric: '#d4d1c9',
      rug: '#908c84',
      accent: '#d9d1c2',
    },
    surfaces: { upholstery: 'fabric', panel: 'wall', rug: 'rug' },
    pieces: [
      ['rug', -0.05, 0.05, 90],
      ['sectional', -1.42, 0.03, 90],
      ['table', 0.14, 0.28, -13],
      ['cabinet', 2.45, 0.02, -90],
      ['plant', -1.97, -2.8, 0],
    ],
  },
  'linen-suite': {
    name: 'Linen Suite',
    image: 'rooms/linen-suite.jpg',
    width: 5.6,
    depth: 4.9,
    window: 'left',
    wall: 'bedroom',
    angle: -0.33,
    palette: {
      wall: '#b9b2a9',
      floor: '#b0805d',
      fabric: '#e2ddd0',
      rug: '#cbbfaf',
      accent: '#ac7f53',
    },
    surfaces: { wall: 'wall', duvet: 'fabric', bench: 'accent' },
    pieces: [
      ['rug', 0.36, 0.0, 0],
      ['bed', 0.45, -1.05, 0],
      ['bench', 0.45, 0.7, 0],
      ['nightstand', -1.01, -1.83, 0],
      ['nightstand', 1.91, -1.83, 0],
      ['chair', -1.92, 0.65, 53],
      ['plant', -2.04, -0.74, 0],
    ],
  },
  'olive-salon': {
    name: 'Olive Salon',
    image: 'tours/olive-salon.jpg',
    width: 5.4,
    depth: 5.8,
    window: 'left',
    wall: 'salon',
    angle: -0.22,
    palette: {
      wall: '#9d9c82',
      floor: '#c4b394',
      fabric: '#a98b55',
      rug: '#c6bda8',
      accent: '#c8be9d',
    },
    surfaces: { sofa: 'fabric', wall: 'wall', chair: 'accent' },
    pieces: [
      ['sofa', 0.12, -2.02, 0],
      ['chair', 1.77, -0.15, -35],
      ['ottoman', -0.44, 0.13, 0],
      ['lamp', 1.89, -1.84, 0],
      ['plant', -2.17, -2.14, 0],
    ],
  },
};
export function freshLayout(id) {
  const room = layouts[id];
  return {
    roomId: id,
    title: room.name,
    width: room.width,
    depth: room.depth,
    palette: { ...room.palette },
    items: room.pieces.map(([kind, x, z, rotation], i) => ({
      id: String(i),
      kind,
      x,
      z,
      rotation,
    })),
    exposure: 0,
    warmth: 0,
  };
}
export function applyPhoto(state, photo) {
  const def = layouts[state.roomId];
  if (!def || !photo) return;
  for (const [id, key] of Object.entries(def.surfaces))
    state.palette[key] = photo.colors?.[id] || def.palette[key];
  state.exposure = photo.exposure || 0;
  state.warmth = photo.warmth || 0;
}
export function photoState(state) {
  const def = layouts[state.roomId],
    colors = {};
  for (const [id, key] of Object.entries(def.surfaces))
    if (state.palette[key] !== def.palette[key]) colors[id] = state.palette[key];
  return { colors, exposure: state.exposure || 0, warmth: state.warmth || 0 };
}
