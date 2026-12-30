import url from './body3d.bin?url';
import type { Muscle } from './logic';

/** The muscles by the number they have in the file. 0 is everything else, 13 is bone. */
const IDS: (Muscle | null)[] = [null, 'chest', 'shoulders', 'traps', 'back', 'biceps', 'triceps', 'forearms', 'core', 'quads', 'hamstrings', 'glutes', 'calves'];
/** The ones to see from behind. */
const BEHIND: Muscle[] = ['traps', 'back', 'triceps', 'hamstrings', 'glutes', 'calves'];

export interface Look {
  /** How brightly each muscle is lit, from 0 to 1. */
  heat: (m: Muscle) => number;
  /** Shown up, because it is picked or under the pointer. */
  over: Muscle | null;
  /** Which side to show. */
  facing: Muscle | null;
  xray: boolean;
  /** Fills the body out, or slims it, as a rough picture. In kilos. */
  grow: number;
  moving: boolean;
}

const VS = `attribute vec3 p;attribute vec2 k;attribute vec3 n;uniform mat4 m;uniform mat3 q;uniform vec2 h[14];uniform float gr;varying vec3 N,V;varying float a,y,id;varying vec2 e;
void main(){int i=int(k.x+.5);vec3 s=p/32000.;if(k.x>.5&&k.x<12.5)s+=n*gr;for(int j=0;j<14;j++)if(j==i)e=h[j];id=k.x;a=k.y/255.;y=s.y;N=q*n;V=q*s;gl_Position=m*vec4(s,1.);}`;
const FS = `precision highp float;varying vec3 N,V;varying float a,y,id;varying vec2 e;uniform vec3 c1,c2,cw;uniform float mode,sc,t,up;
void main(){if(mode>3.5){gl_FragColor=vec4(floor(id+.5)/255.,0.,0.,1.);return;}
if(up>y)discard;
if(mode<.5&&y>sc)discard;if(mode>1.5&&y<sc)discard;
vec3 n=normalize(N),v=normalize(vec3(0.,0.,3.6)-V);if(dot(n,v)<0.)n=-n;float f=1.-max(dot(n,v),0.);vec3 r=reflect(-v,n);float o=a*a;
float line=exp(-abs(y-sc)*90.);
if(mode>1.5){float w=pow(f,1.8);vec3 k=mix(c1*.55,c2,w)*(.05+.8*w)*(1.-.85*e.x)+cw*vec3(1.,.8,.6)*e.x*(.1+.4*w)+c2*line*1.6;gl_FragColor=vec4(k,0.);return;}
if(mode>.5){float d=max(dot(n,normalize(vec3(.4,.7,.7))),0.);vec3 k=mix(c1*.25,c2,.25+.75*d)*(.25+.75*o)+c2*pow(f,2.)*.5;gl_FragColor=vec4(k,1.);return;}
float L=smoothstep(.45,.95,-r.x)*smoothstep(-.9,.2,r.y+.4),R=smoothstep(.5,.95,r.x),T=smoothstep(.55,.98,r.y);
float strip=smoothstep(.1,.0,abs(r.x+.42))*smoothstep(-.7,.3,r.y)*step(0.,r.z)+.7*smoothstep(.07,.0,abs(r.x-.55))*step(0.,r.z);
float rim=pow(f,2.4);
vec3 env=c1*(L*.8+R*.55)+c2*(T*.35+strip*.34)+mix(c1,c2,f)*rim*1.25;
vec3 dark=c1*.045+env*(.25+.75*o);
float d=max(dot(n,normalize(vec3(-.35,.6,.75))),0.),b=.32+.68*d;float s=pow(max(dot(r,normalize(vec3(-.35,.6,.75))),0.),22.);
vec3 warm=cw*vec3(1.,.72,.55)*b*(.18+.82*o)+vec3(1.,.9,.75)*s*.55*o+cw*rim*.7+c2*R*rim*.4;
vec3 k=mix(dark,warm*(.62+.5*e.x),smoothstep(0.,.75,e.x));
k+=mix(c2,cw,e.x)*e.y*(.16+.7*f)*(.75+.25*sin(t*4.));k+=c2*line*1.4;
gl_FragColor=vec4(k,1.);}`;
const COLOURS = [[0.04, 0.24, 1], [0.45, 0.72, 1], [1, 0.56, 0.16]];

let file: Promise<ArrayBuffer> | undefined;
/** Loaded once, the first time a body is shown. */
const load = () => (file ??= fetch(url).then((r) => { if (!r.ok) throw new Error(String(r.status)); return r.arrayBuffer(); }).catch((e) => { file = undefined; throw e; }));

/** Draws the body on a canvas until it is stopped. Null when this device can't. */
export function draw(c: HTMLCanvasElement, first: Look, on: { ready: () => void; failed: () => void; over: (m: Muscle | null) => void; pick: (m: Muscle | null) => void }) {
  const gl = c.getContext('webgl', { alpha: true, antialias: true, premultipliedAlpha: true });
  if (!gl) return null;
  const g = gl;
  let look = first, ready = false, stopped = false, shown = true, frameId = 0, dirty = true;
  let n = { body: 0, bone: 0, bodyFaces: 0, boneFaces: 0 }, at: number[] = [], u: Record<string, WebGLUniformLocation | null> = {};
  let W = 0, H = 0, yaw = 0.6, pitch = 0, hold = 0, last = 0, scan = 1.05, grow = 0, intro = 0, t = 0, moved = 0;
  let held: { x: number; y: number } | null = null;
  const heat = new Float32Array(13), glow = new Float32Array(13);

  const shader = (kind: number, text: string) => {
    const s = g.createShader(kind)!;
    g.shaderSource(s, text);
    g.compileShader(s);
    return s;
  };
  /** The graphics card takes a moment for this. Asking for the result too early would freeze the page until it's done. */
  async function program() {
    const p = g.createProgram()!;
    g.attachShader(p, shader(g.VERTEX_SHADER, VS));
    g.attachShader(p, shader(g.FRAGMENT_SHADER, FS));
    g.linkProgram(p);
    const quiet = g.getExtension('KHR_parallel_shader_compile');
    if (quiet) while (!stopped && !g.getProgramParameter(p, quiet.COMPLETION_STATUS_KHR)) await new Promise((r) => setTimeout(r, 16));
    return p;
  }
  function prepare(buf: ArrayBuffer, p: WebGLProgram) {
    const d = new Uint32Array(buf, 0, 4);
    n = { body: d[0], bone: d[1], bodyFaces: d[2], boneFaces: d[3] };
    if (!g.getProgramParameter(p, g.LINK_STATUS)) throw new Error(g.getProgramInfoLog(p) ?? 'shader');
    g.useProgram(p);
    u = Object.fromEntries(['m', 'q', 'h', 'gr', 'c1', 'c2', 'cw', 'mode', 'sc', 't', 'up'].map((k) => [k, g.getUniformLocation(p, k)]));
    at = ['p', 'k', 'n'].map((k) => g.getAttribLocation(p, k));
    at.forEach((a) => g.enableVertexAttribArray(a));
    const end = 16 + (n.body + n.bone) * 12;
    g.bindBuffer(g.ARRAY_BUFFER, g.createBuffer());
    g.bufferData(g.ARRAY_BUFFER, new Uint8Array(buf, 16, end - 16), g.STATIC_DRAW);
    g.bindBuffer(g.ELEMENT_ARRAY_BUFFER, g.createBuffer());
    g.bufferData(g.ELEMENT_ARRAY_BUFFER, new Uint8Array(buf, end), g.STATIC_DRAW);
    g.enable(g.DEPTH_TEST);
  }
  function part(bone: boolean) {
    const o = bone ? n.body * 12 : 0;
    g.vertexAttribPointer(at[0], 3, g.SHORT, false, 12, o);
    g.vertexAttribPointer(at[1], 2, g.UNSIGNED_BYTE, false, 12, o + 6);
    g.vertexAttribPointer(at[2], 3, g.BYTE, true, 12, o + 8);
    g.drawElements(g.TRIANGLES, bone ? n.boneFaces : n.bodyFaces, g.UNSIGNED_SHORT, bone ? n.bodyFaces * 2 : 0);
  }
  function view() {
    const cy = Math.cos(yaw), sy = Math.sin(yaw), cx = Math.cos(pitch), sx = Math.sin(pitch), wide = W / H, D = 3.6, F = D / Math.max(1, 0.42 / wide) / 0.94, near = 1, far = 7;
    const q = [cy, sx * sy, -cx * sy, 0, cx, sx, sy, -sx * cy, cx * cy];
    const z = (far + near) / (near - far);
    const m = [0, 1, 2].flatMap((i) => [(F / wide) * q[i * 3], F * q[i * 3 + 1], z * q[i * 3 + 2], -q[i * 3 + 2]]);
    return { q, m: [...m, 0, 0, z * -D + (2 * far * near) / (near - far), D] };
  }
  function paint() {
    g.viewport(0, 0, W, H);
    g.clearColor(0, 0, 0, 0);
    g.clear(g.COLOR_BUFFER_BIT | g.DEPTH_BUFFER_BIT);
    g.disable(g.BLEND);
    g.depthMask(true);
    if (scan < 0.9) { g.uniform1f(u.mode, 1); part(true); }
    if (scan > -0.9) { g.uniform1f(u.mode, 0); part(false); }
    if (scan < 0.9) {
      g.enable(g.BLEND);
      g.blendFunc(g.ONE, g.ONE);
      g.depthMask(false);
      g.uniform1f(u.mode, 2);
      part(false);
      g.depthMask(true);
    }
  }
  function frame(now: number) {
    frameId = 0;
    if (stopped || !ready || !shown || document.hidden) return void (last = 0);
    next();
    const sharp = Math.min(devicePixelRatio || 1, 1.75), w = Math.floor(c.clientWidth * sharp), h = Math.floor(c.clientHeight * sharp);
    if (!w || !h) return;
    if (w !== W || h !== H) { c.width = W = w; c.height = H = h; dirty = true; }
    // Without motion there is nothing to draw until something changes.
    if (!look.moving && !dirty && !held) return;
    dirty = false;
    const dt = last ? Math.min(0.05, (now - last) / 1000) : 0;
    last = now;
    if (look.moving) t += dt;
    const ease = (k: number) => (look.moving ? Math.min(1, dt * k) : 1);
    if (!held && (hold -= dt) < 0) {
      const to = (look.facing && BEHIND.includes(look.facing) ? Math.PI : 0) + (look.moving ? 0.42 * Math.sin(t * 0.45) : 0.3);
      let d = (to - yaw) % (2 * Math.PI);
      if (d > Math.PI) d -= 2 * Math.PI;
      if (d < -Math.PI) d += 2 * Math.PI;
      yaw += d * ease(2.6);
      pitch -= pitch * ease(2.6);
    }
    const lit = new Float32Array(28);
    for (let i = 1; i < 13; i++) {
      const m = IDS[i]!;
      heat[i] += (look.heat(m) - heat[i]) * ease(5);
      glow[i] += ((look.over === m ? 1 : 0) - glow[i]) * ease(8);
      lit[i * 2] = heat[i];
      lit[i * 2 + 1] = glow[i];
    }
    scan += ((look.xray ? -1 : 1.05) - scan) * ease(2.4);
    intro = look.moving ? Math.min(1, intro + dt / 1.1) : 1;
    // The file is in metres, so a kilo is about a millimetre all over.
    grow += (Math.max(-12, Math.min(16, look.grow)) * 0.0011 - grow) * ease(6);
    const v = view();
    g.uniformMatrix4fv(u.m, false, v.m);
    g.uniformMatrix3fv(u.q, false, v.q);
    g.uniform2fv(u.h, lit);
    g.uniform1f(u.gr, grow);
    g.uniform3fv(u.c1, COLOURS[0]);
    g.uniform3fv(u.c2, COLOURS[1]);
    g.uniform3fv(u.cw, COLOURS[2]);
    g.uniform1f(u.sc, scan);
    g.uniform1f(u.t, t);
    g.uniform1f(u.up, 0.9 - 1.9 * (1 - (1 - intro) ** 3));
    paint();
  }
  const next = () => { if (!frameId && !stopped) frameId = requestAnimationFrame(frame); };

  /** Which muscle is under a point: draws each one in its own colour, one pixel big, and reads it back. */
  function muscleAt(e: PointerEvent): Muscle | null {
    if (!ready || !W) return null;
    const b = c.getBoundingClientRect(), x = Math.floor(((e.clientX - b.left) / b.width) * W), y = H - 1 - Math.floor(((e.clientY - b.top) / b.height) * H);
    g.disable(g.BLEND);
    g.enable(g.SCISSOR_TEST);
    g.scissor(x, y, 1, 1);
    g.viewport(0, 0, W, H);
    g.clearColor(0, 0, 0, 0);
    g.clear(g.COLOR_BUFFER_BIT | g.DEPTH_BUFFER_BIT);
    g.uniform1f(u.mode, 4);
    part(false);
    const o = new Uint8Array(4);
    g.readPixels(x, y, 1, 1, g.RGBA, g.UNSIGNED_BYTE, o);
    g.disable(g.SCISSOR_TEST);
    paint();
    return IDS[o[0]] ?? null;
  }
  c.onpointerdown = (e) => { held = { x: e.clientX, y: e.clientY }; moved = 0; c.setPointerCapture(e.pointerId); };
  c.onpointermove = (e) => {
    if (!held) { if (e.pointerType === 'mouse') on.over(muscleAt(e)); return; }
    const dx = e.clientX - held.x, dy = e.clientY - held.y;
    moved += Math.abs(dx) + Math.abs(dy);
    yaw += dx * 0.009;
    if (e.pointerType === 'mouse') pitch = Math.max(-0.5, Math.min(0.5, pitch + dy * 0.005));
    held = { x: e.clientX, y: e.clientY };
  };
  c.onpointerup = (e) => { if (held && moved < 6) on.pick(muscleAt(e)); held = null; hold = 4; dirty = true; };
  c.onpointercancel = () => { held = null; hold = 2; };
  c.onpointerleave = () => on.over(null);
  c.addEventListener('webglcontextlost', on.failed);

  // Nothing is drawn while it is out of sight.
  const eye = new IntersectionObserver(([e]) => { shown = e.isIntersecting; next(); });
  eye.observe(c);
  const wake = () => next();
  document.addEventListener('visibilitychange', wake);
  Promise.all([load(), program()]).then(([buf, p]) => {
    if (stopped) return;
    prepare(buf, p);
    ready = true;
    on.ready();
    next();
  }).catch(() => { if (!stopped) on.failed(); });

  return {
    set(l: Look) { look = l; dirty = true; next(); },
    stop() {
      stopped = true;
      cancelAnimationFrame(frameId);
      eye.disconnect();
      document.removeEventListener('visibilitychange', wake);
      c.removeEventListener('webglcontextlost', on.failed);
      g.getExtension('WEBGL_lose_context')?.loseContext();
    },
  };
}
