export const SATELLITES = 5;

export const VERTEX = `attribute vec2 a;void main(){gl_Position=vec4(a,0.,1.);}`;

// Screen space: the centre of the viewport is 0,0, y points up, 1 is the shorter viewport side.
// Body space: the Blob rests at 0,0,0 with a radius of about .8, z points at the viewer. `uInv` leads from screen to body.
// Rays run straight into the screen, so the solid stays where the page put it and never distorts at the sides.
export const FRAGMENT = `
precision highp float;
uniform vec2 uRes, uPos, uLean;
uniform mat2 uInv;
uniform vec4 uSat[${SATELLITES}];
uniform vec3 uCore, uMid, uEdge;
uniform vec4 uAmbient;
uniform float uTime, uWarp, uUnit, uLight, uPulse, uRipple, uRippleTime, uDark, uPresence;
vec3 drop0, drop1, drop2, drop3, drop4;

float hash(vec2 p){ p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
float melt(float a, float b, float k){ float h = max(k - abs(a - b), 0.) / k; return min(a, b) - h * h * k * .25; }

float solid(vec3 p){
  // The side facing the cursor reaches further than the other.
  p.xy -= uLean * (.25 + .75 * smoothstep(-.6, 1.6, dot(p.xy, uLean) / (length(uLean) + .001)));
  float t = uTime;
  float wave = sin(p.x * 2.3 + t * .61) * sin(p.y * 2.0 - t * .47) + sin(p.z * 2.6 + t * .39 + p.x * 1.4) * .6 + sin(p.y * 3.4 + p.z * 1.7 - t * .53) * .35;
  float d = length(p) - .8 - uWarp * .55 * wave;
  d -= uRipple * .028 * sin(length(p.xy - vec2(0., .2)) * 11. - uRippleTime);
  d = melt(d, length(p - drop0) - uSat[0].w * uUnit, .42);
  d = melt(d, length(p - drop1) - uSat[1].w * uUnit, .42);
  d = melt(d, length(p - drop2) - uSat[2].w * uUnit, .42);
  d = melt(d, length(p - drop3) - uSat[3].w * uUnit, .42);
  return melt(d, length(p - drop4) - uSat[4].w * uUnit, .42);
}
vec3 place(vec4 s){ return vec3(uInv * (s.xy - uPos), s.z * uUnit); }

void main(){
  float side = min(uRes.x, uRes.y);
  vec2 p = (gl_FragCoord.xy - .5 * uRes) / side;
  vec2 q = uInv * (p - uPos);
  drop0 = place(uSat[0]); drop1 = place(uSat[1]); drop2 = place(uSat[2]); drop3 = place(uSat[3]); drop4 = place(uSat[4]);

  float z = 1.9, near = 1e3, at = z, d;
  for (int i = 0; i < 64; i++) {
    d = solid(vec3(q, z));
    if (d < near) { near = d; at = z; }
    if (d < .002 || z < -1.9) break;
    z -= max(d * .82, .014); // rays grazing a drop still get past it
  }
  float pixel = uUnit / side;
  float body = 1. - smoothstep(0., 1.6 * pixel + .003, near - .002);

  vec3 c = uMid;
  float shine = 0.;
  if (body > 0.) {
    vec3 s = vec3(q, at);
    vec2 e = vec2(1., -1.) * .006;
    vec3 n = e.xyy * solid(s + e.xyy) + e.yyx * solid(s + e.yyx) + e.yxy * solid(s + e.yxy) + e.xxx * solid(s + e.xxx);
    n = normalize(vec3(n.xy * uInv, n.z * uUnit));
    vec3 lamp = normalize(vec3(vec2(-.62, .98) + uLean * 2.2, .62));
    float lit = .5 + .5 * dot(n, lamp), rim = pow(1. - clamp(n.z, 0., 1.), 2.6);
    // Light runs through it: the shaded side stays coloured, never grey.
    c = mix(uCore * mix(.5, .3, uDark), uCore, smoothstep(.02, .66, lit));
    c = mix(c, mix(uMid, uEdge, .5), smoothstep(.55, 1., lit) * .85);
    // The floor throws colour back from below.
    c += uEdge * pow(clamp(dot(n, normalize(vec3(.45, -.8, .1))), 0., 1.), 2.) * .34;
    c = mix(c, mix(uEdge, vec3(1.), .3), rim * mix(.4, .55, uDark));
    // A lamp and a long window, mirrored in the skin.
    float spot = clamp(dot(n, normalize(lamp + vec3(0., 0., 1.))), 0., 1.);
    vec3 r = reflect(vec3(0., 0., -1.), n);
    float window = smoothstep(.5, .72, r.y) * (1. - smoothstep(.86, .97, r.y)) * smoothstep(-.75, -.35, r.x) * (1. - smoothstep(.15, .5, r.x));
    shine = clamp(pow(spot, 90.) * .85 + pow(spot, 14.) * .2 + window * .2, 0., 1.) * mix(1., .8, uDark);
    c = mix(c, vec3(1.), shine);
    c = mix(c, vec3(1.), clamp(uPulse, 0., 1.) * .14);
  }

  // What the solid gives off, following its outline, and more of it below where it falls on the page.
  float off = max(near, 0.), under = smoothstep(.6, -1.4, q.y);
  float halo = (exp(-off * 3.2) * mix(.42, .5, uDark) + exp(-off * 1.1) * mix(.1, .16, uDark)) * (.55 + .6 * under) * (1. + uPulse);
  halo = min(halo, .85);
  float seen = body * mix(uLight, min(1., uLight * 1.25), shine); // a reflection stays bright on a faint body
  float a = seen + halo * (1. - body) * uLight;
  vec3 air = mix(uMid, uCore, .5 * under);
  vec3 rgb = c * seen + air * halo * (1. - body) * uLight;

  // Barely there light far from the body, so the rest of the room is not dead.
  vec2 g = p - uAmbient.xy, h = p - uAmbient.zw;
  float e1 = exp(-3.2 * dot(g, g)), e2 = exp(-4.5 * dot(h, h));
  float far = (e1 + e2 * .8) * uPresence * mix(.055, .1, uDark);
  rgb += (uMid * e1 + uEdge * e2 * .8) / (e1 + e2 * .8 + 1e-5) * far * (1. - a);
  a += far * (1. - a);

  // Rounds up or down at random, which hides banding and leaves empty pixels empty.
  gl_FragColor = vec4(rgb, a) + (hash(gl_FragCoord.xy + fract(uTime) * 61.) - .5) / 255.;
}`;
