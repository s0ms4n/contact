import { useEffect, useState } from 'react';
import { assetUrl, useLook } from '../lib/appearance';

/**
 * A player's profile picture, round; their initial on a coloured disc if they have not set one. `name` is the username
 * (use "?" for an empty seat).
 */
export function Avatar({
  name,
  size = 32,
  dim = false,
  className = '',
}: {
  name: string;
  size?: number;
  dim?: boolean;
  className?: string;
}) {
  const real = !!name && name !== '?';
  useEffect(() => {
    if (real) void useLook.getState().load(name);
  }, [real, name]);
  const version = useLook((s) => (real ? s.by[name]?.avatar : null)) ?? null;
  const [broken, setBroken] = useState(false);
  useEffect(() => setBroken(false), [version]);
  const box = { width: size, height: size, fontSize: size * 0.45 };
  if (version && !broken)
    return (
      <img
        src={assetUrl(name, 'avatar', version)}
        alt=""
        aria-hidden
        draggable={false}
        data-testid="avatar-img"
        className={`shrink-0 rounded-full bg-raised object-cover ${className}`}
        style={box}
        onError={() => setBroken(true)}
      />
    );
  return (
    <span
      aria-hidden
      className={`grid shrink-0 place-items-center rounded-full font-bold uppercase ${dim ? 'bg-raised text-mute' : 'bg-gradient-to-br from-accent to-accent2 text-bg'} ${className}`}
      style={box}
    >
      {name[0] ?? '?'}
    </span>
  );
}
