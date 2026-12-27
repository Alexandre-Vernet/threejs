# Serveur multijoueur de Rivecourt (Node). Contexte de build : la racine du dépôt.
FROM node:24-alpine AS build

WORKDIR /app

COPY package*.json ./
COPY client/package.json client/
COPY server/package.json server/
COPY shared/package.json shared/

RUN npm ci --workspace server --workspace shared

COPY shared shared
COPY server server

RUN npm run build -w server


FROM node:24-alpine

WORKDIR /app

ENV NODE_ENV=production \
    PORT=3001 \
    DB_PATH=/data/rivecourt.db \
    BACKUP_DIR=/data/backups

COPY --from=build /app/server/dist/index.cjs ./index.cjs

# Profils des joueurs (SQLite) : à monter sur un volume pour survivre aux mises à jour
RUN mkdir -p /data && chown node:node /data
VOLUME /data

USER node

EXPOSE 3001

HEALTHCHECK --interval=30s --timeout=3s --start-period=5s \
  CMD wget -qO- http://127.0.0.1:3001/health || exit 1

CMD ["node", "index.cjs"]
