# Aufgabe 5: Deployment auf DigitalOcean

Bei jedem Push auf `main` baut GitHub Actions das Backend- und das Frontend-Image, legt beide in der GitHub Container Registry (GHCR) ab und startet die Container per SSH mit Docker Compose auf dem Droplet.

```
git push main
   └─ GitHub Actions, Job "deploy"
        1. beide Images bauen -> ghcr.io/aman33779/user_mgmt_service[-frontend]:<commit>
        2. .env aus den GitHub Secrets erzeugen
        3. docker-compose.yml + .env per scp aufs Droplet
        4. per ssh: docker compose pull && docker compose up -d
```

Die Images werden in GitHub Actions gebaut und nicht auf dem Droplet, weil der Gradle- und der Next.js-Build viel RAM brauchen. Das kleine Droplet holt nur noch die fertigen Images.

## Schritt 1: Domain

Let's Encrypt braucht einen Namen, der auf die IP des Droplets zeigt. Wir verwenden [DuckDNS](https://www.duckdns.org) (gratis): Subdomain anlegen und die Droplet-IP eintragen. DuckDNS leitet auch alle Unter-Subdomains weiter, also zeigt `traefik.<name>.duckdns.org` automatisch auf dieselbe IP.

## Schritt 2: Droplet erstellen

1. DigitalOcean, **Create > Droplets**
2. Image: **Marketplace > "Docker on Ubuntu"** (Docker und das Compose-Plugin sind schon installiert)
3. Size: Basic, 1 GB RAM reicht
4. Authentication: **SSH Key** (deinen persönlichen Public Key hinzufügen)

## Schritt 3: Droplet vorbereiten (einmalig)

Auf dem PC einen eigenen Schlüssel nur für GitHub Actions erzeugen (Passwort leer lassen):

```powershell
ssh-keygen -t ed25519 -C "github-actions-deploy" -f $HOME\.ssh\do_deploy
```

Auf dem Droplet (`ssh root@<IP>`) einen Deploy-User anlegen, der Docker benutzen darf:

```bash
adduser --disabled-password --gecos "" deploy
usermod -aG docker deploy
mkdir -p /home/deploy/.ssh
nano /home/deploy/.ssh/authorized_keys      # Inhalt von do_deploy.pub einfügen
chown -R deploy:deploy /home/deploy/.ssh
chmod 700 /home/deploy/.ssh && chmod 600 /home/deploy/.ssh/authorized_keys

mkdir -p /opt/user_mgmt_service
chown deploy:deploy /opt/user_mgmt_service

# Firewall: nur SSH, HTTP, HTTPS
ufw allow OpenSSH && ufw allow 80/tcp && ufw allow 443/tcp && ufw --force enable
```

## Schritt 4: Passwort-Hash für das Traefik-Dashboard

```powershell
docker run --rm httpd:2.4-alpine htpasswd -nbB admin "DEIN_DASHBOARD_PASSWORT"
```

Die ganze Ausgabezeile (`admin:$2y$05$....`) ist der Wert für `TRAEFIK_DASHBOARD_AUTH`. In der lokalen `.env` steht sie in einfachen Anführungszeichen, damit Compose die `$` nicht ersetzt.

## Schritt 5: GitHub Secrets anlegen

**Settings > Secrets and variables > Actions > New repository secret**. Die Variablen sind dieselben wie in [`.env.example`](../.env.example), dazu kommen die drei SSH-Secrets:

| Secret | Wert |
|---|---|
| `SSH_HOST` | IP des Droplets |
| `SSH_USER` | `deploy` |
| `SSH_PRIVATE_KEY` | ganzer Inhalt von `$HOME\.ssh\do_deploy` (ohne `.pub`, inkl. BEGIN- und END-Zeile) |
| `DOMAIN` | z. B. `gruppe1abbts.duckdns.org` |
| `ACME_EMAIL` | E-Mail für Let's Encrypt |
| `TRAEFIK_DASHBOARD_AUTH` | Ausgabe aus Schritt 4, **ohne** Anführungszeichen |
| `POSTGRES_DB`, `POSTGRES_USER`, `POSTGRES_PASSWORD` | Datenbank (starkes Passwort) |
| `JWT_ISSUER`, `JWT_SECRET`, `JWT_EXPIRATION_MILLIS` | JWT-Konfiguration (langes Secret) |
| `SPRING_JPA_HIBERNATE_DDL_AUTO` | `update` (mit `create` wird die DB bei jedem Neustart geleert) |

In den Passwörtern für Postgres und JWT keine `$`, `'` oder `"` verwenden, damit die `.env` sauber gelesen wird.

## Schritt 6: Pushen und testen

Nach dem Push läuft im Tab **Actions** der Job `deploy` (manuell auch über **Run workflow**).

```powershell
curl.exe -I http://<DOMAIN>/login                 # 301 Redirect auf https
curl.exe https://<DOMAIN>/api/users/...           # Backend-Endpunkt aus der Postman-Collection
```

- Frontend: `https://<DOMAIN>`
- Backend: `https://<DOMAIN>/api/users/...`
- Dashboard: `https://traefik.<DOMAIN>` (Browser fragt nach Benutzer und Passwort)
- Logs: `ssh -i $HOME\.ssh\do_deploy deploy@<IP>`, dann `cd /opt/user_mgmt_service && docker compose logs -f`

Das erste Zertifikat kann ein bis zwei Minuten dauern. Bis dahin zeigt der Browser eine Zertifikatswarnung.

## Akzeptanzkriterien

| Kriterium | Umsetzung |
|---|---|
| Deployment auf DigitalOcean Droplet | Ubuntu-Droplet mit Docker, Verzeichnis `/opt/user_mgmt_service` |
| Automatisch bei Push auf `main` | `on: push: branches: [main]` in `.github/workflows/deploy.yml` |
| Docker Compose via SSH | `scp` kopiert `docker-compose.yml` + `.env`, `ssh` führt `docker compose up -d` aus |
| Secrets über GitHub Secrets | `.env` wird im Workflow aus `secrets.*` erzeugt; nichts Geheimes liegt im Repository |
| Öffentlich erreichbar | `https://<DOMAIN>` über Traefik mit Let's-Encrypt-Zertifikat |
| (Zusatz) Dashboard abgesichert | kein `api.insecure`, kein offener Port 8080, nur HTTPS mit BasicAuth |
