import { useEffect, useRef, useState } from 'react';
import { Navigate } from 'react-router';
import { PasswordForm } from '../components/PasswordForm';
import { btnGhost } from '../components/ui';
import { Avatar } from '../components/Avatar';
import { AvatarCropper } from '../components/AvatarCropper';
import { CardPicker } from '../components/CardPicker';
import { api } from '../lib/api';
import type { Card } from '../lib/cards';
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

const COPY: Record<Exclude<Kind, 'avatar'>, { title: string; hint: string; shape: string }> = {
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

function Piece({ kind, username }: { kind: Exclude<Kind, 'avatar'>; username: string }) {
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

/** Your profile picture: framed from any card's art, or from a picture of your own. */
function ProfilePicture({ username }: { username: string }) {
  const version = useLook((s) => s.by[username]?.avatar ?? null);
  const input = useRef<HTMLInputElement>(null);
  const [picking, setPicking] = useState(false);
  const [source, setSource] = useState<{ src: string; label: string; revoke?: boolean } | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const close = () => {
    if (source?.revoke) URL.revokeObjectURL(source.src);
    setSource(null);
  };
  const fromCard = (c: Card) => {
    setPicking(false);
    setSource({ src: `/api/art/${encodeURIComponent(c.number)}?size=full`, label: c.name });
  };
  const fromFile = (file: File | undefined) => {
    if (input.current) input.current.value = '';
    if (!file) return;
    if (!/^image\/(png|jpeg|webp|gif|avif)$/.test(file.type)) {
      setError('Choose a PNG, JPEG or WebP picture.');
      return;
    }
    setError(null);
    setSource({ src: URL.createObjectURL(file), label: 'your picture', revoke: true });
  };
  const save = async (blob: Blob) => {
    await uploadAsset('avatar', blob);
    await useLook.getState().load(username, true);
    close();
  };
  const remove = async () => {
    setBusy(true);
    setError(null);
    try {
      await removeAsset('avatar');
      await useLook.getState().load(username, true);
    } catch {
      setError('Could not remove it. Try again.');
    } finally {
      setBusy(false);
    }
  };

  // the windows sit beside the section, not inside it: its blur would make them position relative to it
  return (
    <>
      <section
        className="flex flex-wrap items-center gap-5 rounded-2xl border border-line bg-surface/85 p-5 backdrop-blur"
        aria-label="Profile picture"
      >
        <Avatar name={username} size={96} className="ring-2 ring-line" />
        <div className="min-w-0 flex-1">
          <h3 className="font-semibold">Profile picture</h3>
          <p className="mt-0.5 text-sm text-mute">
            Shown next to your name for other players. Pick a card from the art library and zoom in on a
            character, or use a picture of your own.
          </p>
          <div className="mt-3 flex flex-wrap gap-2">
            <button className={btnGhost} onClick={() => setPicking(true)}>
              Choose from a card…
            </button>
            <button className={btnGhost} onClick={() => input.current?.click()}>
              Upload a picture…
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
              aria-label="Profile picture file"
              onChange={(e) => fromFile(e.target.files?.[0])}
            />
          </div>
          {error && (
            <p className="mt-2 text-sm text-pink" role="alert">
              {error}
            </p>
          )}
        </div>
      </section>
      {picking && <CardPicker onPick={fromCard} onCancel={() => setPicking(false)} />}
      {source && (
        <AvatarCropper src={source.src} title={`Frame ${source.label}`} onCancel={close} onSave={save} />
      )}
    </>
  );
}

/** Which release of the server this is, so a bug report or an update check has something to go on. */
function About() {
  const [version, setVersion] = useState<string | null>(null);
  useEffect(() => {
    void api<{ version: string }>('/api/version')
      .then((r) => setVersion(r.version))
      .catch(() => setVersion('unknown'));
  }, []);
  return (
    <section
      className="rounded-2xl border border-line bg-surface/85 p-4 text-sm backdrop-blur"
      aria-label="About"
    >
      <span className="text-mute">Server version </span>
      <span className="font-semibold" data-testid="server-version">
        {version ?? '…'}
      </span>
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
      <h2 className="mb-3 mt-6 text-lg font-semibold">Profile</h2>
      <ProfilePicture username={user.username} />
      <h2 className="mb-3 mt-8 text-lg font-semibold">Display</h2>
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
      <h2 className="mb-3 mt-8 text-lg font-semibold">About</h2>
      <About />
    </div>
  );
}
