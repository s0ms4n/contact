# Third-party dependencies

Only free dependencies under permissive licenses (MIT, Apache-2.0, BSD, ISC) are added. Each is listed here when added.

| Package                        | Used for                                         | License         |
| ------------------------------ | ------------------------------------------------ | --------------- |
| typescript                     | type checking                                    | Apache-2.0      |
| vitest                         | tests                                            | MIT             |
| prettier                       | formatting                                       | MIT             |
| zod                            | validation (shared schemas)                      | MIT             |
| fastify, @fastify/cookie       | HTTP server, cookies                             | MIT             |
| drizzle-orm, drizzle-kit       | database access, migrations                      | Apache-2.0, MIT |
| postgres (postgres.js)         | production Postgres driver                       | Unlicense       |
| @electric-sql/pglite           | embedded Postgres for tests and local dev        | Apache-2.0      |
| @node-rs/argon2                | password hashing                                 | MIT             |
| tsx                            | run TypeScript in dev                            | MIT             |
| @fastify/websocket             | WebSocket endpoint                               | MIT             |
| ws                             | WebSocket implementation (also the test client)  | MIT             |
| react, react-dom               | web UI                                           | MIT             |
| react-router                   | web routing                                      | MIT             |
| zustand                        | web state                                        | MIT             |
| vite, @vitejs/plugin-react     | web dev server and build                         | MIT             |
| tailwindcss, @tailwindcss/vite | web styling                                      | MIT             |
| @playwright/test               | browser end-to-end tests (dev only, not shipped) | Apache-2.0      |
