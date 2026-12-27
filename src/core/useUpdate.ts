import { useCallback, useEffect, useState } from 'react';
import { backend, type UpdateInfo } from './backend';
import { message } from './store';

export type UpdateState =
  | { step: 'idle' | 'checking' | 'latest' }
  | { step: 'available'; info: UpdateInfo }
  | { step: 'installing'; percent: number }
  | { step: 'failed'; reason: string };

/** Looks for an update when the app opens, and again when asked. */
export function useUpdate() {
  const [state, setState] = useState<UpdateState>({ step: 'idle' });

  const check = useCallback(async (quiet = false) => {
    if (!quiet) setState({ step: 'checking' });
    try {
      const info = await backend.checkUpdate();
      if (info && !(quiet && info.skipped)) setState({ step: 'available', info });
      else if (!quiet) setState({ step: 'latest' });
    } catch (e) {
      // Being offline when the app opens is normal, so only mention it when they asked.
      if (!quiet) setState({ step: 'failed', reason: message(e) });
    }
  }, []);

  const run = useCallback(async (job: () => Promise<void>) => {
    setState({ step: 'installing', percent: 0 });
    const stop = await backend.onProgress((percent) => setState({ step: 'installing', percent }));
    try {
      await job();
    } catch (e) {
      setState({ step: 'failed', reason: message(e) });
    } finally {
      stop();
    }
  }, []);

  useEffect(() => void check(true), [check]);
  return { state, check: () => check(), install: () => run(backend.installUpdate), goBack: () => run(backend.goBack) };
}
export type Updater = ReturnType<typeof useUpdate>;
