import { useEffect, useState } from 'react';
import { backend, type Code } from '../core/backend';
import { daySteps } from '../core/body';
import { addDays, today } from '../core/dates';
import { settings } from '../core/settings';
import { importSteps, refreshSteps, steps } from '../core/steps';
import { message } from '../core/store';
import { sync } from '../core/sync';
import { Dialog, Panel, Tick } from '../ui/parts';
import { when } from './Sync';

const n = (v: number) => v.toLocaleString('en-GB');

export function StepsPanel() {
  const [open, setOpen] = useState(false);
  const v = steps.view;
  const yesterday = daySteps(addDays(today(), -1));
  return (
    <Panel title="iPhone steps">
      {yesterday && <div className="row"><span className="big">{n(yesterday.steps)}</span><small>steps<br />yesterday</small></div>}
      {!settings.kept('stats') ? <p className="muted">Body stats is not kept on this computer, so steps aren't either.</p>
        : v.on ? <p className="muted">{v.last ? `Last file came in ${when(v.last)}.` : 'No file yet.'}</p>
          : yesterday ? <p className="muted">{sync.view.on ? 'They come in through another of your computers. Only one needs to be set up.' : 'New steps come in again once you sign in under Sync.'}</p>
            : <><p>Your iPhone can send your steps and the energy you use by moving here every day.</p><p className="muted small">{sync.view.on ? 'They travel through your Google Drive. Takes about ten minutes to set up.' : 'They travel through your Google Drive, so sign in under Sync first.'}</p></>}
      {settings.kept('stats') && sync.view.on && <div className="panel-foot"><button className="quiet" onClick={() => setOpen(true)}>{v.on ? 'Set up again' : 'Set up'}</button></div>}
      {open && <Setup close={() => setOpen(false)} />}
    </Panel>
  );
}

function Setup({ close }: { close: () => void }) {
  const [step, setStep] = useState(0);
  const next = () => setStep(step + 1);
  const back = <button className="quiet" onClick={() => setStep(step - 1)}>Back</button>;
  return (
    <Dialog title="Bring in your iPhone steps" big onClose={close}>
      <p className="muted">Step {step + 1} of 4</p>
      {step === 0 && (
        <>
          <h2>Collect your steps on the iPhone</h2>
          <ol className="how">
            <li>In the Shortcuts app, tap + and name it "Life OS steps".</li>
            <li>Add Find Health Samples: Type is Steps, Start Date is in the last 8 days, Group By Day, Fill Missing off.</li>
            <li>Add Repeat with Each. Inside it, add Text with the word steps, the Repeat Item's Start Date in the custom format yyyy-MM-dd, and the Repeat Item's Value, with a space between them.</li>
            <li>Do the same below it with Active Energy, and the word kcal instead of steps.</li>
            <li>Add Text with both Repeat Results, each on its own line.</li>
          </ol>
          <div className="form-foot"><button className="primary" onClick={next}>Next</button><button className="quiet" onClick={close}>Cancel</button></div>
        </>
      )}
      {step === 1 && <Codes next={next} back={back} />}
      {step === 2 && <Try next={next} back={back} />}
      {step === 3 && (
        <>
          <h2>Let it run by itself</h2>
          <ol className="how">
            <li>In Shortcuts, open Automation, add a new one and choose App.</li>
            <li>Pick an app you open every day, such as Messages, and choose Is Opened.</li>
            <li>Choose Run Immediately, then pick the Life OS steps shortcut.</li>
          </ol>
          <p className="muted small">It starts with an app because an iPhone hides health data while it is locked. Every run sends the last days again, so a missed day fills itself in.</p>
          <div className="form-foot"><button className="primary" onClick={close}>Done</button>{back}</div>
        </>
      )}
    </Dialog>
  );
}

function Codes({ next, back }: { next: () => void; back: React.ReactNode }) {
  const [codes, setCodes] = useState<{ key: Code; address: Code } | null>(null);
  const [shown, setShown] = useState<'key' | 'address' | null>(null);
  const [problem, setProblem] = useState('');
  const show = async (which: 'key' | 'address') => {
    setProblem('');
    try {
      if (!codes) {
        setCodes(await backend.stepsCodes());
        await refreshSteps();
      }
      setShown(which);
    } catch (e) {
      setProblem(message(e));
    }
  };
  const code = shown && codes?.[shown];
  return (
    <>
      <h2>Bring two codes to your iPhone</h2>
      <p>Make a second, small shortcut with only Scan QR or Barcode and then Copy to Clipboard. Run it for each code, and paste the result into Life OS steps as described.</p>
      <ol className="how">
        <li><span>The key: add a new Text at the bottom of Life OS steps and paste it there. <button className="link" onClick={() => void show('key')}>Show the key</button></span></li>
        <li><span>The address: add Get Contents of URL at the very bottom and paste it there as the URL. <button className="link" onClick={() => void show('address')}>Show the address</button></span></li>
      </ol>
      {code && (
        <figure className="code">
          <svg viewBox={`-4 -4 ${code.size + 8} ${code.size + 8}`} shapeRendering="crispEdges" role="img" aria-label={shown === 'key' ? 'Code with the key' : 'Code with the address'}><path d={code.path} /></svg>
          <figcaption>{shown === 'key' ? 'The key' : 'The address'}</figcaption>
        </figure>
      )}
      {problem && <div className="notice" role="status"><p>{problem}</p></div>}
      <p className="muted small">The key can read and change your Life OS entries, but nothing else in your Google Drive. Never share it, a picture of it, or the Life OS steps shortcut.</p>
      <div className="form-foot"><button className="primary" onClick={next}>Next</button>{back}</div>
    </>
  );
}

function Try({ next, back }: { next: () => void; back: React.ReactNode }) {
  const [saved, setSaved] = useState(false);
  const [problem, setProblem] = useState('');
  useEffect(() => {
    if (saved) return;
    let stop = false;
    const loop = async () => {
      while (!stop) {
        try {
          const result = await importSteps();
          setProblem(result === 'unclear' ? "Something arrived, but Life OS can't read all of it. Check the Text parts of the shortcut, then run it again." : '');
          if (result === 'saved') {
            await refreshSteps();
            setSaved(true);
            return;
          }
        } catch (e) {
          setProblem(message(e));
        }
        await new Promise((r) => setTimeout(r, 3000));
      }
    };
    void loop();
    return () => { stop = true; };
  }, [saved]);
  const yesterday = daySteps(addDays(today(), -1));
  return (
    <>
      <h2>Send them and try it</h2>
      <ol className="how">
        <li>Between the key and the address, add another Get Contents of URL with https://oauth2.googleapis.com/token as the URL. Method is POST, Request Body is File, and the file is the Text with the key.</li>
        <li>Below it, add Get Dictionary Value and ask for access_token.</li>
        <li>In the last block, the one with the address, set Method to PATCH. Add a header called Authorization with the word Bearer, a space, and the Dictionary Value.</li>
        <li>Set its Request Body to File, and choose the Text with your steps.</li>
        <li>Press play and allow everything it asks for.</li>
      </ol>
      {saved
        ? <div className="row"><Tick on /><div className="grow"><b>It works. Your steps came in.</b>{yesterday && <small>Yesterday: {n(yesterday.steps)} steps and {n(yesterday.kcal)} kcal from moving</small>}</div></div>
        : <div className="row" role="status"><span className="light busy" /><p>Waiting for your steps…</p></div>}
      {problem && <div className="notice" role="status"><p>{problem}</p></div>}
      <div className="form-foot"><button className="primary" disabled={!saved} onClick={next}>Next</button>{back}</div>
    </>
  );
}
