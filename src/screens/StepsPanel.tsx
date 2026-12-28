import { useEffect, useState, type ReactNode } from 'react';
import { backend, type Code } from '../core/backend';
import { addDays, today, when } from '../core/dates';
import { settings } from '../core/settings';
import { daySteps, importSteps, refreshSteps, steps } from '../core/steps';
import { message } from '../core/store';
import { sync } from '../core/sync';
import { Dialog, Panel, Tick } from '../ui/parts';

const n = (v: number) => v.toLocaleString('en-GB');

export function StepsPanel() {
  const [open, setOpen] = useState(false);
  const v = steps.view;
  const yesterday = daySteps(addDays(today(), -1));
  return (
    <Panel title="iPhone steps">
      {yesterday && <div className="row"><span className="big">{n(yesterday.steps)}</span><small>steps<br />yesterday</small></div>}
      {!settings.moduleOn('steps') ? <p className="muted">Steps is switched off, so nothing new comes in.</p>
        : v.on ? <p className="muted">{v.last ? `Last file came in ${when(v.last)}.` : 'No file yet.'}</p>
          : yesterday ? <p className="muted">{sync.view.on ? 'They come in through another of your computers. Only one needs to be set up.' : 'New steps come in again once you sign in under Sync.'}</p>
            : <><p>Your iPhone can send your steps and the energy you use by moving here every day.</p><p className="muted small">{sync.view.on ? 'They travel through your Google Drive. Takes about five minutes to set up.' : 'They travel through your Google Drive, so sign in under Sync first.'}</p></>}
      {settings.moduleOn('steps') && sync.view.on && <div className="panel-foot"><button className="quiet" onClick={() => setOpen(true)}>{v.on ? 'Set up again' : 'Set up'}</button></div>}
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
      {step === 0 && <Shortcut next={next} close={close} />}
      {step === 1 && <Codes next={next} back={back} />}
      {step === 2 && <Try next={next} back={back} />}
      {step === 3 && (
        <>
          <h2>Let it run by itself</h2>
          <ol className="how">
            <li>In the Shortcuts app, open Automation, add a new one and choose App.</li>
            <li>Pick an app you open every day, such as Messages, and choose Is Opened.</li>
            <li>Choose Run Immediately, then pick the Life OS shortcut.</li>
          </ol>
          <p className="muted small">It starts with an app because an iPhone hides health data while it is locked. Every run sends the last days again, so a missed day fills itself in.</p>
          <div className="form-foot"><button className="primary" onClick={close}>Done</button>{back}</div>
        </>
      )}
    </Dialog>
  );
}

const Square = ({ code, name }: { code: Code; name: string }) => (
  <figure className="code">
    <svg viewBox={`-4 -4 ${code.size + 8} ${code.size + 8}`} shapeRendering="crispEdges" role="img" aria-label={`Code: ${name}`}><path d={code.path} /></svg>
    <figcaption>{name}</figcaption>
  </figure>
);

function Shortcut({ next, close }: { next: () => void; close: () => void }) {
  const [code, setCode] = useState<Code | null>(null);
  const [problem, setProblem] = useState('');
  useEffect(() => { backend.stepsShortcut().then(setCode, (e) => setProblem(message(e))); }, []);
  return (
    <>
      <h2>Add the shortcut to your iPhone</h2>
      <p>Scan this with your iPhone's camera, open the file it downloads and tap Add Shortcut.</p>
      {code && <Square code={code} name="The Life OS shortcut" />}
      {problem && <div className="notice" role="status"><p>{problem}</p></div>}
      <div className="form-foot"><button className="primary" onClick={next}>Next</button><button className="quiet" onClick={close}>Cancel</button></div>
    </>
  );
}

function Codes({ next, back }: { next: () => void; back: ReactNode }) {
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
      <h2>Connect it to your Google Drive</h2>
      <p>Do this for each code: run the shortcut, scan the code with it, then edit the shortcut and paste.</p>
      <ol className="how">
        <li><span>Paste the key into the empty text under Box 1. <button className="link" onClick={() => void show('key')}>Show the key</button></span></li>
        <li><span>Paste the address into the empty text under Box 2. <button className="link" onClick={() => void show('address')}>Show the address</button></span></li>
      </ol>
      {code && <Square code={code} name={shown === 'key' ? 'The key' : 'The address'} />}
      {problem && <div className="notice" role="status"><p>{problem}</p></div>}
      <p className="muted small">The key can read and change your Life OS entries, but nothing else in your Google Drive. Never share it, a picture of it, or the shortcut once the key is in it.</p>
      <div className="form-foot"><button className="primary" onClick={next}>Next</button>{back}</div>
    </>
  );
}

function Try({ next, back }: { next: () => void; back: ReactNode }) {
  const [saved, setSaved] = useState(false);
  const [problem, setProblem] = useState('');
  useEffect(() => {
    if (saved) return;
    let stop = false;
    const loop = async () => {
      while (!stop) {
        try {
          const result = await importSteps();
          setProblem(result === 'unclear' ? "Something arrived, but Life OS can't read all of it. Run the shortcut again. If this stays, add the shortcut from step 1 again." : '');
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
      <h2>Try it</h2>
      <p>Run the shortcut once more and allow everything it asks for. The camera should stay closed this time.</p>
      {saved
        ? <div className="row"><Tick on /><div className="grow"><b>It works. Your steps came in.</b>{yesterday && <small>Yesterday: {n(yesterday.steps)} steps and {n(yesterday.kcal)} kcal from moving</small>}</div></div>
        : <div className="row" role="status"><span className="light busy" /><p>Waiting for your steps…</p></div>}
      {problem && <div className="notice" role="status"><p>{problem}</p></div>}
      <div className="form-foot"><button className="primary" disabled={!saved} onClick={next}>Next</button>{back}</div>
    </>
  );
}
