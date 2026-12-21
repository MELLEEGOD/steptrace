import { useState, type FormEvent } from 'react';
import { LogIn } from 'lucide-react';
import { firebaseEnabled, login } from '../services/firebase';
import { Button } from './ui/button';

export function AccountForm({ onSuccess }: { onSuccess?: () => void }) {
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  if (!firebaseEnabled) return <p className="muted">Firebase is unconfigured on this deployment.</p>;

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setBusy(true);
    setError('');
    try {
      await login(email.trim(), password);
      setPassword('');
      onSuccess?.();
    } catch (cause) {
      setError(cause instanceof Error && !cause.message.startsWith('Firebase:') ? cause.message : 'Sign-in failed. Check your credentials and connection.');
    } finally { setBusy(false); }
  }

  return <form className="account-form" onSubmit={event => void submit(event)}>
    <label>Email<input autoComplete="username" type="email" required value={email} onChange={event => setEmail(event.target.value)} /></label>
    <label>Password<input autoComplete="current-password" type="password" required value={password} onChange={event => setPassword(event.target.value)} /></label>
    {error && <p className="notice" role="alert">{error}</p>}
    <Button type="submit" variant="primary" disabled={busy}><LogIn size={16} />{busy ? 'Signing in…' : 'Sign in'}</Button>
  </form>;
}
