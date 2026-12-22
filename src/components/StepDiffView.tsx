import { useState } from 'react';
import { Check, ChevronRight, ClipboardCheck, Lightbulb, ListChecks, LockKeyhole, PencilLine, Play, TriangleAlert } from 'lucide-react';
import type { Hint, HintSource, VerificationResult } from '../types/steptrace';
import { errorLabels } from '../types/steptrace';
import { KaTeXLine } from './KaTeXLine';
import { Button } from './ui/button';

export function StepDiffView({ steps, result, hint, hintSource, checking, busy, onEdit, onDebug }: {
  steps: string[]; result: VerificationResult | null; hint: Hint | null; hintSource: HintSource;
  checking: boolean; busy: boolean; onEdit: (index: number, value: string) => void; onDebug: () => void;
}) {
  const [editing, setEditing] = useState<number | null>(null);
  const [draft, setDraft] = useState('');
  const broken = result?.stepIndex;
  const warnings = new Set(result?.warnings.map(warning => warning.stepIndex));
  const validInput = steps.length >= 2 && steps.length <= 40 && steps.every(step => step.length <= 300);
  const targetedHint = hint?.conceptTag === 'log-cancellation' || hint?.conceptTag === 'log-power';

  function startEdit(index: number) {
    setDraft(steps[index]);
    setEditing(index);
  }

  return <section className="panel trace-panel" aria-labelledby="trace-heading">
    <div className="trace-heading">
      <div className="panel-heading">
        <span className="heading-icon"><ListChecks size={19} /></span>
        <div><h2 id="trace-heading">Step review</h2><p>Check each line before running the debugger.</p></div>
      </div>
      <span className="count-chip">{steps.length} {steps.length === 1 ? 'step' : 'steps'}</span>
    </div>
    <div className="trace-body">
      {steps.length === 0 && <div className="empty-trace"><ClipboardCheck size={28} /><p>Your steps will appear here.</p></div>}
      <ol className="step-list">
        {steps.slice(0, 40).map((line, index) => {
          const number = index + 1;
          const locked = !!broken && number > broken;
          const failed = number === broken;
          const warning = warnings.has(number);
          const valid = !!result && !failed && !locked && !warning;
          const status = failed ? 'failed' : locked ? 'locked' : warning ? 'warning' : valid ? 'valid' : 'ready';
          return <li key={index} className={`step-row step-${status}`}>
            <span className="step-node" aria-hidden="true">{valid ? <Check size={16} /> : locked ? <LockKeyhole size={13} /> : failed || warning ? <TriangleAlert size={15} /> : String(number).padStart(2, '0')}</span>
            <div className="step-content">
              <div className="step-meta">
                <span>STEP {String(number).padStart(2, '0')}</span>
                {valid && <span className="step-status">{number === 1 ? 'Starting line' : 'Valid transition'}</span>}
                {failed && <span className="break-chip">First broken transition</span>}
                {warning && <span className="break-chip">Domain restriction warning</span>}
                {locked && <span className="step-status">Locked</span>}
              </div>
              {editing === index && !locked ? <form className="inline-edit" onSubmit={event => {
                event.preventDefault();
                if (draft.trim()) { onEdit(index, draft.trim()); setEditing(null); }
              }}>
                <input autoFocus aria-label={`Edit step ${number}`} value={draft} onChange={event => setDraft(event.target.value)} maxLength={300} />
                <Button variant="primary" type="submit" disabled={!draft.trim()}>Save</Button>
                <Button variant="ghost" onClick={() => setEditing(null)}>Cancel</Button>
              </form> : <KaTeXLine line={line} />}
              {failed && result && <p className="transition">Step {number - 1} <ChevronRight size={13} /> Step {number} <span>·</span> {errorLabels[result.errorType]}</p>}
              {warning && <p className="transition">Check which values are allowed in this step.</p>}
            </div>
            {!locked && editing !== index && <Button variant="ghost" className="line-edit"
              aria-label={`Edit step ${number}`} title={`Edit step ${number}`} disabled={busy || checking} onClick={() => startEdit(index)}>
              <PencilLine size={16} />
            </Button>}
          </li>;
        })}
      </ol>
      {result?.errorType === 'valid' && !warnings.size && <div className="success-banner" role="status">
        <Check size={19} /><div><strong>All transitions are valid</strong><p>Every line follows from the previous step.</p></div>
      </div>}
      {(broken || warnings.size > 0) && <div className="hint-card" role="status">
        <span className="hint-icon"><Lightbulb size={19} /></span>
        <div><h3>Socratic hint {hint && <span>{hintSource === 'model' ? 'ON-DEVICE MODEL' :
          targetedHint ? 'TARGETED RULE' : 'RULE TEMPLATE'}</span>}</h3>
          <p>{hint?.hintQuestion ?? 'Preparing a guiding question…'}</p></div>
      </div>}
      {steps.length > 0 && !validInput && <p className="notice">Enter 2–40 steps with at most 300 characters per line.</p>}
    </div>
    <div className="trace-footer">
      <span><LockKeyhole size={15} /> Your work stays on this device</span>
      <Button variant="primary" className="debug-button" disabled={busy || checking || !validInput || editing !== null}
        onClick={() => { setEditing(null); onDebug(); }}><Play size={16} fill="currentColor" />
        {checking ? 'Checking…' : result ? 'Debug Again' : 'Debug Derivation'}
      </Button>
    </div>
  </section>;
}
