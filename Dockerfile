# Образ фронтенда TariffScope: сборка React (Vite) и раздача через nginx
ARG REGISTRY=mirror.gcr.io/library
# Этап 1 — сборка
FROM ${REGISTRY}/node:20-alpine AS build
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci
COPY index.html tsconfig.json vite.config.ts ./
COPY src ./src
COPY public ./public
RUN npm run build

# Этап 2 — готовые файлы в nginx (в итоговом образе нет Node.js и исходников)
FROM ${REGISTRY}/nginx:1.27-alpine
COPY nginx.conf /etc/nginx/conf.d/default.conf
COPY --from=build /app/dist /usr/share/nginx/html
EXPOSE 80
