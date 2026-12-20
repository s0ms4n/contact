import { useEffect, useState, type ReactNode } from 'react';
import { BrowserRouter, Link, NavLink, Navigate, Route, Routes } from 'react-router';
import { FlowField } from './components/FlowField';
import { Icon, Popover, Switch } from './components/ui';
import { api } from './lib/api';
import { errorText } from './lib/game';
import { useSocket } from './lib/socket';
import { useAuth, useSettings } from './lib/store';
import { CardsPage } from './pages/Cards';
import { CollectionPage } from './pages/Collection';
import { DeckEditorPage } from './pages/DeckEditor';
import { DecksPage } from './pages/Decks';
import { PlayersPage } from './pages/Players';
import { AdminPage } from './pages/Admin';
import { NewPasswordPage } from './pages/NewPassword';
import { JoinPage, PlayPage } from './pages/Play';
import { SettingsPage } from './pages/Settings';
import { TablePage } from './pages/Table';
import { LoginPage } from './pages/Login';

/** "Fetching card art: 312 / 1355" while the server is filling its art cache for the first time. */
function ArtProgress() {
  const [s, setS] = useState<{ running: boolean; cached: number; total: number } | null>(null);
  useEffect(() => {
    let live = true;
    let t: ReturnType<typeof setTimeout>;
    const tick = async () => {
      try {
        const r = await api<{ running: boolean; cached: number; total: number }>('/api/art/status');
        if (!live) return;
        setS(r);
        t = setTimeout(tick, r.running ? 5000 : 60_000);
      } catch {
        if (live) t = setTimeout(tick, 60_000);
      }
    };
    void tick();
    return () => {
      live = false;
      clearTimeout(t);
    };
  }, []);
  if (!s?.running || !s.total) return null;
  const pct = Math.round((s.cached / s.total) * 100);
  return (
    <span
      className="hidden items-center gap-2 text-xs text-mute sm:flex"
      title="This server downloads card art once, slowly, then serves it locally"
    >
      <span className="h-1.5 w-24 overflow-hidden rounded-full bg-raised">
        <span className="block h-full bg-gradient-to-r from-accent to-accent2" style={{ width: `${pct}%` }} />
      </span>
      art {pct}%
    </span>
  );
}

/** PonyRec's written rules of the game. */
const RULES_URL = 'https://ponyrec.net/rules';

function Nav() {
  const { user, logout } = useAuth();
  const { holo, background, set } = useSettings();
  const inGame = useSocket((s) => s.table?.phase === 'playing');
  const link = ({ isActive }: { isActive: boolean }) =>
    `whitespace-nowrap rounded-md px-2 py-1.5 text-[13px] sm:px-3 sm:text-sm ${isActive ? 'bg-raised text-ink' : 'text-mute hover:text-ink'}`;
  return (
    <header className="sticky top-0 z-30 border-b border-line bg-bg/80 backdrop-blur">
      <div className="mx-auto flex h-14 max-w-[1500px] items-center gap-2 px-3 sm:gap-4 sm:px-4">
        <Link
          to="/"
          className="shrink-0 bg-gradient-to-r from-accent to-accent2 bg-clip-text text-lg font-extrabold text-transparent sm:text-xl"
        >
          Contact
        </Link>
        <nav className="flex min-w-0 gap-0.5 overflow-x-auto [scrollbar-width:none] sm:gap-1">
          <NavLink to="/cards" className={link}>
            Cards
          </NavLink>
          {user && (
            <NavLink to="/collection" className={link}>
              Collection
            </NavLink>
          )}
          {user && (
            <NavLink to="/players" className={link}>
              Players
            </NavLink>
          )}
          {user?.isAdmin && (
            <NavLink to="/admin" className={link}>
              Accounts
            </NavLink>
          )}
          {user && (
            <NavLink to="/decks" className={link}>
              Decks
            </NavLink>
          )}
          {user && (
            <NavLink to={inGame ? '/table' : '/play'} className={link}>
              Play
              {inGame && (
                <span
                  className="ml-1.5 inline-block h-1.5 w-1.5 animate-pulse rounded-full bg-accent2 align-middle"
                  title="Game in progress"
                />
              )}
            </NavLink>
          )}
          <a
            href={RULES_URL}
            target="_blank"
            rel="noopener noreferrer"
            className={link({ isActive: false })}
            title="The rules of the game, on PonyRec (opens in a new tab)"
          >
            Rules ↗
          </a>
        </nav>
        <div className="ml-auto flex shrink-0 items-center gap-2 sm:gap-3">
          <ArtProgress />
          <Popover
            label={
              <span className="flex items-center gap-1.5">
                {Icon.sparkle}
                <span className="hidden sm:inline">Effects</span>
              </span>
            }
            className="rounded-md border border-line px-2.5 py-1.5 text-sm text-mute hover:text-ink"
          >
            <Switch
              label="Holo cards"
              hint="Tilt and foil shine"
              checked={holo}
              onChange={(v) => set({ holo: v })}
            />
            <Switch
              label="Motion background"
              hint="Animated flow field"
              checked={background}
              onChange={(v) => set({ background: v })}
            />
          </Popover>
          {user ? (
            <Popover
              label={
                <span className="flex items-center gap-2">
                  <span
                    className="grid h-7 w-7 place-items-center rounded-full bg-gradient-to-br from-accent to-accent2 text-sm font-bold uppercase text-bg"
                    aria-hidden
                  >
                    {user.username[0]}
                  </span>
                  <span className="hidden max-w-32 truncate text-sm text-ink sm:inline">{user.username}</span>
                </span>
              }
              className="rounded-full border border-line py-1 pl-1 pr-1 hover:border-mute sm:pr-3"
            >
              <div className="mb-2 border-b border-line pb-2 text-sm">
                <div className="font-medium">{user.username}</div>
                {user.isAdmin && <div className="text-xs text-mute">Administrator</div>}
              </div>
              <Link
                to="/settings"
                className="block w-full rounded-md px-2 py-1.5 text-left text-sm text-mute hover:bg-raised hover:text-ink"
              >
                Settings
              </Link>
              <button
                onClick={() => void logout()}
                className="w-full rounded-md px-2 py-1.5 text-left text-sm text-mute hover:bg-raised hover:text-ink"
              >
                Sign out
              </button>
            </Popover>
          ) : (
            <Link
              to="/login"
              className="rounded-md bg-gradient-to-r from-accent to-accent2 px-3.5 py-1.5 text-sm font-semibold text-bg"
            >
              Sign in
            </Link>
          )}
        </div>
      </div>
    </header>
  );
}

/** Keeps the game socket open exactly while someone is signed in. */
function SocketLifecycle() {
  const user = useAuth((s) => s.user);
  const { connect, disconnect } = useSocket();
  useEffect(() => {
    if (user && !user.mustChangePassword) connect();
    else disconnect();
  }, [user, connect, disconnect]);
  return null;
}

/**
 * Says so when the game connection is down. Waits a moment before appearing, so a normal page load (which opens the
 * socket) does not flash it, and offers a way back when the session itself has ended.
 */
function ConnectionBanner() {
  const user = useAuth((s) => s.user);
  const status = useSocket((s) => s.status);
  const [late, setLate] = useState(false);
  const down = !!user && status !== 'open' && status !== 'idle';
  useEffect(() => {
    if (!down) return void setLate(false);
    const t = setTimeout(() => setLate(true), status === 'denied' ? 0 : 1000);
    return () => clearTimeout(t);
  }, [down, status]);
  if (!down || !late) return null;
  return (
    <div
      className="fixed inset-x-0 top-14 z-40 bg-pink/15 px-4 py-1.5 text-center text-sm text-pink backdrop-blur"
      role="status"
    >
      {status === 'denied' ? (
        <>
          Your session has ended.{' '}
          <Link className="underline" to="/login">
            Sign in again
          </Link>
        </>
      ) : (
        'Connection lost. Reconnecting…'
      )}
    </div>
  );
}

/** Server errors (a full table, a bad code…) as a short-lived message at the bottom of the screen. */
function ErrorToast() {
  const { error, dismissError } = useSocket();
  useEffect(() => {
    if (!error) return;
    const t = setTimeout(dismissError, 6000);
    return () => clearTimeout(t);
  }, [error, dismissError]);
  if (!error) return null;
  return (
    <div
      className="fixed bottom-4 left-1/2 z-50 flex max-w-[90vw] -translate-x-1/2 items-center gap-3 rounded-xl border border-pink/40 bg-surface px-4 py-2.5 text-sm shadow-xl"
      role="alert"
    >
      {errorText(error.code, error.message)}
      <button className="text-mute hover:text-ink" onClick={dismissError} aria-label="Dismiss">
        ✕
      </button>
    </div>
  );
}

/** After an administrator's reset, the only thing on offer is choosing a new password. */
function Gate({ children }: { children: ReactNode }) {
  const must = useAuth((s) => s.user?.mustChangePassword);
  return must ? <NewPasswordPage /> : <>{children}</>;
}

export default function App() {
  const load = useAuth((s) => s.load);
  useEffect(() => void load(), [load]);
  return (
    <BrowserRouter>
      <FlowField />
      <SocketLifecycle />
      <ErrorToast />
      <ConnectionBanner />
      <Gate>
        <Nav />
        <main>
          <Routes>
            <Route path="/" element={<Navigate to="/cards" replace />} />
            <Route path="/cards" element={<CardsPage />} />
            <Route path="/collection" element={<CollectionPage />} />
            <Route path="/collection/:username" element={<CollectionPage />} />
            <Route path="/players" element={<PlayersPage />} />
            <Route path="/admin" element={<AdminPage />} />
            <Route path="/decks" element={<DecksPage />} />
            <Route path="/decks/:id" element={<DeckEditorPage />} />
            <Route path="/play" element={<PlayPage />} />
            <Route path="/settings" element={<SettingsPage />} />
            <Route path="/join/:code" element={<JoinPage />} />
            <Route path="/table" element={<TablePage />} />
            <Route path="/login" element={<LoginPage />} />
            <Route path="*" element={<p className="p-10 text-center text-mute">Nothing here.</p>} />
          </Routes>
        </main>
      </Gate>
    </BrowserRouter>
  );
}
