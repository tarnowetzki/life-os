import { useEffect, useRef } from 'react';

const VS = 'attribute vec2 a;void main(){gl_Position=vec4(a,0.,1.);}';
const FS = `precision highp float;uniform vec2 r;uniform float t,f;uniform vec3 c[4];
float h(vec2 p){p=fract(p*vec2(123.34,456.21));p+=dot(p,p+45.32);return fract(p.x*p.y);}
float n(vec2 p){vec2 i=floor(p),u=fract(p);u=u*u*u*(u*(u*6.-15.)+10.);return mix(mix(h(i),h(i+vec2(1,0)),u.x),mix(h(i+vec2(0,1)),h(i+vec2(1,1)),u.x),u.y);}
float b(vec2 p){float v=0.,a=.55;for(int i=0;i<4;i++){v+=a*n(p);p=mat2(1.6,1.2,-1.2,1.6)*p*.92+7.;a*=.42;}return v;}
void main(){vec2 u=gl_FragCoord.xy/r,p=vec2(u.x*max(r.x/r.y,.8),u.y)*1.5;float s=t*.05;
vec2 q=vec2(b(p+vec2(s,-s*.7)),b(p+vec2(4.2-s*.6,1.3+s)));float v=b(p+2.6*q+vec2(-s*.5,s*.3));
float fold=pow(1.-abs(2.*fract(v*1.7+q.x*.6)-1.),5.);float body=smoothstep(.3,.8,v);
vec3 k=mix(c[0],c[1],body*(.62+.38*f));k+=c[2]*fold*body*(.24+.3*f);
float e=.2+.05*f+.13*(q.y-.5)+.05*sin(p.x*2.+s*3.);float w=smoothstep(e+.13,e-.05,u.y);
vec3 g=c[3]*(.12+.95*smoothstep(.35,.8,b(p*1.2+q*1.6+9.)));k=mix(k,g*.75,w);k+=c[3]*.35*exp(-pow((u.y-e-.02)*16.,2.));
k*=.82+.18*u.y;k+=(h(gl_FragCoord.xy+fract(t))-.5)/200.;gl_FragColor=vec4(k,1.);}`;
/** Ground, smoke, its bright folds, and the warm band below. */
const COLOURS = [0.004, 0.012, 0.045, 0.01, 0.16, 0.95, 0.18, 0.5, 1, 0.72, 0.26, 0.04];

/** The slow smoke behind every page. Small on purpose, since it is blurry anyway. Without WebGL the colours in the styles stay. */
export function Sky({ moving, bright = false }: { moving: boolean; bright?: boolean }) {
  const ref = useRef<HTMLCanvasElement>(null);
  const move = useRef(moving);
  const wake = useRef(() => {});
  const deep = useRef(bright);
  move.current = moving;
  deep.current = bright;
  useEffect(() => {
    const c = ref.current!, g = c.getContext('webgl', { alpha: false, antialias: false, powerPreference: 'low-power' });
    if (!g) return;
    const shader = (kind: number, text: string) => { const s = g.createShader(kind)!; g.shaderSource(s, text); g.compileShader(s); return s; };
    const p = g.createProgram()!;
    g.attachShader(p, shader(g.VERTEX_SHADER, VS));
    g.attachShader(p, shader(g.FRAGMENT_SHADER, FS));
    g.linkProgram(p);
    if (!g.getProgramParameter(p, g.LINK_STATUS)) return;
    g.useProgram(p);
    g.bindBuffer(g.ARRAY_BUFFER, g.createBuffer());
    g.bufferData(g.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), g.STATIC_DRAW);
    const a = g.getAttribLocation(p, 'a');
    g.enableVertexAttribArray(a);
    g.vertexAttribPointer(a, 2, g.FLOAT, false, 0, 0);
    g.uniform3fv(g.getUniformLocation(p, 'c'), COLOURS);
    const at = { r: g.getUniformLocation(p, 'r'), t: g.getUniformLocation(p, 't'), f: g.getUniformLocation(p, 'f') };
    const still = matchMedia('(prefers-reduced-motion: reduce)');
    let clock = 20, last = 0, id = 0, f = 0;
    const paint = () => { g.uniform2f(at.r, c.width, c.height); g.uniform1f(at.t, clock); g.uniform1f(at.f, f); g.drawArrays(g.TRIANGLES, 0, 3); };
    const frame = (now: number) => {
      id = 0;
      if (!move.current || still.matches || document.hidden) {
        last = 0;
        f = deep.current ? 1 : 0;
        return paint();
      }
      id = requestAnimationFrame(frame);
      // It moves so slowly that 30 pictures a second are plenty.
      if (last && now - last < 30) return;
      clock += last ? Math.min(0.1, (now - last) / 1000) : 0;
      f += ((deep.current ? 1 : 0) - f) * 0.07;
      last = now;
      paint();
    };
    const go = () => { if (!id) id = requestAnimationFrame(frame); };
    const size = () => {
      const k = Math.min(0.6, 760 / innerWidth);
      c.width = Math.max(2, Math.floor(innerWidth * k));
      c.height = Math.max(2, Math.floor(innerHeight * k));
      g.viewport(0, 0, c.width, c.height);
      paint();
    };
    wake.current = go;
    size();
    c.classList.add('on');
    go();
    const lost = () => c.classList.remove('on');
    window.addEventListener('resize', size);
    document.addEventListener('visibilitychange', go);
    still.addEventListener('change', go);
    c.addEventListener('webglcontextlost', lost);
    return () => {
      cancelAnimationFrame(id);
      window.removeEventListener('resize', size);
      document.removeEventListener('visibilitychange', go);
      still.removeEventListener('change', go);
      c.removeEventListener('webglcontextlost', lost);
    };
  }, []);
  useEffect(() => wake.current(), [moving, bright]);
  return <canvas ref={ref} className="sky" aria-hidden="true" />;
}
