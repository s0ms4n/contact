import { useCallback, useEffect, useState } from 'react';
import { Navigate } from 'react-router';
import { Modal, btnGhost, btnPrimary } from '../components/ui';
import { api } from '../lib/api';
import { errorText, useAuth } from '../lib/store';

interface Account {
  username: string;
  isAdmin: boolean;
  createdAt: string;
  mustChangePassword: boolean;
}

/** Administrators: help someone who forgot their password. */
export function AdminPage() {
  const { user, loaded } = useAuth();
  const [q, setQ] = useState('');
  const [accounts, setAccounts] = useState<Account[] | null>(null);
  const [failed, setFailed] = useState(false);
  const [confirm, setConfirm] = useState<Account | null>(null);
  const [issued, setIssued] = useState<{ username: string; temporaryPassword: string } | null>(null);
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState(false);
  const [copied, setCopied] = useState(false);

  const load = useCallback(async () => {
    try {
      const r = await api<{ users: Account[] }>(`/api/admin/users?q=${encodeURIComponent(q.trim())}`);
      setAccounts(r.users);
      setFailed(false);
    } catch {
      setFailed(true);
    }
  }, [q]);
  useEffect(() => {
    if (!user?.isAdmin) return;
    const t = setTimeout(() => void load(), accounts === null ? 0 : 200);
    return () => clearTimeout(t);
    // `accounts` only decides whether to wait before the first load
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [load, user]);

  if (!loaded) return null;
  if (!user?.isAdmin) return <Navigate to="/cards" replace />;

  const reset = async (a: Account) => {
    setBusy(true);
    setErr('');
    try {
      const r = await api<{ username: string; temporaryPassword: string }>(
        `/api/admin/users/${encodeURIComponent(a.username)}/reset-password`,
        { body: {} },
      );
      setConfirm(null);
      setCopied(false);
      setIssued(r);
      void load();
    } catch (x) {
      setErr(errorText(x));
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="mx-auto max-w-3xl px-4 pb-16 pt-6">
      <h1 className="text-2xl font-bold">Accounts</h1>
      <p className="mt-1 text-sm text-mute">
        If someone forgets their password, reset it here. They get a temporary password, are signed out
        everywhere, and must choose their own the next time they sign in.
      </p>
      <input
        value={q}
        onChange={(e) => setQ(e.target.value)}
        placeholder="Search accounts"
        aria-label="Search accounts"
        autoComplete="off"
        className="mt-4 w-full rounded-lg border border-line bg-surface px-3 py-2 outline-none focus:border-accent"
      />
      {failed && (
        <p className="mt-6 text-pink" role="alert">
          Could not load the accounts.
        </p>
      )}
      <ul className="mt-4 divide-y divide-line rounded-2xl border border-line bg-surface/85 backdrop-blur">
        {accounts?.map((a) => (
          <li key={a.username} className="flex items-center gap-3 p-3" data-testid="account">
            <span className="min-w-0 flex-1">
              <span className="block truncate font-semibold">
                {a.username}
                {a.isAdmin && <span className="ml-2 text-xs font-normal text-accent2">Administrator</span>}
                {a.username === user.username && (
                  <span className="ml-2 text-xs font-normal text-mute">you</span>
                )}
              </span>
              <span className="block text-xs text-mute">
                Joined {new Date(a.createdAt).toLocaleDateString()}
                {a.mustChangePassword && ' · waiting to choose a new password'}
              </span>
            </span>
            {a.username !== user.username && (
              <button
                className={`${btnGhost} !px-3 !py-1.5 text-sm`}
                onClick={() => (setErr(''), setConfirm(a))}
                aria-label={`Reset password for ${a.username}`}
              >
                Reset password
              </button>
            )}
          </li>
        ))}
      </ul>
      {accounts && !accounts.length && <p className="mt-6 text-center text-mute">No accounts match.</p>}

      {confirm && (
        <Modal title={`Reset ${confirm.username}’s password?`} onClose={() => setConfirm(null)}>
          <p className="text-sm text-mute">
            Their current password stops working and they are signed out everywhere. You will see a temporary
            password once, to pass on to them.
          </p>
          {err && (
            <p className="mt-3 text-sm text-pink" role="alert">
              {err}
            </p>
          )}
          <div className="mt-4 flex justify-end gap-2">
            <button className={btnGhost} onClick={() => setConfirm(null)}>
              Cancel
            </button>
            <button className={btnPrimary} disabled={busy} onClick={() => void reset(confirm)}>
              {busy ? '…' : 'Reset password'}
            </button>
          </div>
        </Modal>
      )}

      {issued && (
        <Modal title={`Temporary password for ${issued.username}`} onClose={() => setIssued(null)}>
          <p className="text-sm text-mute">
            Give this to {issued.username}. It is shown only now. They sign in with it and are asked to choose
            a new password straight away.
          </p>
          <div
            className="mt-4 select-all rounded-lg border border-line bg-bg/70 px-4 py-3 text-center font-mono text-xl tracking-wider"
            data-testid="temp-password"
          >
            {issued.temporaryPassword}
          </div>
          <div className="mt-4 flex justify-end gap-2">
            <button
              className={btnGhost}
              onClick={() =>
                void navigator.clipboard?.writeText(issued.temporaryPassword).then(() => setCopied(true))
              }
            >
              {copied ? 'Copied' : 'Copy'}
            </button>
            <button className={btnPrimary} onClick={() => setIssued(null)}>
              Done
            </button>
          </div>
        </Modal>
      )}
    </div>
  );
}
