import type { DeviceTier, Failure, ModelId, RuntimeStatus } from '../types/steptrace';
import { parseModelHint } from '../engine/antiSpoiler';
import { buildStepHint } from '../engine/stepHint';
import type { RuntimeProgress } from './modelProgress';

type Progress = (update: RuntimeProgress) => void;
let sequence = 0;

export function workerCall(worker: Worker, request: object, timeout: number, onProgress?: Progress,
  { signal, readingIdleTimeout }: { signal?: AbortSignal; readingIdleTimeout?: number } = {}) {
  return new Promise<string>((resolve, reject) => {
    signal?.throwIfAborted();
    const requestId = ++sequence;
    let timer: ReturnType<typeof setTimeout>;
    const cleanup = () => {
      clearTimeout(timer);
      worker.removeEventListener('message', receive);
      worker.removeEventListener('error', fail);
      signal?.removeEventListener('abort', abort);
    };
    const rejectCall = (reason: unknown) => { cleanup(); reject(reason); };
    const fail = () => rejectCall(new Error('Local model unavailable.'));
    const abort = () => rejectCall(signal?.reason);
    function startTimer(ms: number, message: string) {
      clearTimeout(timer);
      timer = setTimeout(() => rejectCall(new DOMException(message, 'TimeoutError')), ms);
    }
    function receive({ data }: MessageEvent) {
      if (data.requestId !== requestId) return;
      const progress = data.progress;
      const reading = progress === 'reading' || typeof progress?.tokens === 'number';
      if (typeof progress === 'number' || reading) {
        if (reading && readingIdleTimeout !== undefined) startTimer(readingIdleTimeout, 'Photo reading stopped making progress.');
        onProgress?.(progress);
        return;
      }
      cleanup();
      if (data.error) reject(new Error(data.error));
      else resolve(data.text ?? '');
    }
    startTimer(timeout, 'Local model took too long to respond.');
    worker.addEventListener('message', receive);
    worker.addEventListener('error', fail);
    signal?.addEventListener('abort', abort, { once: true });
    try { worker.postMessage({ ...request, requestId }); } catch (error) { rejectCall(error); }
  });
}

export function newRuntime() {
  return new Worker(new URL('./runtimeWorker.ts', import.meta.url), { type: 'module' });
}

let worker: Worker | undefined;
let status: RuntimeStatus = 'idle';
let activeKey: string | undefined;
let busy = false;
let progress: number | undefined;
const listeners = new Set<() => void>();

function publish() { listeners.forEach(listener => listener()); }

export const hintRuntime = {
  subscribe(listener: () => void) {
    listeners.add(listener);
    return () => { listeners.delete(listener); };
  },
  state: (id: ModelId, tier: DeviceTier): RuntimeStatus => activeKey === id + tier ? status : 'idle',
  progress: () => progress,
  async load(id: ModelId, tier: DeviceTier) {
    if (status === 'loading' || busy || (status === 'ready' && activeKey === id + tier)) return;
    worker?.terminate();
    activeKey = id + tier;
    status = 'loading';
    progress = undefined;
    publish();
    try {
      worker = newRuntime();
      await workerCall(worker, { action: 'load', id, tier }, 240000, value => {
        if (typeof value !== 'number') return;
        progress = value;
        publish();
      });
      status = 'ready';
    } catch {
      worker?.terminate();
      worker = undefined;
      status = 'unavailable';
    }
    publish();
  },
};

export async function getHint(failure: Failure, steps: readonly string[], model: ModelId, tier: DeviceTier) {
  const { context, question, topic } = buildStepHint(failure, steps);
  const { errorType, stepIndex, conceptTag } = failure;
  const hint = { errorType, stepIndex, conceptTag, hintQuestion: question };
  const runtimeStatus = hintRuntime.state(model, tier);
  if (runtimeStatus === 'ready' && worker && !busy) {
    busy = true;
    try {
      // Refine the question without sending the student's expressions to the model.
      const prompt = 'Rewrite hintQuestion in this JSON object. Keep all other fields exactly. ' +
        'Keep the same mathematical rule. Return only the JSON, with one question under 220 characters. ' +
        'No digits, formulas, or answers in the question. ' +
        JSON.stringify(hint);
      const output = await workerCall(worker, { action: 'hint', prompt }, 20000);
      const refined = parseModelHint(output, failure);
      if (refined && topic.test(refined.hintQuestion)) {
        return { hint: { ...refined, hintQuestion: context + ' ' + refined.hintQuestion }, hintSource: 'model' as const, runtimeStatus };
      }
    } catch {
      worker.terminate();
      worker = undefined;
      status = 'unavailable';
      publish();
    } finally {
      busy = false;
    }
  }
  return {
    hint: { ...hint, hintQuestion: context + ' ' + question },
    hintSource: 'targeted' as const,
    runtimeStatus: hintRuntime.state(model, tier),
  };
}
