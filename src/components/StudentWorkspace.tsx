import { useEffect, useMemo, useRef, useState } from 'react';
import { Activity, Check, CloudOff, Cpu, Database, FlaskConical, Focus, ShieldCheck } from 'lucide-react';
import { getHint, hintRuntime } from '../ai/modelRunner';
import { resizeImage } from '../ai/imagePreprocess';
import { readImage } from '../ai/ocrRunner';
import type { RuntimeProgress } from '../ai/modelProgress';
import { presets } from '../data/presets';
import { readSteps } from '../engine/mathInput';
import { verifySteps } from '../engine/verifier';
import { enqueueAttempt } from '../services/attemptQueue';
import type { DeviceTier, FailureType, Hint, HintSource, InputMode, ModelId, Profile, VerificationResult } from '../types/steptrace';
import { InputPanel } from './InputPanel';
import { StepDiffView } from './StepDiffView';

type Draft = { text: string; source: InputMode; presetId: FailureType | null };
const draftKey = 'steptrace.draft';
const initial = { text: presets[0].steps.join('\n'), source: 'preset', presetId: presets[0].id } satisfies Draft;

function loadDraft(): Draft {
  try {
    const value: Draft = JSON.parse(localStorage.getItem(draftKey) ?? 'null');
    if (value && typeof value.text === 'string' && ['preset', 'typed', 'upload', 'camera'].includes(value.source)) return value;
  } catch { /* The initial example is always available. */ }
  return initial;
}

export function StudentWorkspace({ tier, model, profile, pending, online }: {
  tier: DeviceTier; model: ModelId; profile: Profile | null; pending: number; online: boolean;
}) {
  const [draft, setDraft] = useState(loadDraft);
  const [mode, setMode] = useState<'typed' | 'upload' | 'camera'>('typed');
  const [result, setResult] = useState<VerificationResult | null>(null);
  const [hint, setHint] = useState<Hint | null>(null);
  const [hintSource, setHintSource] = useState<HintSource>('none');
  const [checking, setChecking] = useState(false);
  const [ocrLoading, setOcrLoading] = useState(false);
  const [progress, setProgress] = useState<RuntimeProgress>();
  const activeScan = useRef<AbortController | null>(null);
  const [notice, setNotice] = useState('');
  const [photo, setPhoto] = useState('');
  const [sync, setSync] = useState<'local' | 'queued' | 'storage-error'>();
  const steps = useMemo(() => readSteps(draft.text), [draft.text]);

  useEffect(() => {
    try { localStorage.setItem(draftKey, JSON.stringify(draft)); } catch { /* Editing still works in memory. */ }
  }, [draft]);
  useEffect(() => () => { if (photo) URL.revokeObjectURL(photo); }, [photo]);
  useEffect(() => () => activeScan.current?.abort(), []);

  function update(next: Draft) {
    setDraft(next);
    setResult(null);
    setHint(null);
    setHintSource('none');
  }

  async function photoInput(source: Blob | HTMLVideoElement, sourceMode: 'upload' | 'camera') {
    if (activeScan.current) return;
    const scan = new AbortController();
    activeScan.current = scan;
    setOcrLoading(true);
    setNotice('');
    setProgress(undefined);
    try {
      const resized = await resizeImage(source, tier);
      scan.signal.throwIfAborted();
      setPhoto(URL.createObjectURL(resized));
      const next = await readImage(resized, tier, setProgress, scan.signal);
      scan.signal.throwIfAborted();
      update({ text: next.join('\n'), source: sourceMode, presetId: null });
      setMode('typed');
      setNotice('Review the scanned steps and correct any transcription errors.');
    } catch (error) {
      if (!scan.signal.aborted) console.warn('StepTrace local OCR:', error);
      setMode('typed');
      if (scan.signal.aborted) setNotice('Photo reading stopped. You can type your steps here.');
      else if (error instanceof DOMException && error.name === 'TimeoutError') {
        setNotice('Local OCR stopped responding. You can type your steps using the photo as a reference.');
      } else {
        setNotice('Local OCR could not read the photo. You can type your steps using it as a reference.');
      }
    } finally {
      activeScan.current = null;
      setOcrLoading(false);
    }
  }

  async function debug() {
    if (checking || ocrLoading || steps.length < 2 || steps.length > 40 || steps.some(step => step.length > 300)) return;
    setChecking(true);
    setHint(null);
    setHintSource('none');
    const start = performance.now();
    try {
      const verification = verifySteps(steps);
      setResult(verification);
      const diagnostic = verification.errorType === 'valid' ? verification.warnings[0] : verification;
      const guidance = diagnostic ? await getHint(diagnostic, steps, model, tier) : null;
      if (guidance) {
        setHint(guidance.hint);
        setHintSource(guidance.hintSource);
      }
      setSync(profile ? enqueueAttempt(profile, {
        createdAt: Date.now(), inputMode: draft.source, presetId: draft.presetId, stepCount: steps.length,
        errorType: diagnostic?.errorType ?? 'valid', stepIndex: diagnostic?.stepIndex ?? null, deviceTier: tier, modelId: model,
        hintSource: guidance?.hintSource === 'targeted' ? 'template' : guidance?.hintSource ?? 'none',
        runtimeStatus: guidance?.runtimeStatus ?? hintRuntime.state(model, tier),
        durationMs: Math.min(60000, Math.round(performance.now() - start)),
      }) : 'local');
    } finally {
      setChecking(false);
    }
  }

  return <main id="main" className="workspace">
    <section className="workspace-intro">
      <div>
        <div className="workspace-kicker"><FlaskConical size={15} /> STUDENT WORKSPACE</div>
        <h1>Debug your derivation<span>.</span></h1>
        <p>Find the first step that breaks and get one question to guide your next move.</p>
      </div>
      <div className="hero-trace" aria-hidden="true">
        <div className="hero-step hero-pass"><span>01</span><Check size={18} /><i /></div>
        <div className="hero-step hero-break"><span>02</span><Focus size={18} /><i /></div>
        <div className="hero-step hero-locked"><span>03</span><Activity size={17} /><i /></div>
      </div>
    </section>
    <div className="workspace-grid">
      <InputPanel text={draft.text} mode={mode} presetId={draft.presetId} busy={checking || ocrLoading}
        ocrLoading={ocrLoading} progress={progress} notice={notice} photo={photo} onMode={setMode}
        onText={text => update({ ...draft, text, source: draft.source === 'preset' ? 'typed' : draft.source, presetId: null })}
        onPreset={preset => {
          setNotice('');
          setPhoto('');
          update({ text: preset.steps.join('\n'), presetId: preset.id, source: 'preset' });
        }}
        onPhoto={(source, sourceMode) => void photoInput(source, sourceMode)}
        onStopReading={() => activeScan.current?.abort()} />
      <StepDiffView key={draft.text} steps={steps} result={result} hint={hint} hintSource={hintSource} checking={checking} busy={ocrLoading}
        onEdit={(index, value) => update({ ...draft, text: steps.map((step, i) => i === index ? value : step).join('\n') })}
        onDebug={() => void debug()} />
    </div>
    <footer className="workspace-footer">
      <div><ShieldCheck size={16} /> On-device verification</div>
      <div><Cpu size={16} /> {tier === 'high' ? 'High tier · WebGPU' : 'Constrained tier · WASM'}</div>
      <div role="status">{pending || !online ? <CloudOff size={16} /> : <Database size={16} />}
        {pending ? `${pending} attempt${pending === 1 ? '' : 's'} queued`
          : sync === 'queued' ? 'Metadata synced' : sync === 'storage-error' ? 'Queue storage unavailable' : 'Local session'}
      </div>
    </footer>
  </main>;
}
