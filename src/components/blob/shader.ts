export const CELLS = 6, DROPS = 7;

export const VERTEX = `attribute vec2 a;void main(){gl_Position=vec4(a,0.,1.);}`;

// Everything is measured in CSS pixels from the top left, like the page it holds.
// `body` is the distance to the skin: below 0 is inside. Chambers, the necks between them and the drops around them melt into one.
export const FRAGMENT = `
precision highp float;
uniform vec2 uRes, uTouch;
uniform float uPx, uTime, uWarp, uRim, uFlood, uSwell, uNear, uDark, uRipple;
uniform vec4 uCell[${CELLS}], uNeck[${CELLS}], uShape[${CELLS}]; // shape: corner radius, alive, neck radius, unused
uniform vec4 uDrop[${DROPS}];
uniform vec4 uWave; // x, y, radius, strength
uniform vec3 uCore, uMid, uEdge, uDeep;

float hash(vec2 p){ p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
float melt(float a, float b, float k){ float h = max(k - abs(a - b), 0.) / k; return min(a, b) - h * h * k * .25; }
float chamber(vec2 p, vec4 c, float r){ vec2 q = abs(p - c.xy) - c.zw + r; return length(max(q, 0.)) + min(max(q.x, q.y), 0.) - r; }
float neck(vec2 p, vec4 n, float r){
  vec2 a = p - n.xy, b = n.zw - n.xy;
  float h = clamp(dot(a, b) / max(dot(b, b), 1.), 0., 1.);
  return length(a - b * h) - r * (.82 + .18 * abs(2. * h - 1.));
}
float body(vec2 p){
  float d = 1e4;
  for (int i = 0; i < ${CELLS}; i++) if (uShape[i].y > .5) {
    d = melt(d, chamber(p, uCell[i], uShape[i].x), uRim * .7);
    if (uShape[i].z > .5) d = melt(d, neck(p, uNeck[i], uShape[i].z), uRim * 1.7);
  }
  for (int i = 0; i < ${DROPS}; i++) d = melt(d, length(p - uDrop[i].xy) - uDrop[i].z, uRim * .9);
  float t = uTime;
  float w = sin(p.x * .0105 + t * .7) * sin(p.y * .0125 - t * .55) + .55 * sin((p.x - p.y) * .017 + t * .9) + .3 * sin(p.y * .031 + p.x * .008 - t * 1.3);
  d -= uWarp * (.55 + .6 * w) + uSwell;
  d -= uRipple * 2.4 * sin((p.x + p.y) * .06 - t * 7.);
  vec2 m = p - uTouch;
  d -= uNear * uRim * .5 * exp(-dot(m, m) / (uRim * uRim * 9.));
  float ring = (length(p - uWave.xy) - uWave.z) / 70.;
  d -= uWave.w * 13. * exp(-ring * ring);
  return d - uFlood;
}

void main(){
  vec2 p = vec2(gl_FragCoord.x, uRes.y - gl_FragCoord.y) * uPx;
  float d = body(p), e = max(1.5, uPx);
  float seen = 1. - smoothstep(-.8 * uPx, .8 * uPx, d);

  // The world outside: the body lights it, and dims it a little where it stands in front.
  vec3 c = vec3(0.); float cover = 0.;
  if (seen < 1.) {
    float off = max(d, 0.), below = max(body(p - vec2(0., uRim * .6)), 0.);
    float halo = exp(-off / (uRim * .32)) * mix(.16, .3, uDark) + exp(-below / (uRim * .95)) * mix(.34, .3, uDark);
    halo = min(halo, .8);
    float shade = exp(-below / (uRim * 1.5)) * mix(.12, .3, uDark);
    cover = halo + shade * (1. - halo);
    c = mix(uMid, uCore, .4) * halo + uCore * .06 * shade;
  }
  vec3 room = c;
  if (seen > 0.) {
    vec2 g = vec2(body(p + vec2(e, 0.)) - d, body(p + vec2(0., e)) - d) / e;
    float depth = clamp(-d / uRim, 0., 1.), fall = 1. - depth;
    g *= min(1., 1.15 / (length(g) + .001));
    // The skin curves like a quarter circle, then runs flat: a lens with a level middle.
    vec2 lean = g * pow(fall, 1.35);
    vec3 n = vec3(lean, sqrt(max(1. - dot(lean, lean), .02)));
    n = normalize(n);
    vec3 lamp = normalize(vec3(-.46, -.8, .5));
    float lit = .5 + .5 * dot(n, lamp);

    // The fluid: darker where it is deep, veins of light drifting through it.
    vec2 v = p * .0052;
    for (int i = 0; i < 3; i++) v += sin(v.yx * 1.55 + uTime * vec2(.17, -.13) + float(i) * 1.7) * .62;
    float vein = pow(.5 + .5 * sin(v.x * 1.4 + v.y), 7.);
    float tall = p.y * uRes.x / (uRes.y * max(uRes.x * uPx, 1.));
    vec3 inside = uDeep * (1.1 - .26 * tall);
    inside += uCore * vein * mix(.085, .13, uDark);
    vec2 m = p - uTouch;
    inside += uMid * uNear * exp(-dot(m, m) / 26000.) * mix(.05, .13, uDark);
    float ring = (length(p - uWave.xy) - uWave.z) / 46.;
    inside += uMid * uWave.w * exp(-ring * ring) * .3;

    vec3 skin = mix(uCore * mix(.62, .42, uDark), mix(uCore, uMid, .55), smoothstep(.2, .85, lit));
    c = mix(inside, skin, smoothstep(.0, .95, fall * fall));
    // The wall is thick: it darkens where the eye runs along it, and light that entered at the top gathers again at the far side.
    float steep = length(lean);
    c = mix(c, uCore * mix(.5, .34, uDark), smoothstep(.62, 1., steep) * .72);
    float far = clamp(dot(normalize(lean + 1e-4), normalize(vec2(.42, .9))), 0., 1.);
    float band = smoothstep(.3, .62, steep) * (1. - smoothstep(.7, .93, steep));
    c = mix(c, mix(uEdge, vec3(1.), .25), band * (.16 + .62 * far * far));
    // A crease where the wall meets the fluid.
    c *= 1. - .2 * smoothstep(.0, .1, steep) * (1. - smoothstep(.1, .3, steep));
    float spot = clamp(dot(n, normalize(lamp + vec3(0., 0., 1.))), 0., 1.);
    float shine = (pow(spot, 46.) * .95 + pow(spot, 9.) * .16) * smoothstep(.12, .42, length(lean));
    c = mix(c, vec3(1.), clamp(shine, 0., .96) * mix(1., .82, uDark));
    // The middle is a little clear: what lies behind it glows through.
    float clear = 1. - mix(.05, .13, uDark) * smoothstep(.5, 1., depth) * (1. - step(1e4, uFlood));
    c = mix(room, c * clear, seen); cover = mix(cover, clear, seen);
  }
  gl_FragColor = vec4(c + (hash(gl_FragCoord.xy + fract(uTime) * 61.) - .5) / 200. * cover, cover);
}`;
