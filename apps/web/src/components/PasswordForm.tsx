import { useState, type FormEvent } from 'react';
import { api } from '../lib/api';
import { errorText, useAuth } from '../lib/store';

const input = 'w-full rounded-lg border border-line bg-bg/70 px-3 py-2.5 outline-none focus:border-accent';

/** Choose a new password. Used on the first sign-in after a reset, and from Settings. */
export function PasswordForm({
  currentLabel = 'Current password',
  onDone,
}: {
  currentLabel?: string;
  onDone?(): void;
}) {
  const [cur, setCur] = useState('');
  const [next, setNext] = useState('');
  const [again, setAgain] = useState('');
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState(false);

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    setErr('');
    if (next !== again) return setErr('The two new passwords are not the same.');
    setBusy(true);
    try {
      await api('/api/auth/change-password', { body: { currentPassword: cur, newPassword: next } });
      setCur('');
      setNext('');
      setAgain('');
      setDone(true);
      await useAuth.getState().load(); // clears the "must change" state
      onDone?.();
    } catch (x) {
      setErr(errorText(x));
    } finally {
      setBusy(false);
    }
  };

  return (
    <form onSubmit={submit} className="space-y-3">
      <label className="block space-y-1 text-sm text-mute">
        {currentLabel}
        <input
          className={input}
          type="password"
          value={cur}
          onChange={(e) => setCur(e.target.value)}
          autoComplete="current-password"
          required
        />
      </label>
      <label className="block space-y-1 text-sm text-mute">
        New password
        <input
          className={input}
          type="password"
          value={next}
          onChange={(e) => setNext(e.target.value)}
          autoComplete="new-password"
          minLength={8}
          required
        />
      </label>
      <label className="block space-y-1 text-sm text-mute">
        New password again
        <input
          className={input}
          type="password"
          value={again}
          onChange={(e) => setAgain(e.target.value)}
          autoComplete="new-password"
          minLength={8}
          required
        />
      </label>
      {err && (
        <p className="rounded-lg bg-pink/10 px-3 py-2 text-sm text-pink" role="alert">
          {err}
        </p>
      )}
      {done && !err && (
        <p className="rounded-lg bg-accent2/10 px-3 py-2 text-sm text-accent2" role="status">
          Password changed. Any other devices signed in as you were signed out.
        </p>
      )}
      <button
        disabled={busy}
        className="w-full rounded-lg bg-gradient-to-r from-accent to-accent2 py-2.5 font-semibold text-bg transition-opacity disabled:opacity-60"
      >
        {busy ? '…' : 'Change password'}
      </button>
    </form>
  );
}
