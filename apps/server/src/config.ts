export interface Config {
  port: number;
  host: string;
  databaseUrl: string;
  /** 'open': anyone can register. 'closed': only the first (admin) account can. */
  signup: 'open' | 'closed';
  secureCookies: boolean;
  cardDataDir: string;
  /** Where cached card art lives (a Docker volume). */
  artDir: string;
  /** 'on' downloads all art slowly in the background on start; 'off' only serves what's already there. */
  artSync: 'on' | 'off';
  /** Pause between requests to the art source. */
  artDelayMs: number;
  /** Hosts art may be fetched from (SSRF guard). */
  artHosts: string[];
  /** The built web app to serve (apps/web/dist). Ignored when it does not exist. */
  webDir: string;
  /** Trust X-Forwarded-For from a reverse proxy, so rate limits see the real client address. */
  trustProxy?: boolean;
  /** Debounce before game logs are written to the database. */
  tableSaveDelayMs: number;
}

export function loadConfig(env: NodeJS.ProcessEnv = process.env): Config {
  return {
    port: Number(env.PORT ?? 3000),
    host: env.HOST ?? '0.0.0.0',
    databaseUrl: env.DATABASE_URL ?? 'file:./data/pglite',
    signup: env.SIGNUP === 'closed' ? 'closed' : 'open',
    secureCookies: env.SECURE_COOKIES === 'true',
    trustProxy: env.TRUST_PROXY === 'true',
    cardDataDir: env.CARD_DATA_DIR ?? '../../data/cards',
    artDir: env.ART_DIR ?? './data/art',
    webDir: env.WEB_DIR ?? '../web/dist',
    artSync: env.ART_SYNC === 'off' ? 'off' : 'on',
    tableSaveDelayMs: 400,
    artDelayMs: Math.max(250, Number(env.ART_DELAY_MS ?? 1500)),
    artHosts: (env.ART_HOSTS ?? 'fls-a2841c3f-fe05-483e-b40d-dfcab0102e85.laravel.cloud')
      .split(',')
      .map((h) => h.trim())
      .filter(Boolean),
  };
}
