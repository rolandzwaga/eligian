/** How everything in the machine looks: flat colours, ink lines and paper. */
import { CanvasTexture, SRGBColorSpace } from 'three';

export const INK = '#1e1b4b';
export const NIGHT = '#3730a3';
export const PAPER = '#a5b4fc';
export const PALE = '#e0e7ff';
export const START = '#fbbf24';
export const END = '#f472b6';
export const CYAN = '#67e8f9';
/** What lies in a cart; the panel (styles.css) has the same colours */
export const GOODS: Record<string, string> = {
  selector: '#fde68a',
  selectedElement: CYAN,
  className: '#fb923c',
};

export const clamp = (x: number, low = 0, high = 1) => Math.min(high, Math.max(low, x));
export const smooth = (x: number) => {
  const t = clamp(x);
  return t * t * (3 - 2 * t);
};
export const mix = (a: number, b: number, t: number) => a + (b - a) * t;
/** Up a little too far, and back */
export const spring = (x: number) => {
  const t = clamp(x);
  return t === 1 ? 1 : 1 - Math.exp(-6 * t) * Math.cos(t * 9);
};
/** How far `x` is from `from` to `to`, evenly eased */
export const ramp = (x: number, from: number, to: number) => smooth((x - from) / (to - from));

/** Normals and distances of everything, for the ink lines */
export const LINES_VERTEX = `
  #include <common>
  varying vec3 vN;
  varying float vZ;
  varying vec2 vAt;
  void main() {
    #include <beginnormal_vertex>
    #include <defaultnormal_vertex>
    #include <begin_vertex>
    #include <project_vertex>
    vN = normalize(transformedNormal);
    vZ = -mvPosition.z;
    vAt = uv;
  }`;
export const LINES_FRAGMENT = `
  varying vec3 vN;
  varying float vZ;
  varying vec2 vAt;
  uniform sampler2D map;
  uniform float cut;
  void main() {
    if (cut > 0.5 && texture2D(map, vAt).a < 0.5) discard;
    gl_FragColor = vec4(normalize(vN), vZ);
  }`;
/** The picture, with a line where the direction or the distance of the surface jumps */
export const INK_FRAGMENT = `
  varying vec2 vAt;
  uniform sampler2D picture;
  uniform sampler2D lines;
  uniform vec2 pixel;
  uniform vec2 part;
  uniform vec3 ink;
  float lineAt(vec2 at) {
    vec4 a = texture2D(lines, at + pixel * vec2(-1.0, -1.0));
    vec4 b = texture2D(lines, at + pixel * vec2(1.0, 1.0));
    vec4 c = texture2D(lines, at + pixel * vec2(-1.0, 1.0));
    vec4 d = texture2D(lines, at + pixel * vec2(1.0, -1.0));
    float bend = length(a.xyz - b.xyz) + length(c.xyz - d.xyz);
    float near = min(min(a.w, b.w), min(c.w, d.w));
    // A surface that is seen from the side runs away fast without being an edge
    float facing = max(0.12, min(min(a.z, b.z), min(c.z, d.z)));
    float leap = (abs(a.w - b.w) + abs(c.w - d.w)) / near * facing;
    return max(smoothstep(0.35, 0.8, bend), smoothstep(0.012, 0.03, leap));
  }
  void main() {
    // Four looks in every pixel, so that the lines are smooth on any screen
    float line = 0.25 * (lineAt(vAt + part * vec2(-0.125, -0.375)) + lineAt(vAt + part * vec2(0.375, -0.125))
      + lineAt(vAt + part * vec2(0.125, 0.375)) + lineAt(vAt + part * vec2(-0.375, 0.125)));
    vec3 color = texture2D(picture, vAt).rgb;
    gl_FragColor = vec4(mix(color, ink, line), 1.0);
    #include <colorspace_fragment>
  }`;

export function draw(width: number, height: number, paint: (pen: CanvasRenderingContext2D) => void) {
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const pen = canvas.getContext('2d') as CanvasRenderingContext2D;
  paint(pen);
  return canvas;
}

export function textureOf(canvas: HTMLCanvasElement): CanvasTexture {
  const texture = new CanvasTexture(canvas);
  texture.colorSpace = SRGBColorSpace;
  texture.anisotropy = 8;
  return texture;
}

/** A picture as a paper cut-out: with a white border around it */
export function cutOut(width: number, height: number, paint: (pen: CanvasRenderingContext2D) => void) {
  const border = 10;
  const picture = draw(width, height, pen => {
    pen.translate(border + 2, border + 2);
    pen.scale((width - 2 * border - 4) / width, (height - 2 * border - 4) / height);
    paint(pen);
  });
  return draw(width, height, pen => {
    for (let i = 0; i < 32; i++) {
      const angle = (i / 32) * Math.PI * 2;
      pen.drawImage(picture, Math.cos(angle) * border, Math.sin(angle) * border);
    }
    pen.globalCompositeOperation = 'source-in';
    pen.fillStyle = '#fff';
    pen.fillRect(0, 0, width, height);
    pen.globalCompositeOperation = 'source-over';
    pen.drawImage(picture, 0, 0);
  });
}

/** A sign on a post */
export const sign = (text: string, color: string, size = text.length > 4 ? 138 : 190) =>
  cutOut(512, 512, pen => {
    pen.fillStyle = INK;
    pen.fillRect(236, 250, 40, 262);
    pen.fillStyle = color;
    pen.beginPath();
    pen.roundRect(8, 40, 496, 240, 36);
    pen.fill();
    pen.lineWidth = 14;
    pen.strokeStyle = INK;
    pen.stroke();
    pen.fillStyle = INK;
    pen.font = `800 ${size}px Sansita, sans-serif`;
    pen.textAlign = 'center';
    pen.textBaseline = 'middle';
    pen.fillText(text, 256, 168);
  });

export const sun = () =>
  cutOut(512, 512, pen => {
    pen.translate(256, 256);
    pen.fillStyle = START;
    pen.strokeStyle = INK;
    pen.lineWidth = 12;
    pen.lineJoin = 'round';
    pen.beginPath();
    for (let i = 0; i < 28; i++) {
      const angle = (i / 28) * Math.PI * 2;
      const far = i % 2 ? 180 : 244;
      pen.lineTo(Math.cos(angle) * far, Math.sin(angle) * far);
    }
    pen.closePath();
    pen.fill();
    pen.stroke();
    pen.beginPath();
    pen.fillStyle = '#fde68a';
    pen.arc(0, 0, 130, 0, Math.PI * 2);
    pen.fill();
    pen.stroke();
  });

