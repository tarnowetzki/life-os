import { useEffect, useState } from 'react';
import { daySteps } from '../core/body';
import { addDays, today } from '../core/dates';
import { settings } from '../core/settings';
import { importSteps, refreshSteps, steps } from '../core/steps';
import { message } from '../core/store';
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
          : yesterday ? <p className="muted">They come in through another of your computers. Only one needs to be set up.</p>
            : <><p>Your iPhone can send your steps and the energy you use by moving here every day.</p><p className="muted small">Works with or without syncing. Takes about ten minutes to set up.</p></>}
      {settings.kept('stats') && <div className="panel-foot"><button className="quiet" onClick={() => { void refreshSteps(); setOpen(true); }}>{v.on ? 'Set up again' : 'Set up'}</button></div>}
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
      {step === 0 && <ICloud next={next} close={close} />}
      {step === 1 && (
        <>
          <h2>Make the shortcut on your iPhone</h2>
          <ol className="how">
            <li>In the Shortcuts app, tap + and name it "Life OS steps".</li>
            <li>Add Find Health Samples: Type is Steps, Start Date is in the last 8 days, Group By Day, Fill Missing off.</li>
            <li>Add Repeat with Each. Inside it, add Text with the word steps, the Repeat Item's Start Date in the custom format yyyy-MM-dd, and the Repeat Item's Value, with a space between them.</li>
            <li>Do the same below it with Active Energy, and the word kcal instead of steps.</li>
            <li>Add Text with both Repeat Results, each on its own line.</li>
            <li>Add Save File: Ask Where to Save off, the path lifeos-steps.txt, and Overwrite on.</li>
          </ol>
          <div className="form-foot"><button className="primary" onClick={next}>Next</button>{back}</div>
        </>
      )}
      {step === 2 && (
        <>
          <h2>Let it run by itself</h2>
          <ol className="how">
            <li>In Shortcuts, open Automation, add a new one and choose App.</li>
            <li>Pick an app you open every day, such as Messages, and choose Is Opened.</li>
            <li>Choose Run Immediately, then pick the Life OS steps shortcut.</li>
          </ol>
          <p className="muted small">It starts with an app because an iPhone hides health data while it is locked. A fixed time would often miss.</p>
          <div className="form-foot"><button className="primary" onClick={next}>Next</button>{back}</div>
        </>
      )}
      {step === 3 && <Try back={back} close={close} />}
    </Dialog>
  );
}

/** Repeats a job while the dialog waits for something outside the app. */
function useRepeat(job: () => Promise<unknown>, running: boolean) {
  useEffect(() => {
    if (!running) return;
    let stop = false;
    const loop = async () => {
      while (!stop) {
        await job();
        await new Promise((r) => setTimeout(r, 3000));
      }
    };
    void loop();
    return () => { stop = true; };
  }, [running]);
}

function ICloud({ next, close }: { next: () => void; close: () => void }) {
  const found = steps.view.icloud;
  useRepeat(() => refreshSteps().catch(() => {}), !found);
  return (
    <>
      <h2>Connect iCloud on this laptop</h2>
      <p>Install iCloud for Windows from the Microsoft Store, sign in with your normal Apple account and switch on iCloud Drive. The steps file is tiny, so a nearly full iCloud is fine.</p>
      <div className="row" role="status"><span className={`light ${found ? '' : 'busy'}`} /><span>{found ? 'iCloud Drive found on this laptop' : 'Looking for iCloud Drive on this laptop…'}</span></div>
      <p className="muted small">Only one of your computers needs this. The others get the steps through syncing.</p>
      <div className="form-foot"><button className="primary" disabled={!found} onClick={next}>Next</button><button className="quiet" onClick={close}>Cancel</button></div>
    </>
  );
}

function Try({ back, close }: { back: React.ReactNode; close: () => void }) {
  const [state, setState] = useState<'waiting' | 'saved'>('waiting');
  const [problem, setProblem] = useState('');
  useRepeat(async () => {
    try {
      const result = await importSteps();
      setProblem(result === 'unclear' ? 'A file arrived, but Life OS can\'t read all of it. Check the two Text parts of the shortcut, then run it again.' : '');
      if (result === 'saved') {
        await refreshSteps();
        setState('saved');
      }
    } catch (e) {
      setProblem(message(e));
    }
  }, state === 'waiting');
  const yesterday = daySteps(addDays(today(), -1));
  return (
    <>
      <h2>Try it</h2>
      {state === 'waiting' ? (
        <>
          <div className="row" role="status"><span className="light busy" /><p>Open the app you picked on your iPhone. Waiting for the first file…</p></div>
          <p className="muted small">iCloud can take a few minutes to bring it here.</p>
          {problem && <div className="notice" role="status"><p>{problem}</p></div>}
          <div className="form-foot">{back}</div>
        </>
      ) : (
        <>
          <div className="row"><Tick on /><div className="grow"><b>It works. Your steps came in.</b>{yesterday && <small>Yesterday: {n(yesterday.steps)} steps and {n(yesterday.kcal)} kcal from moving</small>}</div></div>
          <p className="muted small">Every run sends the last days again, so a missed day fills itself in.</p>
          <div className="form-foot"><button className="primary" onClick={close}>Done</button></div>
        </>
      )}
    </>
  );
}
