# syntax=docker/dockerfile:1
# fudd: the server (apps/api) and the web app (apps/web) in one small image.
#
#   docker compose up -d        (see compose.yaml and docs/self-host.md)
#
# Data lives in the volume at /data. The server runs as the image's non-root `node` user.

ARG NODE_VERSION=22

FROM node:${NODE_VERSION}-bookworm-slim AS base
ENV CI=true
RUN npm install --global pnpm@10.32.1

# better-sqlite3 is a native module. It downloads a prebuilt binary for this exact image
# (Debian, glibc, this Node version); the compilers are the fallback when none fits.
FROM base AS native
RUN apt-get update \
  && apt-get install -y --no-install-recommends python3 make g++ \
  && rm -rf /var/lib/apt/lists/*

# The server's production packages only.
FROM native AS api-deps
WORKDIR /app
COPY apps/api/package.json apps/api/pnpm-lock.yaml ./
RUN pnpm install --prod --frozen-lockfile

# The server, compiled to dist/.
FROM native AS api-build
WORKDIR /app
COPY apps/api/package.json apps/api/pnpm-lock.yaml ./
RUN pnpm install --frozen-lockfile
COPY apps/api/tsconfig.json apps/api/tsconfig.build.json ./
COPY apps/api/src ./src
RUN pnpm build

# The web app, built to static files.
FROM base AS web-build
WORKDIR /app
COPY apps/web/package.json apps/web/pnpm-lock.yaml ./
RUN pnpm install --frozen-lockfile
COPY apps/web/ ./
RUN pnpm build

# Runtime: Node and the built files, nothing else. Built on the same Debian and Node version
# as the stages above, so better-sqlite3's binary matches.
FROM node:${NODE_VERSION}-bookworm-slim
ENV NODE_ENV=production \
    HOST=0.0.0.0 \
    PORT=8787 \
    FUDD_DB_PATH=/data/fudd.db \
    FUDD_APP_DIR=/data/app
WORKDIR /app/api
COPY --from=api-deps /app/node_modules ./node_modules
COPY --from=api-build /app/dist ./dist
COPY apps/api/package.json ./
# The server looks for the web app at ../web/dist (FUDD_WEB_DIST's default).
COPY --from=web-build /app/dist /app/web/dist
# A new named volume copies this folder's owner, so the server can write its database there.
RUN mkdir -p /data && chown node:node /data
USER node
VOLUME ["/data"]
EXPOSE 8787
HEALTHCHECK --interval=30s --timeout=5s --start-period=15s --retries=3 \
  CMD ["node", "-e", "fetch('http://127.0.0.1:' + (process.env.PORT || 8787) + '/api/health').then((r) => process.exit(r.ok ? 0 : 1), () => process.exit(1))"]
CMD ["node", "dist/main.js"]
