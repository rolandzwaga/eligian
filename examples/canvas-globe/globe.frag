// The globe: which point of the sphere is behind this pixel, and what is on the map there
precision highp float;

uniform vec2 centre;     // in pixels
uniform float radius;    // in pixels
uniform vec2 turn;       // how far it is turned east and tilted north, in radians
uniform sampler2D map;   // the world, 360 by 180 degrees

const float PI = 3.14159265;

void main() {
  vec2 p = (gl_FragCoord.xy - centre) / radius;
  float d = length(p);
  float edge = 1.5 / radius;

  // Outside: a glow that fades into the night
  float glow = 0.55 * exp(-14.0 * max(d - 1.0, 0.0));
  vec4 sky = vec4(vec3(0.647, 0.706, 0.988) * glow, glow);

  // Inside: the point on the sphere, turned back to where it is on the map
  vec3 n = vec3(p, sqrt(max(0.0, 1.0 - d * d)));
  float y = n.y * cos(turn.y) + n.z * sin(turn.y);
  float z = n.z * cos(turn.y) - n.y * sin(turn.y);
  float east = atan(n.x, z) + turn.x;
  vec3 colour = texture2D(map, vec2(fract(east / (2.0 * PI) + 0.5), 0.5 - asin(clamp(y, -1.0, 1.0)) / PI)).rgb;

  // The light comes from the upper left
  float light = dot(n, normalize(vec3(-0.5, 0.6, 0.75)));
  colour *= 0.5 + 0.6 * smoothstep(-0.3, 0.9, light);

  gl_FragColor = mix(vec4(colour, 1.0), sky, smoothstep(1.0 - edge, 1.0, d));
}
