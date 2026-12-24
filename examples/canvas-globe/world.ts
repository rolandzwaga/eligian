/** The map on the globe: rough coastlines, in degrees east and north, painted on a canvas. */

/** Every pair is a place on the coast */
const LAND = [
  // Africa and Madagascar
  '-17 21 -13 28 -6 35 10 37 11 33 20 31 25 32 32 31 35 28 37 21 43 12 51 12 48 5 40 -4 40 -15 35 -20 35 -25 32 -29 27 -34 19 -35 15 -27 12 -17 14 -10 9 -1 9 4 4 6 -4 5 -8 4 -13 9 -17 14',
  '44 -17 49 -12 50 -16 47 -25 44 -24',
  // Europe and Asia
  '-9 37 -9 43 -2 43 -1 46 -5 48 2 51 8 54 8 57 10 58 11 55 14 54 20 54 24 58 28 60 22 60 24 66 18 62 17 57 13 55 11 59 5 59 5 62 13 66 20 70 28 71 40 67 44 66 46 68 60 69 68 69 73 72 80 73 104 78 114 74 130 71 140 73 160 70 180 69 180 65 177 62 163 60 162 56 157 51 156 57 163 62 155 59 142 59 135 55 141 52 140 48 132 43 127 39 129 36 126 34 125 38 122 40 118 39 122 37 119 35 122 31 120 26 114 22 108 21 106 19 109 13 105 9 102 13 100 13 100 8 104 1 101 3 98 8 98 16 94 16 91 22 87 21 80 15 80 10 77 8 73 17 72 21 67 25 57 26 51 28 48 30 51 25 56 26 60 22 55 17 44 13 39 21 35 28 35 32 36 37 27 37 26 40 30 41 41 41 37 45 31 46 28 42 23 40 23 36 20 40 14 45 12 44 18 40 16 38 12 42 9 44 3 43 0 39 -2 37 -6 36',
  // Great Britain, Ireland and Iceland
  '-5 50 1 51 0 53 -2 56 -3 58 -6 57 -3 54 -5 52',
  '-10 52 -6 52 -6 55 -9 54',
  '-24 65 -18 63.5 -14 65 -16 66.5 -22 66.3',
  // Japan, the Philippines and Indonesia
  '130 31 132 34 140 35 142 40 140 41 137 37 131 34',
  '140 42 145 43 142 45',
  '120 18 122 18 126 7 122 8',
  '95 5 104 -3 105 -6 101 -2',
  '109 1 115 -4 119 5 116 6',
  '131 -1 141 -3 150 -10 143 -9 138 -8 133 -4',
  // Australia and New Zealand
  '114 -22 122 -18 129 -15 136 -12 136 -16 140 -17 142 -11 146 -19 153 -26 150 -37 144 -39 138 -35 131 -31 124 -33 115 -34',
  '145 -41 148 -41 147 -43',
  '173 -35 178 -38 175 -41 173 -40',
  '173 -41 171 -46 167 -46',
  // North America and its islands
  '-168 66 -156 71 -140 70 -125 70 -115 68 -95 68 -93 72 -85 69 -82 67 -87 64 -94 61 -93 58 -82 55 -79 51 -77 56 -78 62 -70 61 -65 59 -61 55 -56 52 -65 50 -65 47 -61 46 -70 43 -74 40 -76 35 -81 31 -80 26 -82 28 -84 30 -90 29 -97 27 -97 22 -94 18 -90 21 -87 21 -88 16 -83 15 -83 10 -79 9 -82 8 -88 13 -95 16 -105 20 -106 24 -112 30 -114 31 -110 23 -115 30 -120 34 -124 40 -124 48 -131 54 -140 60 -152 60 -162 55 -158 58 -165 61',
  '-73 78 -60 82 -32 83 -20 80 -22 70 -40 65 -44 60 -52 65 -55 70 -68 76',
  '-85 73 -72 71 -62 66 -72 63 -78 65 -80 70',
  '-115 70 -105 69 -105 73 -117 73',
  '-88 77 -75 78 -63 82 -90 81',
  '-85 22 -75 20 -78 22',
  // South America
  '-79 9 -72 12 -62 11 -51 4 -50 0 -35 -6 -39 -15 -41 -22 -48 -26 -53 -33 -58 -35 -58 -38 -65 -41 -66 -46 -69 -51 -66 -55 -74 -52 -75 -46 -73 -37 -70 -20 -76 -14 -81 -5 -80 1 -77 5',
  // Antarctica
  '-180 -90 -180 -78 -120 -74 -75 -72 -60 -65 -55 -76 -20 -72 40 -68 100 -66 150 -68 180 -78 180 -90',
];

/** Paints the world, and the path of the race on it as a dotted line */
export function drawWorld(path: readonly (readonly [number, number])[]): HTMLCanvasElement {
  const canvas = document.createElement('canvas');
  [canvas.width, canvas.height] = [4096, 2048];
  const ctx = canvas.getContext('2d') as CanvasRenderingContext2D;
  const scale = canvas.width / 360;
  const at = (east: number, north: number) => [(east + 180) * scale, (90 - north) * scale] as const;

  ctx.fillStyle = '#4640b8';
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  ctx.fillStyle = ctx.strokeStyle = '#a5b4fc';
  ctx.lineJoin = 'round';
  ctx.lineWidth = 1.5 * scale;
  for (const coast of LAND) {
    const numbers = coast.split(' ').map(Number);
    ctx.beginPath();
    for (let i = 0; i < numbers.length; i += 2) ctx.lineTo(...at(numbers[i], numbers[i + 1]));
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
  }
  ctx.fillStyle = '#fbbf24';
  for (const [east, north] of path) {
    ctx.beginPath();
    // Towards the poles the map is stretched, so a dot is too
    const wide = 1 / Math.cos((north * Math.PI) / 180);
    ctx.ellipse(...at(((east + 180) % 360) - 180, north), 0.55 * scale * wide, 0.55 * scale, 0, 0, 7);
    ctx.fill();
  }
  return canvas;
}
