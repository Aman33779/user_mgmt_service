# ---------- Stage 1: Build ----------
FROM node:24-alpine AS build
WORKDIR /app
RUN corepack enable && corepack prepare pnpm@10.33.0 --activate

# Erst nur die Paketdateien kopieren: der Install-Layer bleibt gecacht, solange sich die Abhaengigkeiten nicht aendern
COPY package.json pnpm-lock.yaml pnpm-workspace.yaml ./
RUN pnpm install --frozen-lockfile

# NEXT_PUBLIC_* baut Next.js beim Build fest ein, deshalb Build-Argument statt Laufzeit-ENV
ARG NEXT_PUBLIC_API_URL
ENV NEXT_PUBLIC_API_URL=${NEXT_PUBLIC_API_URL} \
    NEXT_TELEMETRY_DISABLED=1
COPY . .
RUN pnpm build

# ---------- Stage 2: Runtime ----------
FROM node:24-alpine
WORKDIR /app

# Docker setzt HOSTNAME auf die Container-ID, Next.js soll aber auf allen Interfaces lauschen
ENV HOSTNAME=0.0.0.0

# Nur der standalone-Server und die statischen Dateien; 1000 ist der vorhandene Non-Root-User "node" des Base Images
COPY --from=build --chown=1000:1000 /app/public ./public
COPY --from=build --chown=1000:1000 /app/.next/standalone ./
COPY --from=build --chown=1000:1000 /app/.next/static ./.next/static

USER 1000:1000
EXPOSE 3000
CMD ["node", "server.js"]
