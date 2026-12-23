import { head, shared } from "../world/shaders";

/** What a thing is made of. */
export const STUFF = { plain: 0, jelly: 1, gold: 2, picture: 3, reels: 4, swirl: 5, light: 6, card: 7, torn: 8, cast: 9 } as const;

export const THING_VERT = head + `
layout(location=0) in vec3 aPos; layout(location=1) in vec3 aNor; layout(location=2) in vec2 aUv;
uniform mat4 uView, uProj, uModel; uniform float uTime; uniform vec4 uMade;
out vec3 vAt, vNor, vLocal; out vec2 vUv;
void main(){
  vec3 p = aPos, n = aNor;
  if (uMade.x > .5 && uMade.x < 1.5) { // a body: heavy at the bottom, never quite still
    if (p.y < 0.) { p.xz *= 1. - .13 * p.y; p.y *= .86; }
    float w = sin(p.y * 4. + uTime * 3.1 + uMade.y) * .6 + sin(p.x * 5. - uTime * 2.3 + uMade.y * 1.7) * .4;
    p += n * w * uMade.z;
  }
  vec4 at = uModel * vec4(p, 1.); vAt = at.xyz; vLocal = p; vUv = aUv;
  mat3 m = mat3(uModel); vNor = m * (n / vec3(dot(m[0], m[0]), dot(m[1], m[1]), dot(m[2], m[2])));
  gl_Position = uProj * uView * at;
}`;
export const THING_FRAG = head + shared + `
in vec3 vAt, vNor, vLocal; in vec2 vUv; out vec4 o;
uniform vec3 uEye; uniform vec4 uColor, uMade; uniform vec3 uMid, uEdge, uReel, uReelFast; uniform vec4 uCut, uShade; uniform vec3 uLamp; uniform sampler2D uArt; uniform vec4 uPal[12];
float glows = 0.;
// While a great move is on, people are shadows with a line of light round them. uShade: its colour, and how far it has come.
vec4 shade(vec3 c, vec3 n, vec3 v){
  if (uShade.a <= 0.) return vec4(tone(c), 1.);
  vec3 to = normalize(uLamp - vAt); float rim = pow(1. - max(dot(n, v), 0.), 2.6), lamp = max(dot(n, to), 0.), near = 1. / (1. + dot(uLamp - vAt, uLamp - vAt) * .05), glow = uMade.x > 5.5 && uMade.x < 6.5 ? .8 : glows;
  vec3 s = uShade.rgb * (rim * (.35 + lamp * 2.6) + pow(lamp, 3.) * .34 * near) + c * glow;
  return vec4(tone(s) * uShade.a, uShade.a);
}
vec3 lit(vec3 c, vec3 n, vec3 v, float gloss){
  float top = max(dot(n, normalize(vec3(.25, .9, .42))), 0.), side = max(dot(n, normalize(vec3(-.7, .15, -.6))), 0.);
  vec3 night = vec3(.36,.28,.60) + vec3(1.05,.78,.62) * top + uOwn2 * .32 * side, day = vec3(.74,.64,.86) + vec3(.72,.56,.44) * top + vec3(.2,.1,.2) * side;
  float spot = pow(max(dot(n, normalize(v + normalize(vec3(.25, .9, .42)))), 0.), 60.) * gloss, rim = pow(1. - max(dot(n, v), 0.), 3.);
  return c * mix(day, night, uNight) + spot * vec3(1.,.92,.86) + rim * mix(vec3(1.,.8,.9) * .22, uOwn2 * .30, uNight) * (.3 + gloss);
}
void main(){
  vec3 v = normalize(uEye - vAt), n = normalize(vNor); if (dot(n, v) < 0. && uMade.x > 1.5) n = -n;
  float kind = uMade.x; vec3 c = uColor.rgb;
  if (kind > 8.5) { // a modelled figure: vUv holds the material and how much light reaches this point
    int s = int(vUv.x + .5); vec4 p = uPal[s]; float open = vUv.y / 255., shut = mix(.30, 1., open * open);
    if (uMade.y > .5 && uMade.y < 1.5) c = uEdge * .9 + uEdge * pow(1. - max(dot(n, v), 0.), 2.) * .6;
    else if (s == 7 || uMade.y > 1.5) { vec3 r = reflect(-v, n); float band = .5 + .5 * sin(r.y * 7. + r.x * 2.4 + 1.); c = p.rgb * mix(vec3(.30,.22,.36), vec3(1.5,1.34,1.16), smoothstep(-.35, .85, r.y) * .74 + band * .26) + pow(max(dot(r, normalize(vec3(.25,.9,.42))), 0.), 40.) * vec3(1.,.95,.86); c *= mix(.45, 1., shut); }
    else if (s == 8 || s == 9) { c = p.rgb * p.a + pow(1. - max(dot(n, v), 0.), 2.) * p.rgb; glows = .8; }
    else {
      c = lit(p.rgb, n, v, p.a) * shut; float edge = pow(1. - max(dot(n, v), 0.), 2.2);
      if (s == 5) c += p.rgb * vec3(.40,.10,.09) * (1. - open * .5) + p.rgb * vec3(.5,.16,.14) * edge * .5; // light gets into skin
      else if (s == 6) { float h = dot(n, normalize(v + vec3(.2,.9,.3))); c += p.rgb * smoothstep(.09, .0, abs(h - .74)) * .30; } // a band across hair
      else if (s == 0 || s == 1 || s == 3) c += p.rgb * edge * .28; // and catches in the nap of cloth
    }
  }
  else if (kind < .5) c = lit(c, n, v, uMade.y);
  else if (kind < 1.5) {
    float f = 1. - max(dot(n, v), 0.);
    float vein = pow(.5 + .5 * sin(vLocal.x * 4. + 2. * sin(vLocal.y * 3. + uTime * .5) + vLocal.z * 3. + uMade.y), 5.);
    vec3 deep = c * mix(.42, .30, uNight) + c * vein * .22;
    float bounce = smoothstep(.25, -.9, n.y); // light that went in at the top gathers at the bottom
    vec3 body = mix(deep, mix(c, uMid, .5), pow(f, 1.4)) + mix(uMid, uEdge, .5) * bounce * .34 + uEdge * pow(f, 4.) * .55;
    vec3 h = normalize(v + normalize(vec3(-.35, .85, .45))); float s = max(dot(n, h), 0.);
    float window = smoothstep(.975, .985, s), soft = pow(s, 14.) * .22;
    c = body * mix(1.35, 1.12, uNight) + vec3(1.,.97,1.) * (window * .85 + soft) + c * uColor.a + shock(vAt) * (.15 + c);
    o = shade(c, n, v); return;
  }
  else if (kind < 2.5) { // gold mirrors a sky of its own
    vec3 r = reflect(-v, n); float band = .5 + .5 * sin(r.y * 7. + r.x * 2.4 + 1.);
    c = c * mix(vec3(.50,.30,.32), vec3(1.55,1.32,1.02), smoothstep(-.25, .85, r.y) * .72 + band * .28) + pow(max(dot(r, normalize(vec3(.25,.9,.42))), 0.), 40.) * vec3(1.,.93,.75);
    c *= mix(1.12, .94, uNight);
  }
  else if (kind < 3.5) { vec4 t = texture(uArt, uCut.xy + vUv * uCut.zw); if (t.a < .3) discard; c = mix(lit(pow(t.rgb, vec3(2.2)) * uColor.rgb, n, v, uMade.y), pow(t.rgb, vec3(2.2)) * uColor.rgb * 1.5, uMade.z); }
  else if (kind < 4.5) { // three drums behind a window
    float x = vUv.x * 3., k = min(2., floor(x)), y = (vUv.y - .5) * 2., bend = asin(clamp(y * .93, -1., 1.)) / 1.195;
    float at = k < .5 ? uReel.x : k < 1.5 ? uReel.y : uReel.z, fast = k < .5 ? uReelFast.x : k < 1.5 ? uReelFast.y : uReelFast.z;
    vec3 t = vec3(0.); float row = (at + .5 + 1.5 * bend) / 24.;
    for (int i = 0; i < 5; i++) t += pow(texture(uArt, vec2((k + clamp(fract(x), .02, .98)) / 3., row + (float(i) - 2.) * fast * .010)).rgb, vec3(2.2)) * .2;
    float edge = min(fract(x), 1. - fract(x));
    c = t * (1.5 - 1.05 * y * y) * smoothstep(.0, .05, edge) + vec3(1.,.95,.9) * .10 * smoothstep(.35, .0, abs(y + .55));
    float glow = 0.; for (int i = 0; i < 3; i++) { float bit = mod(floor(uMade.y / exp2(float(i) + k * 3.)), 2.); glow += bit * smoothstep(.38, .30, abs(vUv.y * 3. - .5 - float(i))) ; }
    c += glow * vec3(.55,.32,.08) * (.7 + .5 * sin(uTime * 11.)) * smoothstep(0., .06, edge);
  }
  else if (kind < 5.5) { // the way home
    vec2 q = vUv * 2. - 1.; float l = length(q); if (l > 1.) discard; float a = atan(q.y, q.x);
    float w = texture(uNoise, vec2(a / 6.2832 + l * .35 - uTime * .03, l * .5 - uTime * .11)).r, w2 = texture(uNoise, vec2(a / 3.1416 - l * .5 + uTime * .05, l * .9 - uTime * .19)).g;
    c = mix(uOwn * .35, uOwn2 * 1.5, w * w * 1.5) + vec3(1.) * pow(w2, 5.) * 1.4 + vec3(1.,.9,1.) * smoothstep(.45, 0., l) * .55; c *= smoothstep(1., .8, l) * .75 + .25;
  }
  else if (kind > 7.5) { // torn streaks where the limbs were
    float a = vUv.x + uMade.y, n1 = texture(uNoise, vec2(a * 1.5, vUv.y * .35 + uMade.y)).r, n2 = texture(uNoise, vec2(a * 2.5 + .3, vUv.y * 2.6 + uMade.y * 3.)).g, band = sin((vUv.y + n1 * .22) * 26.) * .5 + .5;
    if (n2 * .62 + band * .5 < 1.12 - uMade.z * .62 || sin(vUv.x * 12.566 + uMade.y * 9.) < -.72) discard;
    c = c * 1.7;
  }
  else if (kind < 6.5) c = c * uColor.a + pow(1. - max(dot(n, v), 0.), 2.) * c * .5;
  else { bool back = vUv.x > 1.5; vec2 u = back ? vec2(vUv.x - 2., vUv.y) : vUv; vec4 t = texture(uArt, (back ? vec2(12., 4.) + u : uCut.xy + u) / vec2(13., 5.)); if (t.a < .3) discard; c = pow(t.rgb, vec3(2.2)) * mix(1.12, .98, uNight); }
  c += shock(vAt) * (.12 + c);
  o = shade(c, n, v);
}`;

/** Soft shapes lying on the floor: shadows, rings, spots of light. */
export const STAIN_VERT = head + `
layout(location=0) in vec3 aPos; layout(location=2) in vec2 aUv; uniform mat4 uView, uProj, uModel; out vec2 vUv;
void main(){ vUv = aUv * 2. - 1.; gl_Position = uProj * uView * uModel * vec4(aPos, 1.); }`;
export const STAIN_FRAG = head + `
in vec2 vUv; out vec4 o; uniform vec4 uColor; uniform vec4 uMade;
void main(){
  if (uMade.x > 2.5) { // a wall of light: arrows drift along it, brighter near the rails and wherever someone runs
    float y = vUv.y, rail = pow(abs(y), 6.), u = (vUv.x * .5 + .5 + uMade.y) / 3. - uMade.z * .12, arrow = smoothstep(.05, .02, abs(fract(u + abs(y) * .16) - .5)) * smoothstep(.62, .5, abs(y)), k = (.2 + .55 * rail + .42 * arrow) * uColor.a;
    o = vec4(uColor.rgb * k, uMade.w * uColor.a); return;
  }
  float l = length(vUv); if (l > 1.) discard;
  float a = uMade.x < .5 ? pow(1. - l, 1.5) : uMade.x < 1.5 ? exp(-pow((l - uMade.y) / uMade.z, 2.)) * smoothstep(1., .92, l) : smoothstep(1., .55, l) * .35;
  a *= uColor.a; o = vec4(uColor.rgb * a, uMade.w * a);
}`;

/** Sparks, coins, petals and bubbles. */
export const BIT_VERT = head + `
layout(location=0) in vec4 aAt; layout(location=1) in vec4 aLook; layout(location=2) in vec2 aMore;
uniform mat4 uView, uProj; uniform float uHeight; out vec4 vLook; out vec2 vMore;
void main(){ vec4 v = uView * vec4(aAt.xyz, 1.); gl_Position = uProj * v; vLook = aLook; vMore = aMore; gl_PointSize = clamp(uHeight * aAt.w / max(-v.z, .3) * uProj[1][1], 1.5, 160.); }`;
export const BIT_FRAG = head + `
in vec4 vLook; in vec2 vMore; out vec4 o;
void main(){
  vec2 q = gl_PointCoord * 2. - 1.; float l = length(q), a = vLook.a, turn = vMore.y; vec3 c = vLook.rgb;
  if (vMore.x < .5) { if (l > 1.) discard; float k = (exp(-l * l * 18.) * 1.6 + exp(-l * 3.6) * .5 * (1. - l)) * a; o = vec4(mix(c, vec3(1.), exp(-l * l * 26.)) * k, 0.); return; }
  if (vMore.x < 1.5) { float w = abs(cos(turn)); q.x /= max(w, .14); l = length(q); if (l > .92) discard; float face = smoothstep(.66, .60, l); c = mix(vec3(.82,.42,.08), vec3(1.,.80,.30), face) * (.72 + .45 * w); c += pow(max(0., 1. - length(q - vec2(-.3, -.35)) * 1.6), 2.) * .7; o = vec4(c * a, a); return; }
  if (vMore.x < 2.5) { float s = sin(turn), k = cos(turn * .7); q = mat2(k, -s, s, k) * q; float e = q.x * q.x * 1.1 + q.y * q.y / (.16 + .3 * abs(s)); if (e > .8) discard; o = vec4(c * (.8 + .3 * q.x) * a, a); return; }
  if (l > 1.) discard; float rim = smoothstep(.55, .92, l) * smoothstep(1., .94, l), dot = smoothstep(.2, .05, length(q - vec2(-.35, -.4))); o = vec4((c * rim + dot) * a, .12 * a);
}`;
