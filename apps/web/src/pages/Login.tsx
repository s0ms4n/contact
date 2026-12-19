import { useState, type FormEvent } from 'react';
import { Navigate, useLocation } from 'react-router';
import { errorText, useAuth } from '../lib/store';

export function LoginPage() {
  const { user, login, register } = useAuth();
  const [mode, setMode] = useState<'login' | 'register'>('login');
  const [name, setName] = useState('');
  const [pw, setPw] = useState('');
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState(false);
  const from = (useLocation().state as { from?: string } | null)?.from ?? '/cards';
  if (user) return <Navigate to={from} replace />;

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setErr('');
    try {
      await (mode === 'login' ? login : register)(name.trim(), pw);
    } catch (x) {
      setErr(errorText(x));
    } finally {
      setBusy(false);
    }
  };
  const input = 'w-full rounded-lg border border-line bg-bg/70 px-3 py-2.5 outline-none focus:border-accent';
  return (
    <div className="grid min-h-[70vh] place-items-center px-4">
      <form
        onSubmit={submit}
        className="w-full max-w-sm space-y-4 rounded-2xl border border-line bg-surface/90 p-7 shadow-2xl backdrop-blur"
      >
        <h1 className="bg-gradient-to-r from-accent to-accent2 bg-clip-text text-3xl font-extrabold text-transparent">
          Contact
        </h1>
        <div className="flex rounded-lg bg-bg/60 p-1 text-sm" role="tablist">
          {(['login', 'register'] as const).map((m) => (
            <button
              key={m}
              type="button"
              role="tab"
              aria-selected={mode === m}
              onClick={() => (setMode(m), setErr(''))}
              className={`flex-1 rounded-md py-1.5 ${mode === m ? 'bg-raised text-ink' : 'text-mute'}`}
            >
              {m === 'login' ? 'Sign in' : 'Create account'}
            </button>
          ))}
        </div>
        <label className="block space-y-1 text-sm text-mute">
          Username
          <input
            className={input}
            value={name}
            onChange={(e) => setName(e.target.value)}
            autoComplete="username"
            required
            minLength={3}
            maxLength={24}
            autoFocus
          />
        </label>
        <label className="block space-y-1 text-sm text-mute">
          Password
          <input
            className={input}
            type="password"
            value={pw}
            onChange={(e) => setPw(e.target.value)}
            autoComplete={mode === 'login' ? 'current-password' : 'new-password'}
            required
            minLength={8}
          />
        </label>
        {err && (
          <p className="rounded-lg bg-pink/10 px-3 py-2 text-sm text-pink" role="alert">
            {err}
          </p>
        )}
        <button
          disabled={busy}
          className="w-full rounded-lg bg-gradient-to-r from-accent to-accent2 py-2.5 font-semibold text-bg transition-opacity disabled:opacity-60"
        >
          {busy ? '…' : mode === 'login' ? 'Sign in' : 'Create account'}
        </button>
        {mode === 'register' && (
          <p className="text-xs text-mute">The first account created on a new server becomes its admin.</p>
        )}
      </form>
    </div>
  );
}
