import { useReducer, useEffect } from 'react';
import * as Dialog from '@radix-ui/react-dialog';
import { Cpu, Download, FlaskConical, Layers3, ScanLine, X } from 'lucide-react';
import { hintRuntime } from '../ai/modelRunner';
import { models } from '../ai/modelCatalog';
import type { DeviceTier, ModelChoice, ModelId } from '../types/steptrace';
import { Button } from './ui/button';

export function ModelDrawer({ open, onOpen, tier, choice, model, onChoice }: {
  open: boolean; onOpen: (open: boolean) => void; tier: DeviceTier; choice: ModelChoice; model: ModelId;
  onChoice: (model: ModelChoice) => void;
}) {
  const [, render] = useReducer(count => count + 1, 0);
  useEffect(() => hintRuntime.subscribe(render), []);
  const state = hintRuntime.state(model, tier);
  const progress = hintRuntime.progress();
  const labels = { idle: 'Step-specific hints active', loading: 'Loading model', ready: 'Model ready', unavailable: 'Model unavailable' };
  return <Dialog.Root open={open} onOpenChange={onOpen}>
    <Dialog.Portal>
      <Dialog.Overlay className="dialog-overlay" />
      <Dialog.Content className="model-drawer">
        <div className="drawer-heading">
          <span className="heading-icon"><Cpu size={20} /></span>
          <div><Dialog.Title>Model status</Dialog.Title><Dialog.Description>On-device OCR and Socratic hints</Dialog.Description></div>
          <Dialog.Close asChild><Button variant="ghost" aria-label="Close model drawer"><X size={20} /></Button></Dialog.Close>
        </div>
        <div className="drawer-section">
          <h3><Layers3 size={17} /> Device tier</h3>
          <div className="drawer-info"><strong>{tier === 'high' ? 'High · WebGPU' : 'Constrained · WASM'}</strong>
            <span>{tier === 'high' ? '1,280 px' : '768 px'} max OCR image edge</span></div>
        </div>
        <fieldset className="drawer-section">
          <legend><FlaskConical size={17} /> A/B hint model</legend>
          <label className="model-option"><input type="radio" name="model" value="auto" checked={choice === 'auto'} onChange={() => onChoice('auto')} />
            <span><strong>Auto-select</strong><small>Choose for this device tier</small></span>
          </label>
          {(Object.keys(models) as ModelId[]).map(id => <label key={id} className="model-option">
            <input type="radio" name="model" value={id} checked={choice === id} onChange={() => onChoice(id)} />
            <span><strong>{models[id].label}</strong><small>{models[id].purpose}</small></span>
            <span className="count-chip">Variant {models[id].variant}</span>
          </label>)}
        </fieldset>
        <div className="drawer-section">
          <h3>Selected runtime</h3>
          <div className="drawer-info"><strong>{models[model].label}</strong><span role="status">{labels[state]}</span></div>
          {state === 'loading' && progress !== undefined && <p className="field-note" role="status">Loading model files · {progress}%</p>}
          <Button variant="primary" onClick={() => void hintRuntime.load(model, tier)} disabled={state === 'loading' || state === 'ready'}>
            <Download size={16} />{state === 'unavailable' ? 'Retry local model' : state === 'ready' ? 'Local model loaded' : 'Load local model'}
          </Button>
          <p className="field-note">First-time loading downloads model weights. The browser can reuse cached weights offline.</p>
        </div>
        <div className="drawer-section">
          <h3><ScanLine size={17} /> GLM-OCR</h3><p className="muted">Loads when you upload a photo or take a snapshot. You can always enter steps by hand.</p>
        </div>
      </Dialog.Content>
    </Dialog.Portal>
  </Dialog.Root>;
}
