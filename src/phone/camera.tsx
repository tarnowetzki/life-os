import { useEffect, useRef, useState } from 'react';

/** Reads a code from a picture. */
export type Look = (picture: ImageData) => Promise<string | null>;

export const Corners = () => (
  <svg viewBox="0 0 200 200" fill="none" stroke="#7fe3d1" strokeWidth="5" strokeLinecap="round" aria-hidden="true"><path d="M4 50V4H50M150 4H196V50M196 150V196H150M50 196H4V150" /></svg>
);

/** Makes a picture small enough to be quick. */
function small(picture: CanvasImageSource, width: number, height: number, canvas: HTMLCanvasElement, most: number): ImageData {
  const by = Math.min(1, most / Math.max(width, height));
  canvas.width = Math.round(width * by);
  canvas.height = Math.round(height * by);
  const c = canvas.getContext('2d', { willReadFrequently: true })!;
  c.drawImage(picture, 0, 0, canvas.width, canvas.height);
  return c.getImageData(0, 0, canvas.width, canvas.height);
}

export async function fromPhoto(file: File, look: Look): Promise<string | null> {
  const picture = await createImageBitmap(file);
  const canvas = document.createElement('canvas');
  // A photo of a screen can have stripes in it, which go away at some sizes.
  for (const most of [900, 1400, 600]) {
    const text = await look(small(picture, picture.width, picture.height, canvas, most));
    if (text) return text;
  }
  return null;
}

/** Looks through the camera until it sees a code that fits. */
export function Camera({ look, fits, other, most = 900, found, failed }: { look: Look; fits: (text: string) => boolean; other?: string; most?: number; found: (text: string) => void; failed: (text: string) => void }) {
  const video = useRef<HTMLVideoElement>(null);
  const [wrong, setWrong] = useState(false);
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
          const text = v.videoWidth ? await look(small(v, v.videoWidth, v.videoHeight, canvas, most)) : null;
          if (!on) return;
          if (text && fits(text)) return found(text);
          if (text) setWrong(true);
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
      {wrong && other && <p className="notice">{other}</p>}
    </>
  );
}
