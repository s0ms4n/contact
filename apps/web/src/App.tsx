import { useEffect, useState } from 'react';
import { BrowserRouter, Link, NavLink, Navigate, Route, Routes } from 'react-router';
import { FlowField } from './components/FlowField';
import { api } from './lib/api';
import { useAuth, useSettings } from './lib/store';
import { CardsPage } from './pages/Cards';
import { CollectionPage } from './pages/Collection';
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

function Nav() {
  const { user, logout } = useAuth();
  const { holo, background, set } = useSettings();
  const link = ({ isActive }: { isActive: boolean }) =>
    `rounded-md px-3 py-1.5 text-sm ${isActive ? 'bg-raised text-ink' : 'text-mute hover:text-ink'}`;
  return (
    <header className="sticky top-0 z-30 border-b border-line bg-bg/80 backdrop-blur">
      <div className="mx-auto flex h-14 max-w-[1500px] items-center gap-4 px-4">
        <Link
          to="/"
          className="bg-gradient-to-r from-accent to-accent2 bg-clip-text text-xl font-extrabold text-transparent"
        >
          Contact
        </Link>
        <nav className="flex gap-1">
          <NavLink to="/cards" className={link}>
            Cards
          </NavLink>
          {user && (
            <NavLink to="/collection" className={link}>
              Collection
            </NavLink>
          )}
        </nav>
        <div className="ml-auto flex items-center gap-3">
          <ArtProgress />
          <label
            className="hidden cursor-pointer items-center gap-1.5 text-xs text-mute md:flex"
            title="Tilt and shine on cards"
          >
            <input type="checkbox" checked={holo} onChange={(e) => set({ holo: e.target.checked })} /> Holo
          </label>
          <label
            className="hidden cursor-pointer items-center gap-1.5 text-xs text-mute md:flex"
            title="Animated background"
          >
            <input
              type="checkbox"
              checked={background}
              onChange={(e) => set({ background: e.target.checked })}
            />{' '}
            Motion
          </label>
          {user ? (
            <>
              <span className="text-sm text-mute">{user.username}</span>
              <button
                onClick={() => void logout()}
                className="rounded-md border border-line px-3 py-1.5 text-sm text-mute hover:text-ink"
              >
                Sign out
              </button>
            </>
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

export default function App() {
  const load = useAuth((s) => s.load);
  useEffect(() => void load(), [load]);
  return (
    <BrowserRouter>
      <FlowField />
      <Nav />
      <main>
        <Routes>
          <Route path="/" element={<Navigate to="/cards" replace />} />
          <Route path="/cards" element={<CardsPage />} />
          <Route path="/collection" element={<CollectionPage />} />
          <Route path="/collection/:username" element={<CollectionPage />} />
          <Route path="/login" element={<LoginPage />} />
          <Route path="*" element={<p className="p-10 text-center text-mute">Nothing here.</p>} />
        </Routes>
      </main>
    </BrowserRouter>
  );
}
