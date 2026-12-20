import { useEffect, useState } from 'react';
import { Link, Navigate } from 'react-router';
import { api } from '../lib/api';
import { useAuth } from '../lib/store';

interface Player {
  username: string;
  distinct: number;
  copies: number;
}

/** Everyone on this server who has chosen to share their collection, with a search box. */
export function PlayersPage() {
  const { user, loaded } = useAuth();
  const [q, setQ] = useState('');
  const [players, setPlayers] = useState<Player[] | null>(null);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    if (!user) return;
    let current = true;
    const t = setTimeout(
      () => {
        api<{ players: Player[] }>(`/api/players?q=${encodeURIComponent(q.trim())}`).then(
          (r) => current && (setPlayers(r.players), setFailed(false)),
          () => current && setFailed(true),
        );
      },
      players === null ? 0 : 200,
    );
    return () => {
      current = false;
      clearTimeout(t);
    };
    // `players` is only read to skip the delay on the first load
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [q, user]);

  if (!loaded) return null;
  if (!user) return <Navigate to="/login" state={{ from: '/players' }} replace />;

  return (
    <div className="mx-auto max-w-3xl px-4 pb-16 pt-6">
      <h1 className="text-2xl font-bold">Players</h1>
      <p className="mt-1 text-sm text-mute">
        Collections that other players on this server have chosen to share. Yours is{' '}
        <Link to="/collection" className="text-accent2 hover:underline">
          set in your collection
        </Link>
        .
      </p>
      <input
        value={q}
        onChange={(e) => setQ(e.target.value)}
        placeholder="Search players"
        aria-label="Search players"
        autoComplete="off"
        className="mt-4 w-full rounded-lg border border-line bg-surface px-3 py-2 outline-none focus:border-accent"
      />
      {failed && (
        <p className="mt-6 text-pink" role="alert">
          Could not load the player list.
        </p>
      )}
      {players && !players.length && !failed && (
        <p className="mt-8 text-center text-mute" data-testid="no-players">
          {q.trim()
            ? `No shared collections match “${q.trim()}”.`
            : 'Nobody else has shared a collection yet. Collections are shared by default, so they will show up here once other players join.'}
        </p>
      )}
      <ul className="mt-4 grid gap-3 sm:grid-cols-2" aria-busy={players === null}>
        {players?.map((p) => (
          <li key={p.username}>
            <Link
              to={`/collection/${encodeURIComponent(p.username)}`}
              className="flex items-center gap-3 rounded-2xl border border-line bg-surface/85 p-3 backdrop-blur transition-colors hover:border-accent/60"
            >
              <span className="grid h-10 w-10 shrink-0 place-items-center rounded-full bg-gradient-to-br from-accent to-accent2 text-lg font-bold text-bg">
                {p.username[0]!.toUpperCase()}
              </span>
              <span className="min-w-0 flex-1">
                <span className="block truncate font-semibold">{p.username}</span>
                <span className="block text-sm text-mute">
                  {p.distinct} different card{p.distinct === 1 ? '' : 's'} · {p.copies} cop
                  {p.copies === 1 ? 'y' : 'ies'}
                </span>
              </span>
              <span className="text-sm text-accent2">View ▸</span>
            </Link>
          </li>
        ))}
      </ul>
    </div>
  );
}
