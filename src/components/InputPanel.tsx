import { useEffect, useRef, useState, type ChangeEvent } from 'react';
import { BookOpen, Camera, FileImage, FunctionSquare, ImageUp, Keyboard, ScanLine, Sigma, SquareFunction, TriangleAlert } from 'lucide-react';
import { presets } from '../data/presets';
import type { RuntimeProgress } from '../ai/modelProgress';
import { Button } from './ui/button';
import type { InputMode } from '../types/steptrace';

type Mode = 'typed' | 'upload' | 'camera';
const tabs = [
  { id: 'typed', label: 'Type', Icon: Keyboard },
  { id: 'upload', label: 'Upload', Icon: ImageUp },
  { id: 'camera', label: 'Camera', Icon: Camera },
] as const;
const presetIcons = [Sigma, SquareFunction, FunctionSquare, BookOpen, ScanLine];

export function InputPanel({ text, mode, presetId, busy, ocrLoading, progress, notice, photo, onMode, onText, onPreset, onPhoto, onStopReading }: {
  text: string; mode: Mode; presetId: string | null; busy: boolean; ocrLoading: boolean; progress?: RuntimeProgress;
  notice: string; photo: string;
  onMode: (mode: Mode) => void; onText: (text: string) => void; onPreset: (preset: typeof presets[number]) => void;
  onPhoto: (photo: Blob | HTMLVideoElement, source: Extract<InputMode, 'upload' | 'camera'>) => void;
  onStopReading: () => void;
}) {
  const fileInput = useRef<HTMLInputElement>(null);
  const video = useRef<HTMLVideoElement>(null);
  const stream = useRef<MediaStream | null>(null);
  const request = useRef(0);
  const [camera, setCamera] = useState<'off' | 'opening' | 'ready'>('off');
  const [cameraError, setCameraError] = useState('');
  const [fileError, setFileError] = useState('');

  useEffect(() => {
    return () => {
      request.current++;
      stream.current?.getTracks().forEach(track => track.stop());
      stream.current = null;
    };
  }, [mode]);

  function changeMode(next: Mode) {
    if (next === mode) return;
    setCamera('off');
    setCameraError('');
    setFileError('');
    onMode(next);
  }

  function selectFile(file?: File) {
    if (!file || busy) return;
    if (!['image/jpeg', 'image/png', 'image/webp'].includes(file.type) || file.size > 20 * 1024 * 1024) {
      setFileError('Choose a JPEG, PNG, or WebP under 20 MB.');
      return;
    }
    setFileError('');
    onPhoto(file, 'upload');
  }

  async function openCamera() {
    const current = ++request.current;
    setCameraError('');
    setCamera('opening');
    try {
      const media = await navigator.mediaDevices.getUserMedia({ audio: false, video: { facingMode: { ideal: 'environment' } } });
      if (request.current !== current || !video.current) {
        media.getTracks().forEach(track => track.stop());
        return;
      }
      stream.current = media;
      video.current.srcObject = media;
      await video.current.play();
      if (request.current === current) setCamera('ready');
    } catch {
      if (request.current !== current) return;
      stream.current?.getTracks().forEach(track => track.stop());
      stream.current = null;
      setCameraError('Camera unavailable. You can upload a photo or type your steps.');
      setCamera('off');
    }
  }

  function capture() {
    if (!video.current) return;
    onPhoto(video.current, 'camera');
    stream.current?.getTracks().forEach(track => track.stop());
    stream.current = null;
    setCamera('off');
  }

  return <div className="input-column">
    <section className="panel input-panel" aria-labelledby="input-heading">
      <div className="panel-heading">
        <span className="heading-icon"><Keyboard size={18} /></span>
        <div><h2 id="input-heading">Derivation input</h2><p>Add your steps to get started.</p></div>
      </div>
      <div className="segmented" aria-label="Input method">
        {tabs.map(({ id, label, Icon }) => <button key={id} type="button" aria-pressed={mode === id} disabled={busy}
          onClick={() => changeMode(id)}><Icon size={16} />{label}</button>)}
      </div>
      {mode === 'typed' && <div className="typed-input">
        <div className="label-row"><label htmlFor="derivation">Math steps</label><span>LaTeX or plain text</span></div>
        <textarea id="derivation" value={text} spellCheck={false} disabled={busy} maxLength={12040}
          placeholder={'2(x - 3) = 10\n2x - 6 = 10'}
          onChange={(event: ChangeEvent<HTMLTextAreaElement>) => onText(event.target.value)} />
        <p className="field-note">Write one step per line.</p>
      </div>}
      {mode === 'upload' && <>
        <input type="file" ref={fileInput} className="sr-only" accept="image/jpeg,image/png,image/webp" aria-label="Upload a derivation image"
          disabled={busy} onChange={event => { selectFile(event.target.files?.[0]); event.target.value = ''; }} />
        <button type="button" className="dropzone" disabled={busy} onClick={() => fileInput.current?.click()}
          onDragOver={event => event.preventDefault()}
          onDrop={event => { event.preventDefault(); selectFile(event.dataTransfer.files[0]); }}>
          <FileImage size={23} /><strong>Choose a photo</strong><span>or drop JPEG, PNG, or WebP here</span>
        </button>
        {fileError && <p role="alert" className="notice">{fileError}</p>}
      </>}
      {mode === 'camera' && <div className="camera-box">
        <video ref={video} muted playsInline aria-label="Live camera preview" hidden={camera === 'off'} />
        {camera === 'off' && <Button onClick={() => void openCamera()} disabled={busy}><Camera size={17} />Open camera</Button>}
        {camera === 'opening' && <p role="status">Waiting for camera permission…</p>}
        {camera === 'ready' && <Button variant="primary" onClick={capture} disabled={busy}><Camera size={17} />Take snapshot</Button>}
        {cameraError && <p role="alert" className="notice">{cameraError}</p>}
      </div>}
      {photo && <img className="photo-preview" src={photo} alt="Derivation photo kept on this device" />}
      {ocrLoading && <div className="ocr-status"><ScanLine size={17} />
        <span role="status">
          {typeof progress === 'object' ? `Reading photo locally · ${progress.tokens} tokens read` :
            progress === 'reading' ? 'Starting photo recognition…' :
            typeof progress === 'number' ? `Loading OCR model · ${progress}%` : 'Preparing local OCR…'}
        </span>
        <Button variant="ghost" onClick={onStopReading}>Stop reading</Button>
      </div>}
      {notice && <p role="status" className="notice"><TriangleAlert size={17} />{notice}</p>}
    </section>
    <section className="panel examples-panel" aria-labelledby="examples-heading">
      <div className="examples-heading"><BookOpen size={17} /><h2 id="examples-heading">Practice examples</h2></div>
      <div className="presets">
        {presets.map((preset, index) => {
          const Icon = presetIcons[index];
          return <button key={preset.id} type="button" className="preset" aria-pressed={presetId === preset.id}
            disabled={busy} onClick={() => { changeMode('typed'); onPreset(preset); }}>
            <span className="preset-icon"><Icon size={16} /></span>
            <span><strong>{preset.title}</strong><small>{preset.subject}</small></span>
            <span className="preset-radio" aria-hidden="true" />
          </button>;
        })}
      </div>
    </section>
  </div>;
}
