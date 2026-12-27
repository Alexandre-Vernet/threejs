FROM node:alpine AS build

WORKDIR /app

# Dépendances (workspaces : client, server, shared)
COPY package*.json ./
COPY client/package.json client/
COPY server/package.json server/
COPY shared/package.json shared/

RUN npm ci

COPY . .

RUN npm run build


FROM nginx:alpine

COPY nginx.conf /etc/nginx/conf.d/default.conf

COPY --from=build /app/client/dist/rivecourt/browser /usr/share/nginx/html

EXPOSE 80
