import { Link, Navigate } from 'react-router';
import { btnGhost } from '../components/ui';
import { useSocket } from '../lib/socket';
import { useAuth } from '../lib/store';

/** Placeholder for the game table (built in the next slice): enough to see that a game started and to leave it. */
export function TablePage() {
  const { user, loaded } = useAuth();
  const { table, game, send } = useSocket();
  if (!loaded) return null;
  if (!user) return <Navigate to="/login" state={{ from: '/table' }} replace />;
  if (!table || table.phase === 'lobby') return <Navigate to="/play" replace />;
  const v = game?.view;
  return (
    <div className="mx-auto max-w-3xl px-4 pt-8">
      <h1 className="text-2xl font-bold">Game {table.phase === 'over' ? 'over' : 'in progress'}</h1>
      <p className="mt-2 text-mute" data-testid="table-status">
        {v ? `Turn ${v.turn.n} · ${v.status}` : 'Loading the table…'}
      </p>
      <div className="mt-6 flex gap-2">
        <button className={btnGhost} onClick={() => send({ t: 'table.leave' })}>
          {table.phase === 'over' ? 'Leave table' : 'Leave and concede'}
        </button>
        {table.phase === 'over' && (
          <button className={btnGhost} onClick={() => send({ t: 'table.rematch' })}>
            Rematch
          </button>
        )}
        <Link className={btnGhost} to="/play">
          Lobby
        </Link>
      </div>
    </div>
  );
}
