import { useEffect, useRef, useState } from 'react';
import { Navigate } from 'react-router';
import { PasswordForm } from '../components/PasswordForm';
import { btnGhost } from '../components/ui';
import {
  KINDS,
  assetUrl,
  prepareImage,
  removeAsset,
  uploadAsset,
  useLook,
  type Kind,
} from '../lib/appearance';
import { CARD_SIZE, useAuth, useSettings } from '../lib/store';

const COPY: Record<Kind, { title: string; hint: string; shape: string }> = {
  mat: {
    title: 'Play mat',
    hint: 'Fills your half of the table behind your cards. Wide pictures work best.',
    shape: 'aspect-video w-full max-w-md',
  },
  sleeve: {
    title: 'Deck sleeve',
    hint: 'The back of your deck, your hand and your Plans.',
    shape: 'aspect-[63/88] w-28',
  },
  scene: {
    title: 'Scene sleeve',
    hint: 'The back of your Scene Deck and face-down Scenes.',
    shape: 'aspect-[63/88] w-28',
  },
};

function Piece({ kind, username }: { kind: Kind; username: string }) {
  const look = useLook((s) => s.by[username]);
  const version = look?.[kind] ?? null;
  const input = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const c = COPY[kind];

  const choose = async (file: File | undefined) => {
    if (!file) return;
    setBusy(true);
    setError(null);
    try {
      await uploadAsset(kind, await prepareImage(file, kind));
      await useLook.getState().load(username, true);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Something went wrong.');
    } finally {
      setBusy(false);
      if (input.current) input.current.value = '';
    }
  };
  const remove = async () => {
    setBusy(true);
    setError(null);
    try {
      await removeAsset(kind);
      await useLook.getState().load(username, true);
    } catch {
      setError('Could not remove it. Try again.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <section className="rounded-2xl border border-line bg-surface/85 p-5 backdrop-blur" aria-label={c.title}>
      <h3 className="font-semibold">{c.title}</h3>
      <p className="mt-0.5 text-sm text-mute">{c.hint}</p>
      <div className={`mt-4 overflow-hidden rounded-xl border border-dashed border-line bg-bg/50 ${c.shape}`}>
        {version ? (
          <img
            src={assetUrl(username, kind, version)}
            alt={`Your ${c.title.toLowerCase()}`}
            className="h-full w-full object-cover"
            data-testid={`preview-${kind}`}
          />
        ) : (
          <div className="grid h-full w-full place-items-center text-xs text-mute">Not set</div>
        )}
      </div>
      <div className="mt-4 flex flex-wrap gap-2">
        <button className={btnGhost} disabled={busy} onClick={() => input.current?.click()}>
          {busy ? 'Working…' : version ? 'Change picture…' : 'Choose a picture…'}
        </button>
        {version && (
          <button className={btnGhost} disabled={busy} onClick={() => void remove()}>
            Remove
          </button>
        )}
        <input
          ref={input}
          type="file"
          accept="image/png,image/jpeg,image/webp"
          className="sr-only"
          aria-label={`${c.title} file`}
          onChange={(e) => void choose(e.target.files?.[0])}
        />
      </div>
      {error && (
        <p className="mt-2 text-sm text-pink" role="alert">
          {error}
        </p>
      )}
    </section>
  );
}

function Display() {
  const cardSize = useSettings((s) => s.cardSize);
  const set = useSettings((s) => s.set);
  return (
    <section className="rounded-2xl border border-line bg-surface/85 p-4 backdrop-blur">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <label htmlFor="card-size" className="font-semibold">
          Card size
        </label>
        <span className="text-sm text-mute" data-testid="card-size-value">
          {cardSize}px
        </span>
      </div>
      <p className="mt-1 text-sm text-mute">
        How big cards are in the card list, your collection and the deck builder. Smaller shows more cards at
        once.
      </p>
      <div className="mt-3 flex items-center gap-4">
        <input
          id="card-size"
          type="range"
          min={CARD_SIZE.min}
          max={CARD_SIZE.max}
          step={CARD_SIZE.step}
          value={cardSize}
          onChange={(e) => set({ cardSize: Number(e.target.value) })}
          className="min-w-0 flex-1 accent-[var(--color-accent)]"
        />
        <button
          className={btnGhost}
          onClick={() => set({ cardSize: CARD_SIZE.default })}
          disabled={cardSize === CARD_SIZE.default}
        >
          Reset
        </button>
      </div>
      <div className="mt-4 flex items-end gap-3 overflow-hidden" aria-hidden>
        {[0, 1, 2].map((i) => (
          <div
            key={i}
            className="aspect-[63/88] shrink-0 rounded-[5%/3.6%] bg-gradient-to-br from-accent/60 to-accent2/40 ring-1 ring-white/10"
            style={{ width: cardSize }}
          />
        ))}
      </div>
    </section>
  );
}

export function SettingsPage() {
  const { user, loaded } = useAuth();
  useEffect(() => {
    if (user) void useLook.getState().load(user.username);
  }, [user]);
  if (!loaded) return null;
  if (!user) return <Navigate to="/login" state={{ from: '/settings' }} replace />;
  return (
    <div className="mx-auto max-w-3xl px-4 pb-16 pt-6">
      <h1 className="text-2xl font-bold">Settings</h1>
      <h2 className="mb-3 mt-6 text-lg font-semibold">Display</h2>
      <Display />
      <h2 className="mb-3 mt-8 text-lg font-semibold">Password</h2>
      <section className="max-w-sm rounded-2xl border border-line bg-surface/85 p-4 backdrop-blur">
        <PasswordForm />
      </section>
      <h2 className="mb-1 mt-8 text-lg font-semibold">Table look</h2>
      <p className="mb-4 text-sm text-mute">
        Your opponents see these at the table. Pictures are shrunk in your browser before they are uploaded,
        and only PNG, JPEG and WebP are accepted.
      </p>
      <div className="grid gap-4 sm:grid-cols-2">
        <div className="sm:col-span-2">
          <Piece kind="mat" username={user.username} />
        </div>
        {KINDS.filter((k) => k !== 'mat').map((k) => (
          <Piece key={k} kind={k} username={user.username} />
        ))}
      </div>
    </div>
  );
}
