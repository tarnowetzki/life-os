import { useEffect, useRef, useState } from 'react';
import { message } from '../core/store';
import { connect } from './backend';
import { readKey } from './drive';

/** On an iPhone, the app on the Home Screen and the page in Safari don't share anything. */
const inBrowser = () => /iPhone|iPad/.test(navigator.userAgent) && !matchMedia('(display-mode: standalone)').matches && !(navigator as { standalone?: boolean }).standalone;

export function Connect({ gone, back, done }: { gone: boolean; back?: () => void; done: () => void }) {
  const [here, setHere] = useState(!inBrowser());
  const [camera, setCamera] = useState(false);
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState('');

  const found = async (text: string) => {
    setCamera(false);
    setBusy(true);
    setProblem('');
    try {
      await connect(text);
      done();
    } catch (e) {
      setProblem(message(e));
      setBusy(false);
    }
  };
  const photo = async (file?: File) => {
    if (!file) return;
    setProblem('');
    const text = await fromPhoto(file).catch(() => null);
    if (text) void found(text);
    else setProblem('There was no code to read in that photo. Fill the picture with the code and keep it sharp.');
  };

  if (!here) {
    return (
      <main className="connect">
        <h1>Put Life OS on your Home Screen</h1>
        <ol className="how">
          <li>Tap the Share button, the square with an arrow. In Safari it can be behind the three dots, in Chrome it is in the address bar.</li>
          <li>Scroll down, choose Add to Home Screen, then Add.</li>
          <li>Open Life OS from your Home Screen to go on.</li>
        </ol>
        <button className="link" onClick={() => setHere(true)}>Use it in the browser instead</button>
      </main>
    );
  }
  return (
    <main className="connect">
      <h1>Connect to your Life OS</h1>
      {gone && <p className="notice">This phone was removed from syncing on your laptop. Scan the code again to go on.</p>}
      <p>On your laptop, open Life OS, go to Settings and choose Add a phone. Then scan the second code it shows.</p>
      {camera ? <Camera found={(t) => void found(t)} failed={(t) => { setCamera(false); setProblem(t); }} /> : <div className="finder"><Corners /></div>}
      {problem && <p className="notice" role="alert">{problem}</p>}
      <p className="muted">Your entries go straight between this phone and your own Google Drive. It also works without internet, and catches up later.</p>
      <button className="primary" disabled={busy || camera} onClick={() => { setProblem(''); setCamera(true); }}>{busy ? 'Connecting' : camera ? 'Point it at the code' : 'Scan the code'}</button>
      {!busy && <label className="link photo">Take a photo of it instead<input type="file" accept="image/*" onChange={(e) => { void photo(e.target.files?.[0]); e.target.value = ''; }} /></label>}
      {back && <button className="link" onClick={back}>Back</button>}
    </main>
  );
}

const Corners = () => (
  <svg viewBox="0 0 200 200" fill="none" stroke="#7fe3d1" strokeWidth="5" strokeLinecap="round" aria-hidden="true"><path d="M4 50V4H50M150 4H196V50M196 150V196H150M50 196H4V150" /></svg>
);

/** Finds a code in a picture, made small enough to be quick. */
async function look(picture: CanvasImageSource, width: number, height: number, canvas: HTMLCanvasElement, most: number): Promise<string | null> {
  const { default: jsQR } = await import('jsqr');
  const small = Math.min(1, most / Math.max(width, height));
  canvas.width = Math.round(width * small);
  canvas.height = Math.round(height * small);
  const c = canvas.getContext('2d', { willReadFrequently: true })!;
  c.drawImage(picture, 0, 0, canvas.width, canvas.height);
  return jsQR(c.getImageData(0, 0, canvas.width, canvas.height).data, canvas.width, canvas.height)?.data || null;
}

async function fromPhoto(file: File): Promise<string | null> {
  const picture = await createImageBitmap(file);
  const canvas = document.createElement('canvas');
  // A photo of a screen can have stripes in it, which go away at some sizes.
  for (const most of [900, 1400, 600]) {
    const text = await look(picture, picture.width, picture.height, canvas, most);
    if (text) return text;
  }
  return null;
}

function Camera({ found, failed }: { found: (text: string) => void; failed: (text: string) => void }) {
  const video = useRef<HTMLVideoElement>(null);
  const [other, setOther] = useState(false);
  useEffect(() => {
    let on = true;
    let stream: MediaStream | undefined;
    const canvas = document.createElement('canvas');
    void (async () => {
      try {
        if (!navigator.mediaDevices) throw new Error();
        stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: 'environment', width: { ideal: 1280 }, height: { ideal: 1280 } } });
        const v = video.current;
        if (!on || !v) return stream.getTracks().forEach((t) => t.stop());
        v.srcObject = stream;
        await v.play();
        while (on) {
          const text = v.videoWidth ? await look(v, v.videoWidth, v.videoHeight, canvas, 900) : null;
          if (!on) return;
          if (text && readKey(text)) return found(text);
          if (text) setOther(true);
          await new Promise((r) => setTimeout(r, 120));
        }
      } catch {
        if (on) failed('Life OS could not use the camera. Allow it when your phone asks, or take a photo of the code instead.');
      }
    })();
    return () => {
      on = false;
      stream?.getTracks().forEach((t) => t.stop());
    };
    // It starts once and stops when it goes away.
  }, []);
  return (
    <>
      <div className="finder"><video ref={video} playsInline muted /><Corners /></div>
      {other && <p className="notice">That is another code. Scan the second one, called "The key for your phone".</p>}
    </>
  );
}
