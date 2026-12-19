export interface Config {
  port: number;
  host: string;
  databaseUrl: string;
  /** 'open': anyone can register. 'closed': only the first (admin) account can. */
  signup: 'open' | 'closed';
  secureCookies: boolean;
  cardDataDir: string;
}

export function loadConfig(env: NodeJS.ProcessEnv = process.env): Config {
  return {
    port: Number(env.PORT ?? 3000),
    host: env.HOST ?? '0.0.0.0',
    databaseUrl: env.DATABASE_URL ?? 'file:./data/pglite',
    signup: env.SIGNUP === 'closed' ? 'closed' : 'open',
    secureCookies: env.SECURE_COOKIES === 'true',
    cardDataDir: env.CARD_DATA_DIR ?? '../../data/cards',
  };
}
