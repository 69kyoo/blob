import { head } from "./shaders";

// The last glass the picture goes through: colours are graded, space bends, and what moves fast leaves a streak.
// It works on the finished picture, so the numbers below are plain screen colours, not light.

/** One look: how bright, how colourful, how hard, how dark at the edges, and what tints the shadows and the lights. */
export type Grade = { exp: number; sat: number; con: number; vig: number; lo: [number, number, number]; hi: [number, number, number] };
export const PLAIN: Grade = { exp: 1, sat: 1, con: 0, vig: 0, lo: [0, 0, 0], hi: [1, 1, 1] };
const three = (a: Grade["lo"], b: Grade["lo"], k: number): Grade["lo"] => [a[0] + (b[0] - a[0]) * k, a[1] + (b[1] - a[1]) * k, a[2] + (b[2] - a[2]) * k];
export const blend = (a: Grade, b: Grade, k: number): Grade => ({ exp: a.exp + (b.exp - a.exp) * k, sat: a.sat + (b.sat - a.sat) * k, con: a.con + (b.con - a.con) * k, vig: a.vig + (b.vig - a.vig) * k, lo: three(a.lo, b.lo, k), hi: three(a.hi, b.hi, k) });
/** How far a look is from no look at all. */
export const strength = (g: Grade) => Math.max(Math.abs(g.exp - 1), Math.abs(g.sat - 1), g.con, g.vig, ...g.lo.map(Math.abs), ...g.hi.map((x) => Math.abs(x - 1)));

/** What a game asks of the lens, new every frame. Everything but the mood is left out where motion isn't wanted. */
export type Lens = {
  mood: Grade; /** How fast the mood changes, per second. */ haste: number;
  free: boolean; roll: number;
  /** The point everything bends about, in the world. */
  at: [number, number, number];
  /** Drawn in (above 0) or pushed out; turned like water; streaks running outwards; colours apart. */
  pinch: number; swirl: number; rush: number; split: number;
  /** A small ring through the air: where, how far it has run, how hard. */
  ripple: { at: [number, number, number]; r: number; power: number } | null;
  /** Somebody the camera runs along with: they stay sharp while the world streaks past. */
  keep?: { at: [number, number, number]; r: number } | null;
};

export const LENS_VERT = head + `
const vec2 P[3] = vec2[3](vec2(-1.), vec2(3., -1.), vec2(-1., 3.));
void main(){ gl_Position = vec4(P[gl_VertexID], 0., 1.); }`;
// Points are measured in half screen heights from the middle.
export const LENS_FRAG = head + `
out vec4 o; uniform sampler2D uPic; uniform vec2 uSize; uniform float uTan;
uniform mat3 uTurn; uniform vec3 uMove; uniform float uBlur;
uniform vec2 uMid; uniform float uRoll, uPinch, uSwirl, uRush, uSplit; uniform vec4 uWave[2];
uniform vec3 uKeep; uniform vec4 uLook; uniform vec3 uLow, uHigh;
vec2 wide;
// past the edge the picture is mirrored, so a warp never shows a border
vec3 pic(vec2 p){ vec2 u = abs(p / wide * .5 + .5); return texture(uPic, 1. - abs(1. - u)).rgb; }
void main(){
  wide = vec2(uSize.x / uSize.y, 1.);
  vec2 p = (gl_FragCoord.xy / uSize * 2. - 1.) * wide;
  float c = cos(uRoll), s = sin(uRoll); p = mat2(c, s, -s, c) * p * (1. - abs(s) * wide.x * .8);
  vec2 d = p - uMid; float r = length(d), near = exp(-r * r * 1.6);
  float a = uSwirl * near; d = mat2(cos(a), sin(a), -sin(a), cos(a)) * d * (1. + uPinch * near);
  vec2 q = uMid + d; float torn = 0.;
  for (int i = 0; i < 2; i++) {
    vec4 w = uWave[i]; if (w.w <= 0.) continue;
    vec2 e = p - w.xy; float l = length(e), k = (l - w.z) / (.07 + w.z * .13), f = exp(-k * k) * w.w;
    q -= e / max(l, .001) * f * k; torn += f;
  }
  // where this point stood a moment ago, had it been as far away as what the camera looks at
  vec3 v = uTurn * vec3(q * uTan, -1.) + uMove; vec2 was = v.z < -.05 ? v.xy / -v.z / uTan : q;
  vec2 run = (q - was) * uBlur; run *= min(1., .11 / max(length(run), 1e-5));
  if (uKeep.z > 0.) run *= smoothstep(.75, 1.7, length((q - uKeep.xy) * vec2(1.25, 1.)) / uKeep.z);
  run += (q - uMid) * uRush * smoothstep(.12, 1.5, r) * .22;
  float apart = (uSplit * .011 * smoothstep(.1, 1.6, r) + torn * .10); vec2 out1 = normalize(q - uMid + 1e-5) * apart;
  vec3 t = vec3(0.);
  if (dot(run, run) + apart * apart < 2e-6) t = pic(q);
  else {
    float shift = fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(.06711056, .00583715)))) - .5; vec3 sum = vec3(0.);
    for (int i = 0; i < 9; i++) {
      float k = (float(i) + shift) / 8. - .5; // red runs ahead, blue stays behind
      vec3 w = vec3(1.) + vec3(k, 0., -k) * 1.7 * step(1e-5, apart); w.g += step(1e-5, apart) * (.5 - abs(k)) * 1.2;
      t += pic(q + run * k + out1 * k * 2.) * w; sum += w;
    }
    t /= sum;
  }
  t *= uLook.x; float l = dot(t, vec3(.3, .59, .11));
  t = max(mix(vec3(l), t, uLook.y), 0.); vec3 m = min(t, 1.); t = mix(t, m * m * (3. - 2. * m), uLook.z);
  float dim = 1. - clamp(l, 0., 1.); t = (t + uLow * dim * dim) * mix(vec3(1.), uHigh, smoothstep(.12, .8, l));
  vec2 e = gl_FragCoord.xy / uSize * 2. - 1.; t *= 1. - uLook.w * smoothstep(.35, 1.9, dot(e, e));
  o = vec4(t + (fract(sin(dot(gl_FragCoord.xy, vec2(12.9898, 78.233))) * 43758.5453) - .5) / 255., 1.);
}`;
