# syntax=docker/dockerfile:1
# ── Stage 1: build the Vite PWA ───────────────────────────────────────────────
FROM node:22-alpine AS build
WORKDIR /app

COPY package.json package-lock.json ./
COPY packages/pdf-writer/package.json packages/pdf-writer/
RUN npm ci --no-audit --no-fund

COPY . .

# Baked into the bundle at build time. "/api" = same-origin API behind this image's nginx
# (REST at /api/*, WebSocket at /api/ws). Use an absolute URL for a separately hosted API.
ARG VITE_API_URL=/api
ENV VITE_API_URL=${VITE_API_URL}
RUN npx tsc -b && npx vite build

# ── Stage 2: serve static files with nginx ────────────────────────────────────
FROM nginx:1.27-alpine AS runtime

COPY nginx.conf /etc/nginx/conf.d/default.conf
COPY --from=build /app/dist /usr/share/nginx/html

EXPOSE 80

HEALTHCHECK --interval=30s --timeout=5s --start-period=10s --retries=3 \
  CMD wget -qO- http://127.0.0.1/index.html >/dev/null || exit 1
