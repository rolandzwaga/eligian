// globe.frag: shades a sphere by its distance from the centre
precision mediump float;
uniform vec2 resolution;
void main() {
  vec2 p = (gl_FragCoord.xy * 2.0 - resolution) / min(resolution.x, resolution.y);
  float d = length(p);
  gl_FragColor = d < 0.8 ? vec4(0.2, 0.4, 0.9 - d * 0.5, 1.0) : vec4(0.0);
}
