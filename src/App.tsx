import { useEffect, useState } from 'react';
import * as Dialog from '@radix-ui/react-dialog';
import { LogOut, UserRound, X } from 'lucide-react';
import { Header } from './components/Header';
import { StudentWorkspace } from './components/StudentWorkspace';
import { TeacherDashboard } from './components/TeacherDashboard';
import { ModelDrawer } from './components/ModelDrawer';
import { AccountForm } from './components/AccountForm';
import { Button } from './components/ui/button';
import { selectModel } from './ai/modelCatalog';
import { detectDeviceTier } from './engine/deviceDetect';
import { pendingAttempts, queueChanged, startQueue } from './services/attemptQueue';
import { firebaseEnabled, logout, watchProfile } from './services/firebase';
import type { DeviceTier, ModelChoice, Profile, Role } from './types/steptrace';

function getView(): Role {
  if (!/^\/teacher\/?$/.test(location.pathname)) return 'student';
  return new URLSearchParams(location.search).get('view') === 'admin' ? 'admin' : 'teacher';
}

function savedModel(): ModelChoice {
  try {
    const value = localStorage.getItem('steptrace.model');
    if (value === 'lfm25' || value === 'lfmMath') return value;
  } catch { /* The automatic choice is available without storage. */ }
  return 'auto';
}

export default function App() {
  const [view, setView] = useState(getView);
  const [profile, setProfile] = useState<Profile | null>(null);
  const [online, setOnline] = useState(navigator.onLine);
  const [tier, setTier] = useState<DeviceTier>('constrained');
  const [choice, setChoice] = useState(savedModel);
  const [modelsOpen, setModelsOpen] = useState(false);
  const [accountOpen, setAccountOpen] = useState(false);
  const [pending, setPending] = useState(0);
  const model = selectModel(choice, tier);

  useEffect(() => {
    let active = true;
    void detectDeviceTier().then(value => { if (active) setTier(value); });
    const connection = () => setOnline(navigator.onLine);
    const pop = () => setView(getView());
    window.addEventListener('online', connection);
    window.addEventListener('offline', connection);
    window.addEventListener('popstate', pop);
    const stop = watchProfile(setProfile);
    return () => {
      active = false;
      stop();
      window.removeEventListener('online', connection);
      window.removeEventListener('offline', connection);
      window.removeEventListener('popstate', pop);
    };
  }, []);

  useEffect(() => {
    const update = () => setPending(pendingAttempts(profile));
    update();
    window.addEventListener(queueChanged, update);
    window.addEventListener('storage', update);
    const stop = profile ? startQueue(profile) : null;
    return () => {
      stop?.();
      window.removeEventListener(queueChanged, update);
      window.removeEventListener('storage', update);
    };
  }, [profile]);

  function navigate(href: string) {
    if (location.pathname + location.search !== href) history.pushState(null, '', href);
    setView(getView());
    window.scrollTo({ top: 0 });
  }

  return <>
    <a className="skip-link" href="#main">Skip to workspace</a>
    <Header role={view} online={online} onNavigate={navigate} onModels={() => setModelsOpen(true)} />
    {view === 'student' ? <StudentWorkspace tier={tier} model={model} profile={profile} pending={pending} online={online} />
      : <TeacherDashboard key={view + (profile?.uid ?? 'guest')} view={view} profile={profile} />}
    <footer className="site-footer">
      <span>StepTrace <span className="footer-separator">/</span> AI for Education</span>
      {view === 'student' && firebaseEnabled && <Button variant="ghost" onClick={() => setAccountOpen(true)}>
        <UserRound size={16} />{profile?.email ?? 'School account'}
      </Button>}
    </footer>
    <ModelDrawer open={modelsOpen} onOpen={setModelsOpen} tier={tier} model={model} choice={choice}
      onChoice={value => {
        setChoice(value);
        try { localStorage.setItem('steptrace.model', value); } catch { /* Choice applies for this session. */ }
      }} />
    <Dialog.Root open={accountOpen} onOpenChange={setAccountOpen}>
      <Dialog.Portal><Dialog.Overlay className="dialog-overlay" />
        <Dialog.Content className="account-dialog panel">
          <div className="drawer-heading"><span className="heading-icon"><UserRound size={20} /></span>
            <div><Dialog.Title>School account</Dialog.Title><Dialog.Description>Sign in to sync attempt metadata to your class.</Dialog.Description></div>
            <Dialog.Close asChild><Button variant="ghost" aria-label="Close school sign-in"><X size={20} /></Button></Dialog.Close>
          </div>
          {profile ? <div className="drawer-section"><p>{profile.email ?? profile.uid}</p>
            <Button onClick={() => { void logout(); setAccountOpen(false); }}><LogOut size={17} /> Sign out</Button></div>
            : <AccountForm onSuccess={() => setAccountOpen(false)} />}
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  </>;
}
