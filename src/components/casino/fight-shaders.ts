import { head, shared } from "../world/shaders";

// The light of the play fights: the streak a weapon leaves, and the great moves, for which the whole world goes dark.
export const TRAIL_VERT = head + `
layout(location=0) in vec3 aPos; layout(location=1) in vec4 aUv; layout(location=2) in vec3 aCol;
uniform mat4 uView, uProj; out vec4 vUv; out vec3 vCol;
void main(){ vUv = aUv; vCol = aCol; gl_Position = uProj * uView * vec4(aPos, 1.); }`;
/** vUv: way along the swing, from the grip (0) to the tip (1), age (0 to 1), seed. The edge burns off in shreds. */
export const TRAIL_FRAG = head + `
in vec4 vUv; in vec3 vCol; out vec4 o; uniform sampler2D uNoise;
void main(){
  float age = vUv.z, y = clamp(vUv.y, 0., 1.), n = texture(uNoise, vec2(vUv.x * .35 + vUv.w, y * 1.3)).r, s = texture(uNoise, vec2(vUv.x * .16 + vUv.w * 2., y * 4.5)).g;
  float left = smoothstep(age * 1.25 - .22, age * 1.25 + .04, n * .75 + y * .32), core = smoothstep(.72, .97, y) * (1. - age), body = pow(y, 1.6) * (.35 + .9 * s);
  float a = left * (1. - age) * smoothstep(1., .985, y);
  vec3 c = vCol * (body * 1.5 + core * 1.2) + vec3(1.) * (core * 1.7 + pow(s, 4.) * y * .9);
  o = vec4(c * a, min(.55, body * a * .55));
}`;

export const VOID_VERT = head + `
const vec2 P[3] = vec2[3](vec2(-1.), vec2(3., -1.), vec2(-1., 3.));
uniform mat4 uView, uProj; out vec3 vRay;
void main(){ vec2 p = P[gl_VertexID]; vRay = transpose(mat3(uView)) * vec3(p.x / uProj[0][0], p.y / uProj[1][1], -1.); gl_Position = vec4(p, 0., 1.); }`;
/**
 * The dark world of a great move, worked out for every point of the screen: a black mirror for a floor, stars, and whatever burns in it.
 * uA: darkness, stars, light on the horizon, smoke. uB: ring on the floor (radius, strength), stream of mist, time.
 * uStar: where, radius. uC: how bright the sun is, galaxy (strength, turn), black hole. uMid: the middle of it all, size of the galaxy.
 * uD: pillar, fire (radius, strength), flash. uE: cuts, eclipse (size, strength), how far it is split. uF: cracks (radius, strength), where the one who strikes stands (x, z).
 */
export const VOID_FRAG = head + shared + `
in vec3 vRay; out vec4 o;
uniform vec3 uEye, uTint, uTint2; uniform vec4 uA, uB, uStar, uC, uMid, uD, uE, uF; uniform float uFloor, uPass; uniform vec2 uMoonWay;
const vec3 GOLD = vec3(1., .62, .22);
float net(vec2 p){ return texture(uNoise, p).r; }
vec3 stars(vec3 d){
  vec3 a = abs(d); vec2 q = a.y > max(a.x, a.z) ? d.xz / a.y : a.x > a.z ? d.yz / a.x + 3. : d.xy / a.z + 7.; vec3 c = vec3(0.);
  for (int i = 0; i < 2; i++) { vec2 g = q * (34. + float(i) * 41.), f = floor(g); float h = h21(f + float(i) * 17.); if (h > .9) { vec2 at = vec2(h21(f + 3.1), h21(f + 7.7)) * .7 + .15; float r = length(fract(g) - at); c += exp(-r * r * mix(260., 70., fract(h * 91.))) * (.35 + 1.3 * fract(h * 57.)) * mix(vec3(1.,.86,.7), vec3(.7,.85,1.), fract(h * 33.)); } }
  return c;
}
vec3 galaxy(vec3 ro, vec3 rd){
  vec3 sum = vec3(0.);
  for (int i = -1; i < 2; i++) {
    float up = uMid.y + float(i) * uMid.w * .035, t = (up - ro.y) / rd.y; if (t < 0. || abs(rd.y) < .004) continue;
    vec2 p = (ro + rd * t).xz - uMid.xz; float l = length(p) / uMid.w; if (l > 1.) continue;
    float a = atan(p.y, p.x), w = a + uC.z - 2.7 * log(l + .10), arm = pow(.5 + .5 * cos(w * 2.), 2.2), fine = texture(uNoise, vec2(w * .955 + float(i) * .31, l * 1.7 - uB.w * .03)).g, grain = pow(texture(uNoise, vec2(w * 3.82, l * 6. + float(i) * .2)).b, 3.) * 4.;
    float d = (arm * (.35 + fine) + grain * .45 * arm + .12) * smoothstep(1., .55, l) * exp(-l * 1.5) * min(2.2, .55 / max(abs(rd.y), .16));
    sum += d * mix(mix(vec3(1.7,1.35,.95), uTint * 1.5, smoothstep(.06, .34, l)), uTint2 * 1.2, smoothstep(.35, 1., l));
  }
  return sum * uC.y;
}
/** What a ray meets, without the floor. */
vec3 burn(vec3 ro, vec3 rd, float front){
  vec3 c = vec3(0.);
  if (uStar.w > .001 && uC.x > 0.) {
    vec3 q = uStar.xyz - ro; float b = dot(q, rd); if (b > 0.) { vec3 n = rd * b - q; float d = length(n) / uStar.w, far = 1. / (1. + d * d * .9), a = atan(dot(n, cross(normalize(cross(rd, vec3(0.,1.,0.)) + 1e-4), rd)), dot(n, normalize(cross(rd, vec3(0.,1.,0.)) + 1e-4))) / 6.2832, ray = pow(net(vec2(a * 3., uB.w * .13)), 3.) * 2.6;
      c += (vec3(1.,.95,.86) * smoothstep(1.05, .8, d) * 3.2 * (1. - front * .7) + mix(uTint, GOLD, .55) * (far * .95 + ray * exp(-d * .34) * .8)) * uC.x; }
  }
  if (uC.y > .001) c += galaxy(ro, rd) * (1. - front * .72);
  if (uC.w > .001) {
    vec3 q = uMid.xyz - ro; float b = dot(q, rd); if (b > 0.) { vec3 n = rd * b - q; float d = length(n) / uC.w, a = atan(n.y, n.x), t = net(vec2(a / 3.1416 + uB.w * .35, d * .4)); c *= mix(1., smoothstep(.93, 1.04, d), 1. - front);
      c += (vec3(1.9,1.6,1.25) * exp(-pow((d - 1.1) * 11., 2.)) + mix(GOLD, uTint, .35) * exp(-max(d - 1.05, 0.) * 2.6) * step(1., d) * (.5 + t)) * min(1., uC.y * 1.4) * (1. - front * .6); }
  }
  vec2 v = normalize(rd.xz + 1e-5), to = uMid.xz - ro.xz; float side = abs(v.x * to.y - v.y * to.x), ahead = step(0., dot(v, to));
  if (uD.x > .001) { float n = net(vec2(side * .4, (ro.y + rd.y * length(to)) * .04 - uB.w * 1.7)); c += ahead * uD.x * (vec3(1.6,1.4,1.1) * exp(-side * side * 26.) + GOLD * exp(-side * 2.2) * (.35 + n * .8)); }
  if (uD.z > .001) {
    vec3 q = uMid.xyz - ro; float b = max(dot(q, rd), 0.); vec3 n = rd * b - q; float d = length(n) / max(uD.y, .01);
    vec3 r = normalize(cross(rd, vec3(0.,1.,0.)) + 1e-4), u = cross(r, rd); float a = atan(dot(n, u), dot(n, r)) / 6.2832, s1 = net(vec2(a * 3., d * .14 - uB.w * .85)), s2 = texture(uNoise, vec2(a * 11., d * .22 - uB.w * 1.5)).g, streak = pow(s1 * .55 + s2 * .6, 2.6) * 3.;
    float ball = exp(-d * d * 2.1), reach = exp(-d * .95); c += uD.z * (vec3(1.5,1.3,1.02) * ball * 2.1 + mix(vec3(1.,.74,.3), mix(uTint, vec3(1.,.36,.1), .5), smoothstep(.2, 1.5, d)) * reach * (.32 + streak * 1.5));
  }
  if (uE.x > .001) for (int i = 0; i < 22; i++) { // cuts that hang in the air
    float fi = float(i), h = h21(vec2(fi, 3.7)), h2 = h21(vec2(fi, 9.1)), h3 = h21(vec2(fi, 21.3)), on = clamp((uE.x - fi) * 3., 0., 1.); if (on <= 0.) break;
    vec3 at = uMid.xyz + vec3(h - .5, (h2 - .45) * .42, h3 - .5) * 6.4, dir = normalize(vec3(sin(h * 40.), (h3 - .5) * 1.5, cos(h2 * 40.)));
    vec3 w = ro - at; float bb = dot(rd, dir), dd = dot(rd, w), e = dot(dir, w), k = 1. - bb * bb, t = (bb * e - dd) / k, s = (e - bb * dd) / k, l = 5.5 * on; if (t < 0.) continue; s = clamp(s, -l, l * (on * 2. - 1.));
    float gap = length(w + rd * t - dir * s), thin = .012 + .05 * (1. - on) + uE.w * .09, tip = 1. - pow(abs(s) / 5.6, 3.); c += tip * (vec3(1.5) * smoothstep(thin, thin * .3, gap) + mix(uTint, uTint2, h) * exp(-gap * mix(15., 6., uE.w)) * (.3 + (1. - on) + uE.w * 1.4));
  }
  if (uE.z > .001 && rd.y > 0.) { // the moon goes dark
    vec3 m = normalize(vec3(uMoonWay.x, .34, uMoonWay.y)), r = normalize(cross(vec3(0.,1.,0.), m)), u = cross(m, r); vec2 p = vec2(dot(rd, r), dot(rd, u)); if (dot(rd, m) > 0.) {
      float cut = dot(p, normalize(vec2(.35, 1.))), half1 = cut > 0. ? 1. : -1.; p -= half1 * uE.w * vec2(.9, .28) * .22; float d = length(p) / uE.y, a = atan(p.y, p.x) / 6.2832, ray = net(vec2(a * 2., d * .1 - uB.w * .02)), fine = texture(uNoise, vec2(a * 9., d * .3)).g; bool gone = abs(cut) < uE.w * .055;
      if (d < 1.) c = gone ? c : c * .02; c += (gone ? 0. : 1.) * uE.z * (vec3(1.5,1.35,1.4) * exp(-pow((d - 1.03) * 20., 2.)) + mix(uTint, uTint2, clamp(d - 1., 0., 1.)) * step(1., d) * (exp(-(d - 1.) * 3.4) * 1.1 + exp(-(d - 1.) * 1.1) * pow(ray * .5 + fine * .6, 2.6) * 2.));
      c += uE.w * (1. - uE.w) * 9. * vec3(1.5,1.3,1.5) * exp(-abs(dot(vec2(dot(rd, r), dot(rd, u)), normalize(vec2(.35, 1.)))) * 210.) * uE.z; } }
  return c;
}
vec3 sky(vec3 rd){
  vec3 c = stars(rd) * uA.y; c += (vec3(1.,.42,.13) * exp(-abs(rd.y) * 34.) * 1.1 + vec3(1.,.8,.5) * exp(-abs(rd.y) * 190.)) * uA.z;
  float a = atan(rd.z, rd.x) / 6.2832, m = net(vec2(a * 2., rd.y * .7 + uB.w * .012)) * net(vec2(a * 5. + .3, rd.y * 1.6 - uB.w * .02)); return c + mix(uTint2, uTint, m) * pow(m, 1.7) * uA.w * 1.7;
}
void main(){
  vec3 rd = normalize(vRay), ro = uEye, c;
  if (uPass > .5) { c = burn(ro, rd, 1.) * .55 + vec3(1.,.95,.88) * uD.w; o = vec4(tone(c), 0.); return; }
  c = burn(ro, rd, 0.); float drop = ro.y - uFloor;
  if (rd.y >= -.001 || drop <= 0.) c += sky(rd);
  else { // a black mirror
    vec3 p = ro + rd * (drop / -rd.y), r = vec3(rd.x, -rd.y, rd.z); vec2 q = p.xz - uMid.xz, h = p.xz - uStar.xz; float l = length(q); c += (sky(r) + burn(p, r, 0.)) * (.24 + .5 * pow(1. + rd.y, 4.));
    float rr = length(p.xz - uF.zw), wave = rr - uB.x, thick = .05 + uB.x * .012; c += uB.y * (vec3(1.7,1.3,.7) * exp(-wave * wave / (thick * thick)) + GOLD * smoothstep(-uB.x * .5, 0., wave) * step(wave, 0.) * .16);
    if (uF.y > .001) { float a = atan(q.y, q.x), n = net(q * .055), m = texture(uNoise, q * .13 + .4).g, line = min(abs(n - .5), abs(m - .5) * 1.3), hot = smoothstep(.03, .0, line) * smoothstep(uF.x, uF.x * .72, l + m * 1.4), wide = exp(-line * 26.) * smoothstep(uF.x * 1.1, 0., l); c += uF.y * (vec3(1.9,1.1,.45) * hot + mix(uTint, vec3(1.,.3,.06), .6) * wide * .55); }
    // near the sun's foot and under the fire the floor itself glows
    c += mix(uTint, GOLD, .6) * uC.x * uStar.w * 1.6 / (1. + dot(h, h) * .8) * .16 + vec3(1.,.6,.25) * uD.z * exp(-l / max(uD.y, .1) * 1.4) * .5;
  }
  o = vec4(tone(c) * uA.x, uA.x);
}`;
