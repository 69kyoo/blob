export const METEORS = 5, SPARKS = 320;
export const head = `#version 300 es
precision highp float;
precision highp int;
`;
// Everything the sky, the land and the water have to agree on.
export const shared = `
uniform float uTime, uNight, uDusk, uAurora, uMilky, uPixel;
uniform vec3 uOwn, uOwn2, uMoon, uSun;
uniform float uMoonSize;
uniform vec4 uHead[${METEORS}], uTail[${METEORS}];
uniform sampler2D uNoise;
vec3 horizon(){ return mix(mix(vec3(1.,.56,.76), vec3(1.,.30,.34), uDusk), mix(vec3(.040,.017,.125), uOwn * .085, .35), uNight); }
vec3 tone(vec3 c){ c = max(mix(vec3(dot(c, vec3(.3,.55,.15))), c, mix(1.34, 1.08, uNight)), 0.); c = c / (1. + c * .32); return pow(clamp(c, 0., 1.), vec3(1. / 2.2)); }
// A blast somewhere in the world: a shell of light that runs outwards, split into its colours.
uniform vec4 uBoom; uniform float uBoomPow;
vec3 hue(float a){ return mix(mix(vec3(1.,.78,.32), uOwn2 * 1.6, smoothstep(-.2, .7, sin(a))), vec3(.35,.85,1.), smoothstep(.55, 1., sin(a * 2. + 2.)) * .7); }
vec3 shock(vec3 at){
  if (uBoomPow < .002) return vec3(0.);
  vec3 q = at - uBoom.xyz; float d = length(q), w = 2.2 + uBoom.w * .085;
  vec3 e = (vec3(d) - uBoom.w + vec3(0., w * .7, w * 1.4)) / w, shell = exp(-e * e);
  return (shell * hue(atan(q.z, q.x) + d * .02) * 1.9 + hue(1.) * exp(-d / 60.) * .35) * uBoomPow;
}
float h21(vec2 p){ p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
`;

export const SKY_VERT = head + `
const vec2 P[3] = vec2[3](vec2(-1.), vec2(3., -1.), vec2(-1., 3.));
uniform mat3 uRay; uniform vec2 uTan;
out vec3 vDir;
void main(){ vec2 p = P[gl_VertexID]; vDir = uRay * vec3(p * uTan, -1.); gl_Position = vec4(p, 1., 1.); }`;

export const SKY_FRAG = head + shared + `
uniform mat3 uRay; uniform vec3 uEye;
in vec3 vDir; out vec4 o;
uniform float uFlip;
float fbm(vec2 p){ return texture(uNoise, p).r * .5 + texture(uNoise, p * 2.03 + .17).g * .27 + texture(uNoise, p * 4.1 + .41).b * .15 + texture(uNoise, p * 8.3 + .73).a * .08; }

/** One layer of stars, laid on the faces of a cube. */
vec3 stars(vec3 d, float grid, float rare, float size){
  vec3 a = abs(d); vec2 uv; float f;
  if (a.x > a.y && a.x > a.z) { uv = d.yz / a.x; f = d.x > 0. ? 1. : 2.; } else if (a.y > a.z) { uv = d.xz / a.y; f = d.y > 0. ? 3. : 4.; } else { uv = d.xy / a.z; f = d.z > 0. ? 5. : 6.; }
  vec2 g = uv * grid; g.x += h21(vec2(floor(g.y), f * 3.7 + grid)) * 7.; vec2 id = floor(g) + f * 91.7; float h = h21(id);
  if (h < rare) return vec3(0.);
  float h2 = h21(id + 7.3), h3 = h21(id + 3.1);
  vec2 e = min(fract(g), 1. - fract(g)); float rim = smoothstep(0., .1, min(e.x, e.y)); // light fades before its cell ends
  vec2 q = (fract(g) - .5 - (vec2(h21(id + 1.7), h21(id + 5.9)) - .5) * .8) / grid;
  float r = size * (.55 + 1.5 * pow(h3, 5.)), px = max(uPixel * .75, r), l = length(q);
  float gleam = .62 + .38 * sin(uTime * (1. + 3.4 * h2) + h * 640.) * sin(uTime * .7 + h3 * 90.);
  float core = exp(-l * l / (px * px)) * (r * r) / (px * px);
  float flare = h3 > .93 && grid < 20. ? exp(-min(abs(q.x), abs(q.y)) / (px * .5)) * exp(-l / (px * 6.5)) * .42 * gleam : 0.;
  vec3 tint = h2 < .3 ? vec3(.68,.78,1.) : h2 < .62 ? vec3(1.,.92,.98) : h2 < .84 ? vec3(1.,.74,.93) : vec3(1.,.84,.62);
  return tint * (core * 2.4 + flare + exp(-l / (px * 3.4)) * .12) * gleam * rim * (.10 + 1.7 * pow(h3, 3.2));
}

vec3 night(vec3 d){
  float up = clamp(d.y, 0., 1.);
  vec3 c = mix(horizon() * 1.7, mix(vec3(.0055,.0035,.030), uOwn * .010, .25), pow(up, .40));
  c += uOwn * .10 * exp(-up * 9.);
  // The Milky Way: two arms of light with dark dust between them.
  vec3 pole = normalize(vec3(.62, .52, .58)); float b = dot(d, pole);
  vec3 along = normalize(d - pole * b), e1 = normalize(cross(pole, vec3(0., 1., 0.)));
  vec2 turn = vec2(dot(along, e1), dot(along, cross(pole, e1))), m = turn * (.40 + b * .55); // laid out as a ring, so it has no seam
  float cloud = fbm(m * 1.4 + .3), fine = fbm(m * 4.2 + .1);
  float band = exp(-b * b * 11.) , core = exp(-b * b * 60.) * (.6 + .4 * dot(turn, vec2(.84, .54)));
  float dust = smoothstep(.42, .66, fbm(m * 2.6 + vec2(.62, .2)) + .12 * core) * exp(-b * b * 30.);
  vec3 river = mix(vec3(.24,.18,.62), vec3(.86,.36,.78), smoothstep(.35, .68, cloud)) * band * pow(cloud * 1.55, 4.) * .46 + vec3(1.,.72,.82) * core * pow(fine * 1.6, 2.2) * .40;
  c += uMilky * river * (1. - .82 * dust) * smoothstep(-.02, .28, d.y);
  float veil = 1. - .7 * dust * uMilky;
  c += stars(d, 7., .5, .0024) * 1.5 + stars(d, 24., .42, .0013) * veil * 1.25 + stars(d, 64., .55 - .28 * band * uMilky, .00075) * veil * .9;
  // The aurora hangs in folds; each layer higher up is a little further along.
  if (uAurora > .01 && d.y > .015) {
    vec3 glow = vec3(0.); float jit = h21(gl_FragCoord.xy) * .5;
    for (int i = 0; i < 12; i++) {
      float k = (float(i) + jit) / 12., t = (.62 + k * .62) / (d.y + .16);
      vec2 q = d.xz * t * .105 + vec2(uTime * .0016, 0.);
      q += (texture(uNoise, q * .55 + uTime * .0011).rg - .5) * .34;
      float fold = 1. - abs(texture(uNoise, q * vec2(.9, .52)).b * 2. - 1.);
      float ray = .55 + .45 * texture(uNoise, vec2(q.x * 5.5 + uTime * .004, .3)).a;
      glow += pow(fold, 14.) * ray * exp(-k * 2.3) * mix(vec3(.10, 1., .72), mix(uOwn2, uOwn, k), smoothstep(.02, .42, k));
    }
    c += glow * uAurora * .62 * smoothstep(.015, .2, d.y) * smoothstep(1., .45, d.y);
  }
  return c;
}
vec3 day(vec3 d){
  float up = clamp(d.y, 0., 1.);
  vec3 c = mix(horizon(), mix(vec3(.20,.17,.92), vec3(.10,.05,.42), uDusk), pow(up, .55));
  float s = max(dot(d, uSun), 0.);
  c += vec3(1.,.72,.52) * (pow(s, 7.) * .42 + pow(s, 70.) * .5) + vec3(1.,.95,.86) * smoothstep(.9986, .9992, s) * 3.;
  if (d.y > .01) {
    vec2 q = d.xz / (d.y + .13) * .042 + vec2(uTime * .0007, 0.);
    float n = fbm(q + (texture(uNoise, q * .5).rg - .5) * .12), n2 = fbm(q + vec2(-.012, .010));
    float w = smoothstep(.50, .66, n) * smoothstep(.02, .22, d.y);
    c = mix(c, mix(vec3(.80,.56,.98), vec3(1.,.93,.97), clamp((n - n2) * 5. + .62, 0., 1.)) * mix(1.05, .8, uDusk), w * .85);
  }
  return c;
}
void main(){
  vec3 d = normalize(vDir); d.y *= uFlip;
  vec3 c = vec3(0.);
  if (uNight < .99) c += day(d) * (1. - uNight);
  if (uNight > .01) c += night(d) * uNight;
  // The moon
  float cm = dot(d, uMoon);
  if (cm > .7) {
    // measured on the picture, not on the sky: a wide lens would stretch it into an egg
    vec3 a = d * uRay, b = uMoon * uRay; vec2 q = (a.xy / min(a.z, -.05) - b.xy / min(b.z, -.05)) / -uMoonSize; float l = length(q);
    float disc = smoothstep(1.02, .985, l), lum = 0.;
    if (disc > 0.) {
      vec3 n = vec3(q, sqrt(max(0., 1. - dot(q, q)))); vec2 s = q * (1. + .22 * dot(q, q)) * .16;
      float sea = smoothstep(.44, .62, fbm(s + .55)), pits = texture(uNoise, s * 4.2).g;
      lum = max(0., dot(n, normalize(vec3(-.55, .42, .72)))) * (1.02 - .42 * sea) * (.84 + .3 * pits);
      c = mix(c, c * .25 + vec3(1.,.93,1.) * (lum * 1.35 + .02), disc * mix(.30, 1., uNight));
    }
    c += mix(vec3(.62,.52,1.), uOwn2, .35) * (exp(-max(l - 1., 0.) * 1.5) * .30 + .10 / (1. + l * l * .22)) * uNight * (1. - disc);
  }
  // The blast, seen against the sky: a ring where the eye looks along its shell.
  if (uBoomPow > .002) {
    vec3 q = uBoom.xyz - uEye; float b = dot(q, d), m = length(q - d * b), w = 1.6 + uBoom.w * .05; if (b < 0.) m = 1e4;
    vec3 rim = exp(-abs(vec3(m) - uBoom.w + vec3(0., w * .8, w * 1.6)) / w) + .12 * exp(-max(uBoom.w - m, 0.) / (uBoom.w * .6 + 1.)) * step(m, uBoom.w);
    float a = atan(d.z, d.x), rays = pow(.5 + .5 * sin(a * 23. + 4. * sin(a * 5.)), 6.) * exp(-m / 26.);
    c += (rim * 1.5 + vec3(1.,.93,.86) * exp(-m / 5.) * 1.7 + rays * .8) * hue(a * 2. + uBoom.w * .03) * uBoomPow;
  }
  // Shooting stars: a white head and a tail that burns out.
  for (int i = 0; i < ${METEORS}; i++) if (uTail[i].w > 0.) {
    vec3 h = uHead[i].xyz, ab = uTail[i].xyz - h; float k = clamp(dot(d - h, ab) / max(dot(ab, ab), 1e-6), 0., 1.);
    float l = length(d - h - ab * k), w = max(uPixel * .9, .0019 * (1. - k * .85));
    float burn = pow(1. - k, 1.7) * uTail[i].w;
    c += burn * (exp(-l * l / (w * w)) * mix(vec3(1.), mix(uOwn2, vec3(.45,.9,1.), .4), min(1., k * 1.7)) * 2.6 + exp(-l / .011) * uOwn2 * .32);
    c += exp(-length(d - h) / .0052) * uTail[i].w * vec3(1.,.96,1.) * 1.8;
  }
  o = vec4(tone(c) + (h21(gl_FragCoord.xy + fract(uTime)) - .5) / 170., 1.);
}`;

export const LAND_VERT = head + `
layout(location=0) in vec4 aPos; layout(location=1) in vec4 aDay; layout(location=2) in vec4 aNight;
uniform mat4 uView, uProj; uniform float uScale, uTime, uFlip, uLift; uniform vec3 uShift; uniform vec4 uBoom;
out vec4 vNight; out vec3 vDay, vAt;
void main(){
  vec3 p = aPos.xyz * uScale; float g = aPos.w;
  if (g > 39.5) { p.y += .09 * sin(uTime * 1.1 + g * 2.1) ; p.x += .8 * sin(uTime * .07 + g * 1.7); p.z += .7 * cos(uTime * .06 + g * 2.9); }
  else if (g > .5) { p.y += .75 * sin(uTime * (.26 + g * .017) + g * 1.9); p.x += .35 * sin(uTime * .17 + g * 2.7); }
  p += uShift;
  // the ground heaves as the blast passes; the casino itself stands firm
  if (uLift > .001) { float d = length(p - uBoom.xyz), e = (d - uBoom.w) / 7.; p.y += uLift * 3.2 * exp(-e * e) * smoothstep(24., 40., d); }
  vAt = p; vDay = pow(aDay.rgb, vec3(2.2)); vNight = vec4(pow(aNight.rgb, vec3(2.2)), pow(aNight.a, 2.2));
  p.y *= uFlip; gl_Position = uProj * uView * vec4(p, 1.);
}`;
export const LAND_FRAG = head + shared + `
in vec4 vNight; in vec3 vDay, vAt; out vec4 o; uniform vec3 uEye; uniform float uFlip;
void main(){
  if (uFlip < 0. && vAt.y < -.02) discard;
  float far = length(vAt - uEye);
  float breath = .9 + .1 * sin(uTime * .8 + vAt.x * .22 + vAt.z * .17);
  vec3 own = mix(uOwn, vec3(1.), smoothstep(.35, 1., vNight.a) * .55) * vNight.a * 2.5 * breath;
  vec3 dayc = vDay * mix(vec3(1.34,1.10,1.22), vec3(.95,.46,.58), uDusk) + own * .10;
  vec3 nightc = vNight.rgb * 1.15 + own;
  // Light from the sky lies on whatever is high and open.
  nightc += mix(vec3(.05,.5,.36), uOwn2, .5) * uAurora * .035 * smoothstep(4., 40., vAt.y);
  vec3 c = mix(dayc, nightc, uNight); c += shock(vAt) * (.25 + 1.6 * c);
  float air = 1. - exp(-pow(far / mix(290., 230., uNight), 1.6)), mist = exp(-max(vAt.y, 0.) * .30) * (1. - exp(-max(far - 14., 0.) / 95.));
  vec3 hz = horizon();
  c = mix(c, hz * mix(.92, 1.15, uNight), clamp(air + mist * mix(.30, .55, uNight), 0., .94));
  o = vec4(tone(c), 1.);
}`;

export const WATER_VERT = head + `
const vec2 P[6] = vec2[6](vec2(-1.), vec2(1.,-1.), vec2(1.), vec2(-1.), vec2(1.), vec2(-1.,1.));
uniform mat4 uView, uProj; out vec3 vAt;
void main(){ vAt = vec3(P[gl_VertexID].x * 62., 0., P[gl_VertexID].y * 62.); gl_Position = uProj * uView * vec4(vAt, 1.); }`;
export const WATER_FRAG = head + shared + `
in vec3 vAt; out vec4 o; uniform vec3 uEye; uniform vec2 uSize; uniform sampler2D uMirror; uniform float uHasMirror;
void main(){
  vec3 to = uEye - vAt; float far = length(to); to /= far;
  vec2 p = vAt.xz;
  vec2 n = texture(uNoise, p * .021 + uTime * vec2(.0042, .003)).rg + texture(uNoise, p * .057 - uTime * vec2(.0046, -.006)).gb - 1.;
  vec2 n2 = texture(uNoise, p * .19 + uTime * vec2(.011, .013)).ba - .5;
  n = n * .8 + n2 * .35 * exp(-far / 40.);
  vec2 uv = gl_FragCoord.xy / uSize; float push = .055 / (1. + far * .018);
  vec3 r = vec3(0.);
  if (uHasMirror > .5) {
    // Light on water is drawn out towards the eye.
    for (int i = 0; i < 5; i++) { float k = float(i) - 2.; r += texture(uMirror, clamp(uv + n * push + vec2(0., k * .011 * (1. + abs(n.y) * 3.)), .001, .999)).rgb * (i == 2 ? .32 : .17); }
    r = pow(r, vec3(2.2)); r = r / max(1. - r * .32, .2);
  } else r = horizon() * 1.2;
  float fres = .32 + .68 * pow(1. - clamp(to.y + n.x * .1, 0., 1.), 2.6);
  vec3 deep = mix(mix(vec3(.16,.10,.58), vec3(.12,.03,.24), uDusk), vec3(.004,.003,.022) + uOwn * .008, uNight);
  vec3 c = mix(deep, r, fres * .92);
  float glint = pow(clamp(n2.x * 1.4 + .30, 0., 1.), 16.) * exp(-far / 60.) * smoothstep(8., 30., far); c += mix(vec3(1.), uOwn2, .4) * glint * mix(.5, .55, uNight);
  float mist = 1. - exp(-max(far - 18., 0.) / 120.); c = mix(c, horizon(), mist * .5);
  c += shock(vAt) * .5;
  o = vec4(tone(c), 1.);
}`;

export const SPARK_VERT = head + `
uniform mat4 uView, uProj; uniform float uTime, uNight, uHeight; out float vA; out float vK;
float h(float n){ return fract(sin(n * 91.345) * 47453.5453); }
void main(){
  float i = float(gl_VertexID), a = h(i) * 6.2832, r = 6. + 44. * sqrt(h(i + .37)), t = uTime * (.12 + .2 * h(i + .7));
  vec3 p = vec3(cos(a) * r + 2.2 * sin(t * 1.3 + i), .6 + 13. * pow(h(i + .9), 1.7) + 1.1 * sin(t * 1.9 + i * 2.), sin(a) * r + 2.2 * cos(t + i * 1.7));
  float fall = mod(uTime * (.35 + .4 * h(i + .2)) + h(i + .5) * 26., 26.);
  p = mix(vec3(p.x + 3. * sin(uTime * .4 + i), 26. - fall, p.z), p, step(.5, uNight));
  vec4 v = uView * vec4(p, 1.); gl_Position = uProj * v;
  float blink = pow(.5 + .5 * sin(uTime * (.7 + 1.4 * h(i + .1)) + i * 4.), 2.2);
  vA = mix(.8 * smoothstep(0., 2., p.y), blink, step(.5, uNight)); vK = h(i + .33);
  gl_PointSize = clamp(uHeight * mix(.17, .42, step(.5, uNight)) / max(-v.z, .5), 1.5, 46.) * (.6 + .8 * vK);
}`;
export const SPARK_FRAG = head + `
in float vA; in float vK; out vec4 o; uniform vec3 uOwn, uOwn2; uniform float uNight, uTime;
void main(){
  vec2 q = gl_PointCoord * 2. - 1.; float l = dot(q, q); if (l > 1.) discard;
  if (uNight < .5) { float s = sin(uTime * 2. + vK * 40.); float e = q.x * q.x + q.y * q.y / (.12 + .5 * s * s); if (e > .8) discard; o = vec4(mix(vec3(1.,.72,.88), vec3(1.,.93,.98), vK) * vA, vA); return; }
  float k = (exp(-l * 26.) * 1.3 + exp(-l * 4.5) * .34 * (1. - l)) * vA;
  o = vec4(mix(vK > .6 ? vec3(1.,.72,.34) : uOwn2, vec3(1.), exp(-l * 30.)) * k, 0.);
}`;

/** The halo round every lamp, mushroom and crystal. */
export const GLOW_VERT = head + `
layout(location=0) in vec4 aPos; layout(location=1) in vec2 aSize;
uniform mat4 uView, uProj; uniform float uTime, uHeight, uFlip, uLift; uniform vec3 uShift; uniform vec4 uBoom; out float vWarm; out float vA;
void main(){
  vec3 p = aPos.xyz; float g = aPos.w;
  if (g > 39.5) { p.y += .09 * sin(uTime * 1.1 + g * 2.1); p.x += .8 * sin(uTime * .07 + g * 1.7); p.z += .7 * cos(uTime * .06 + g * 2.9); }
  else if (g > .5) { p.y += .75 * sin(uTime * (.26 + g * .017) + g * 1.9); p.x += .35 * sin(uTime * .17 + g * 2.7); }
  p += uShift; float gone = 0.; if (uLift > .001) { float d = length(p - uBoom.xyz), e = (d - uBoom.w) / 7.; gone = uLift * exp(-e * e); p.y += 3.2 * gone * smoothstep(24., 40., d); }
  p.y *= uFlip; vec4 v = uView * vec4(p, 1.); float far = -v.z; v.xyz *= max(.6, 1. - aSize.x * .55 / max(far, .1));
  gl_Position = uProj * v; vWarm = aSize.y;
  vA = (.86 + .14 * sin(uTime * (1.3 + aSize.y * 3.) + p.x * 3.7 + p.z)) * exp(-far / 260.) * smoothstep(.4, 3., far) * (1. + 2.2 * gone);
  gl_PointSize = min(uHeight * aSize.x / max(far, .5) * uProj[1][1], 420.);
}`;
export const GLOW_FRAG = head + `
in float vWarm; in float vA; out vec4 o; uniform vec3 uOwn, uOwn2; uniform float uNight;
void main(){
  float l = length(gl_PointCoord * 2. - 1.); if (l > 1.) discard;
  float k = (exp(-l * 5.) * 1.05 + exp(-l * 2.2) * .34) * (1. - l) * vA * mix(.16, 1., uNight);
  o = vec4(mix(mix(uOwn, uOwn2, .5) * .95 + .05, vec3(1.,.46,.14), vWarm) * k, 0.);
}`;
