export const SATELLITES = 5;

export const VERTEX = `attribute vec2 a;void main(){gl_Position=vec4(a,0.,1.);}`;

// Space: the centre of the viewport is 0,0, y points up, 1 is the shorter viewport side.
// `f` is the field: 1 inside the light, 0.5 on its rim, 0 far away. Satellites add to it, so they fuse.
export const FRAGMENT = `
precision highp float;
uniform vec2 uRes, uPos, uLean;
uniform mat2 uInv;
uniform vec3 uSat[${SATELLITES}];
uniform vec3 uCore, uMid, uEdge;
uniform vec4 uAmbient;
uniform float uTime, uWarp, uSharp, uLight, uPulse, uRipple, uRippleTime, uDark, uPresence;

float hash(vec2 p){ p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
float slope(vec2 i, vec2 f){ float t = hash(i) * 6.2832; return dot(vec2(cos(t), sin(t)), f); }
float noise(vec2 p){
  vec2 i = floor(p), f = p - i, e = vec2(1., 0.);
  vec2 u = f * f * f * (f * (f * 6. - 15.) + 10.);
  return 1.5 * mix(mix(slope(i, f), slope(i + e.xy, f - e.xy), u.x), mix(slope(i + e.yx, f - e.yx), slope(i + 1., f - 1.), u.x), u.y);
}
void main(){
  vec2 p = (gl_FragCoord.xy - .5 * uRes) / min(uRes.x, uRes.y);
  vec2 q = uInv * (p - uPos);

  // Bulge towards the cursor: the side facing it reaches further than the other.
  q -= uLean * (.25 + .75 * smoothstep(-.6, 1.6, dot(q, uLean) / (length(uLean) + .001)));

  // Two slow layers of noise, the second bent by the first. They travel in circles and never run out.
  vec2 o = 2.6 * vec2(cos(uTime * .19), sin(uTime * .23)), u = 2.1 * vec2(sin(uTime * .17), cos(uTime * .13));
  vec2 w = vec2(noise(q * .7 + o), noise(q * .7 + u + 17.3));
  vec2 z = vec2(noise(q * 1.15 + w * .9 - u + 5.7), noise(q * 1.15 + w * .9 + o + 31.1));
  vec2 bend = uWarp * (w * 1.5 + z * .5);
  vec2 s = q + bend;
  float d = length(s);

  float swell = uRipple * sin(d * 7.5 - uRippleTime) * smoothstep(.1, .8, d) * exp(-.35 * d * d);
  float f = exp(-.6931 * pow(d * (1. - swell * .07), uSharp));
  for (int i = 0; i < ${SATELLITES}; i++) {
    vec2 m = (p - uSat[i].xy) / uSat[i].z + bend * .8;
    f += (1. - f) * .72 * exp(-.6931 * dot(m, m));
  }
  float a = f * f * (3. - 2. * f);
  a = mix(a, pow(a, .8), uDark);

  // Colour turns from core to edge as the light thins, unevenly, so hues drift along the rim.
  float k = clamp(f + z.x * .17 * (1.2 - f), 0., 1.);
  vec3 c = mix(uEdge, uMid, smoothstep(.03, .5, k));
  c = mix(c, uCore, smoothstep(.36, .86, k));
  // On a dark page the last of the light keeps its strong hue; a pale one would look like smoke.
  c = mix(c, uMid, uDark * .6 * (1. - smoothstep(0., .22, f)));
  // Depth: a current of lighter colour inside, and weight at the bottom.
  float current = smoothstep(-.45, 1., noise(q * .75 + w * .5 + u * .6 + 9.1) + .35 * dot(q, vec2(-.45, .6)));
  c = mix(c, mix(mix(uMid, uEdge, .35), vec3(1.), .1), current * f * .55);
  c *= 1. - .1 * f * smoothstep(-.1, 1.1, dot(q, vec2(.35, -.75)) + w.y * .3);
  c = mix(c, mix(uEdge, vec3(1.), .25), clamp(uPulse, 0., 1.) * .3 * f * f);

  float halo = exp(-.55 * d * d) * mix(.05, .2, uDark) + max(swell, 0.) * exp(-.25 * d * d) * mix(.2, .26, uDark);
  a = (a + halo * (1. + uPulse) * (1. - a)) * uLight;

  // Barely there light far from the body, so the rest of the room is not dead.
  vec2 g = p - uAmbient.xy, h = p - uAmbient.zw;
  float e1 = exp(-3.2 * dot(g, g)), e2 = exp(-4.5 * dot(h, h));
  float e = (e1 + e2 * .8) * uPresence * mix(.055, .1, uDark);
  vec3 rgb = c * a + (uMid * e1 + uEdge * e2 * .8) / (e1 + e2 * .8 + 1e-5) * e * (1. - a);
  a += e * (1. - a);

  // Rounds up or down at random, which hides banding and leaves empty pixels empty.
  float n = hash(gl_FragCoord.xy + fract(uTime) * 61.) - .5;
  gl_FragColor = vec4(rgb, a) + n / 255.;
}`;
