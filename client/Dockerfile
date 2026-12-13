# Сборка Mini App и раздача через Caddy (вместе с HTTPS и прокси на API).
# Контекст сборки — корень репозитория: клиент берёт логику шкалы из server/src/domain.
FROM node:22-alpine AS build
WORKDIR /repo
COPY server/src/domain ./server/src/domain
COPY client/package.json client/package-lock.json ./client/
RUN cd client && npm ci
COPY client ./client
ARG VITE_API_URL=
RUN cd client && npm run build

FROM caddy:2-alpine
COPY --from=build /repo/client/dist /srv/app
