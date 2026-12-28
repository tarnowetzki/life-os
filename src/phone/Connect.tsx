import { useState } from 'react';
import { message } from '../core/store';
import { connect } from './backend';
import { Camera, Corners, fromPhoto, type Look } from './camera';
import { readKey } from './drive';

/** Finds the laptop's code in a picture. */
const square: Look = async (picture) => {
  const { default: jsQR } = await import('jsqr');
  return jsQR(picture.data, picture.width, picture.height)?.data || null;
};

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
    const text = await fromPhoto(file, square).catch(() => null);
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
      {camera ? <Camera look={square} fits={(t) => !!readKey(t)} other='That is another code. Scan the second one, called "The key for your phone".' found={(t) => void found(t)} failed={(t) => { setCamera(false); setProblem(t); }} /> : <div className="finder"><Corners /></div>}
      {problem && <p className="notice" role="alert">{problem}</p>}
      <p className="muted">Your entries go straight between this phone and your own Google Drive. It also works without internet, and catches up later.</p>
      <button className="primary" disabled={busy || camera} onClick={() => { setProblem(''); setCamera(true); }}>{busy ? 'Connecting' : camera ? 'Point it at the code' : 'Scan the code'}</button>
      {!busy && <label className="link photo">Take a photo of it instead<input type="file" accept="image/*" onChange={(e) => { void photo(e.target.files?.[0]); e.target.value = ''; }} /></label>}
      {back && <button className="link" onClick={back}>Back</button>}
    </main>
  );
}
