# Running Contact

Contact is one container (the app) plus Postgres. `docker-compose.yml` starts both.

## Quick start

`docker-compose.yml` is the only file you need. Copy it to your server (or clone the repository) and start it:

```sh
docker compose up -d                # pulls ghcr.io/s0ms4n/contact and postgres, then starts both
```

Open `http://<your-server>:8420`. Check it is healthy with `docker compose ps` (the app shows `healthy` after a few
seconds) or `curl http://localhost:8420/api/health`.

**Create your account first.** The first account to register becomes the administrator. If the server is reachable by
other people (a public address), register before you share it. To stop anyone else registering afterwards, set
`SIGNUP=closed` (see below) and restart; existing accounts keep working.

### Versions and registry access

`latest` follows the newest release. To stay on one version, set `CONTACT_IMAGE=ghcr.io/s0ms4n/contact:1.0.0` in a
`.env` file next to the compose file. Images are built for `linux/amd64` and `linux/arm64` (Raspberry Pi 4/5, Apple
silicon servers).

If the image's package on GitHub is still private, sign in to the registry first with a personal access token that has the
`read:packages` scope: `echo "$GITHUB_TOKEN" | docker login ghcr.io -u <your-github-username> --password-stdin`.
A public package needs no login.

### Building from source instead

With the whole repository: `docker compose up -d --build` builds the image from the Dockerfile and uses that.

## Settings

Put these in a `.env` file beside `docker-compose.yml` (every one is optional):

| Variable            | Default                         | Meaning                                                                        |
| ------------------- | ------------------------------- | ------------------------------------------------------------------------------ |
| `CONTACT_PORT`      | `8420`                          | Port on the host (the container itself listens on 3000)                        |
| `POSTGRES_PASSWORD` | `contact`                       | Database password. Change it if the database port could ever be reached        |
| `SIGNUP`            | `open`                          | `closed` stops new registrations (the admin keeps working)                     |
| `SECURE_COOKIES`    | `false`                         | `true` once the site is served over HTTPS                                      |
| `TRUST_PROXY`       | `false`                         | `true` behind a reverse proxy, so login limits see each visitor's real address |
| `ART_SYNC`          | `on`                            | `off` stops background art downloads                                           |
| `CONTACT_IMAGE`     | `ghcr.io/s0ms4n/contact:latest` | Image to run; pin a version such as `...:1.0.0`                                |

The database is not published on a host port, so only the app can reach it.

## Accounts and forgotten passwords

Signed-in people can change their password in **Settings**. If someone forgets theirs, an administrator opens
**Accounts** in the top bar, finds them and chooses **Reset password**. That shows a temporary password once (give it to
the person yourself), signs the account out everywhere and stops the old password working. The next time that person
signs in with the temporary password they can only choose a new one; nothing else in the app opens until they do. You
cannot reset your own password this way (change it in Settings). There is no command-line reset yet, so keep your
administrator password safe; if the only administrator is locked out, the account has to be fixed in the database.

Collections set to public in a person's collection page can be opened by anyone who has the address, without an account.
Private ones look the same as a missing page.

## Card art

Card art is not part of the image. On first start the server downloads each card's picture once, one request every
1.5 seconds, into the `art` volume (about 2,700 files, 175 MB, roughly 70 minutes) and serves it from there. Until a card's
art has arrived the UI shows a placeholder, and asking for a card's art moves it to the front of the queue. The download
survives restarts and never repeats files it already has.

The art is downloaded from the image host named in the card data (the hosts allowed are listed in `ART_HOSTS`), with the
host operator's agreement. The images belong to their rights holders and are not redistributed by this project; they are cached
only on your own server. Set `ART_SYNC=off` to skip downloading. Progress is at `/api/art/status`.

## HTTPS and reverse proxies

Put a reverse proxy in front and set `SECURE_COOKIES=true`. The game uses a WebSocket at `/ws`, so the proxy must pass
WebSocket upgrades. With Caddy that is automatic:

```
contact.example.com {
    reverse_proxy localhost:8420
}
```

With nginx:

```nginx
location / {
    proxy_pass http://127.0.0.1:8420;
    proxy_http_version 1.1;
    proxy_set_header Upgrade $http_upgrade;
    proxy_set_header Connection "upgrade";
    proxy_set_header Host $host;
    proxy_read_timeout 3600s;
}
```

## Backups

Everything that matters is in Postgres (accounts, collections, decks, games in progress, your players' mats and sleeves).
The art volume can be downloaded again.

```sh
docker compose exec -T db pg_dump -U contact contact > contact-backup.sql          # back up
docker compose exec -T db psql -U contact contact < contact-backup.sql             # restore into an empty database
```

## Updating

```sh
docker compose pull && docker compose up -d     # pull the newest image (or one you pinned)
```

Database migrations run by themselves when the app starts. Games in progress are stored as a seed plus the list of moves and
are rebuilt on start, so a restart in the middle of a game costs nothing (players reconnect on their own).

## Without Postgres

The image also works on its own with an embedded database, which is fine for a small group:

```sh
docker build -t contact . && docker run -d -p 8420:3000 -v contact-data:/data contact
```

This keeps the database and the art in the `contact-data` volume (`DATABASE_URL` defaults to `file:/data/pglite`).

## Troubleshooting

- **Page loads but games never connect**: your proxy is not passing WebSockets (see above).
- **"Your session has ended"** right after signing in over HTTPS: set `SECURE_COOKIES=true`, or leave it `false` on plain HTTP.
- **Cards show placeholders**: the art is still downloading (check `/api/art/status`), or `ART_SYNC=off`.
- **Logs**: `docker compose logs -f app`.
