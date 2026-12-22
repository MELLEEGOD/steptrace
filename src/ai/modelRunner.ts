import type { DeviceTier, Failure, ModelId, RuntimeStatus } from '../types/steptrace';
import { parseModelHint } from '../engine/antiSpoiler';
import { targetedRule, templateHint } from '../data/hintTemplates';

type Progress = (percentage: number, file?: string) => void;
let sequence = 0;

export function workerCall(worker: Worker, request: object, timeout: number, onProgress?: Progress) {
  return new Promise<string>((resolve, reject) => {
    const requestId = ++sequence;
    const cleanup = () => {
      clearTimeout(timer);
      worker.removeEventListener('message', receive);
      worker.removeEventListener('error', fail);
    };
    const fail = () => { cleanup(); reject(new Error('Local model unavailable.')); };
    const timer = setTimeout(fail, timeout);
    function receive({ data }: MessageEvent) {
      if (data.requestId !== requestId) return;
      if (typeof data.progress === 'number') {
        onProgress?.(data.progress, data.file);
        return;
      }
      cleanup();
      if (data.error) reject(new Error(data.error));
      else resolve(data.text ?? '');
    }
    worker.addEventListener('message', receive);
    worker.addEventListener('error', fail);
    worker.postMessage({ ...request, requestId });
  });
}

export function newRuntime() {
  return new Worker(new URL('./runtimeWorker.ts', import.meta.url), { type: 'module' });
}

let worker: Worker | undefined;
let status: RuntimeStatus = 'idle';
let activeKey: string | undefined;
let busy = false;
let progress = 0;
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
    progress = 0;
    publish();
    try {
      worker = newRuntime();
      await workerCall(worker, { action: 'load', id, tier }, 240000, value => {
        progress = Math.round(value);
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

export async function getHint(failure: Failure, model: ModelId, tier: DeviceTier) {
  const rule = targetedRule(failure);
  const template = templateHint(failure, rule);
  const runtimeStatus = hintRuntime.state(model, tier);
  if (runtimeStatus === 'ready' && worker && !busy) {
    busy = true;
    try {
      // Request a conceptual question using only the verified rule and known-good template.
      const prompt = 'Rewrite hintQuestion in this JSON object. Keep all other fields exactly. ' +
        'Keep the same mathematical rule. Return only the JSON, with one question under 220 characters. ' +
        'No digits, formulas, or answers in the question. ' +
        JSON.stringify({ ...template, hintQuestion: rule?.question ?? template.hintQuestion });
      const output = await workerCall(worker, { action: 'hint', prompt }, 20000);
      const hint = parseModelHint(output, failure);
      if (hint && (!rule || matchesLogRule(hint.hintQuestion, failure.conceptTag))) {
        if (rule) hint.hintQuestion = rule.context + ' ' + hint.hintQuestion;
        return { hint, hintSource: 'model' as const, runtimeStatus };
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
  return { hint: template, hintSource: 'template' as const, runtimeStatus: hintRuntime.state(model, tier) };
}

function matchesLogRule(question: string, concept: string) {
  return /\b(?:ln|logs?|logarithms?)\b/i.test(question) && /\b(?:exponents?|powers?)\b/i.test(question) &&
    (concept !== 'log-cancellation' || /\bcancel\w*\b/i.test(question));
}
