# Aufgabe 6 – Frontend (Next.js) containerisieren

Das bereitgestellte Frontend [yagan93/auth_portal](https://github.com/yagan93/auth_portal) liegt im Ordner `frontend/`
und läuft als zusätzlicher Service im bestehenden Docker-Compose-Setup hinter Traefik.

## Architektur

```
Browser ──HTTPS──> Traefik (:443, Let's Encrypt)
                     ├── Host(DOMAIN) && PathPrefix(/api/users) ──> backend:8080   (StripPrefix /api)
                     ├── Host(DOMAIN)                           ──> frontend:3000  (Next.js)
                     └── Host(traefik.DOMAIN)                   ──> Dashboard (BasicAuth)

frontend (Next.js-Server) ──http://backend:8080──> backend   (internes Docker-Netz "proxy")
backend ──> postgres                                         (internes Netz "backend")
```

| Akzeptanzkriterium | Umsetzung |
|---|---|
| Frontend via Dockerfile containerisiert | `frontend/Dockerfile` (Multi-Stage: build → runtime, Non-Root-User `node` (1000) aus dem Base Image, `output: "standalone"`) |
| Zusätzlicher Service in Compose | Service `frontend` in `docker-compose.yml` |
| Routing über Traefik | Router `frontend` (`Host(DOMAIN)`), Router `backend` (`Host(DOMAIN) && PathPrefix(/api/users)`) |
| HTTPS + Kommunikation mit Backend | Zertifikat via Let's Encrypt; Browser → `https://DOMAIN/api/users/...`, Next.js-Server → `http://backend:8080` |
| Pipeline erweitert | `.github/workflows/deploy.yml` baut und pusht zusätzlich `ghcr.io/aman33779/user_mgmt_service-frontend` |
| Registrieren und Login | `/signup` und `/login` |

## Wichtige Entscheidungen

### 1. Warum das Backend jetzt nur noch auf `/api/users` hört
Das Frontend hat eigene API-Routen: `/api/login`, `/api/me`, `/api/logout` (Next.js Route Handlers).
Mit der alten Regel `PathPrefix(/api)` hätte Traefik diese Anfragen ans Backend geschickt, und der Login wäre kaputt.
Alle Backend-Endpunkte beginnen mit `/users`, also reicht `PathPrefix(/api/users)`. Die bestehenden URLs
(z. B. `https://DOMAIN/api/users/register`) funktionieren weiterhin. Traefik gibt der längeren Regel automatisch
die höhere Priorität, deshalb gewinnt der Backend-Router gegenüber `Host(DOMAIN)` des Frontends.

### 2. `NEXT_PUBLIC_API_URL` ist ein Build-Argument
Variablen mit `NEXT_PUBLIC_` baut Next.js **beim Build** fest in den JavaScript-Code ein. Sie zur Laufzeit
per `environment:` zu setzen, hat keine Wirkung. Deshalb wird sie als `ARG` im Dockerfile bzw. als `build-args`
in der Pipeline übergeben: `https://<DOMAIN>/api`.

### 3. Server-seitige Aufrufe über das interne Netz (`BACKEND_INTERNAL_URL`)
`/api/login` und `/api/me` laufen im Next.js-Container und rufen das Backend auf. In
`frontend/app/api/login/route.ts` und `frontend/app/api/me/route.ts` wurde dafür eine Zeile ergänzt:
`process.env.BACKEND_INTERNAL_URL ?? process.env.NEXT_PUBLIC_API_URL`. In Compose ist
`BACKEND_INTERNAL_URL=http://backend:8080` gesetzt. So bleibt dieser Verkehr im Docker-Netz und geht nicht über das
Internet zurück auf den eigenen Server.

### 4. Gleiche Domain für Frontend und Backend
Frontend und Backend liegen unter derselben Domain. Dadurch gibt es keine CORS-Probleme und das JWT-Cookie gilt für die ganze Seite.

## Lokal testen

```powershell
docker compose build frontend
docker compose up -d
docker compose ps
```

Danach `https://<DOMAIN>/signup` öffnen, Benutzer registrieren, unter `/login` einloggen → Weiterleitung auf `/dashboard`
mit Name und E-Mail unten links.

## Deployment

Push auf `main` → GitHub Actions baut beide Images (Details in [DEPLOYMENT.md](DEPLOYMENT.md)), kopiert `docker-compose.yml` + `.env` auf das Droplet und startet
alles mit `docker compose pull && docker compose up -d --no-build`. Es braucht **keine neuen Secrets**: Die
Frontend-URL wird aus dem bestehenden Secret `DOMAIN` gebildet.
