# syntax=docker/dockerfile:1

# ---- build: install everything, build the web app, then drop the dev-only packages
FROM node:26-bookworm-slim AS build
WORKDIR /app
COPY package.json package-lock.json ./
COPY packages/engine/package.json packages/engine/
COPY packages/shared/package.json packages/shared/
COPY apps/server/package.json apps/server/
COPY apps/web/package.json apps/web/
RUN npm ci
COPY . .
RUN npm run build && npm prune --omit=dev

# ---- run: the server, the built web app and the card data, on one port
FROM node:26-bookworm-slim
ENV NODE_ENV=production \
    PORT=3000 \
    HOST=0.0.0.0 \
    DATABASE_URL=file:/data/pglite \
    ART_DIR=/data/art \
    CARD_DATA_DIR=/app/data/cards \
    WEB_DIR=/app/apps/web/dist
WORKDIR /app/apps/server
COPY --from=build --chown=node:node /app /app
# /data/art must exist and belong to `node`: a fresh named volume copies the ownership of the path it is mounted on
RUN mkdir -p /data/art && chown -R node:node /data
VOLUME /data
USER node
EXPOSE 3000
HEALTHCHECK --interval=30s --timeout=5s --start-period=40s --retries=3 \
  CMD node -e "fetch('http://127.0.0.1:'+process.env.PORT+'/api/health').then(r=>process.exit(r.ok?0:1),()=>process.exit(1))"
CMD ["npx", "tsx", "src/main.ts"]
