# Cloudflare Tunnel + Access (Google-Login) vor FamilyAdmin

Ziel: Niemand erreicht den Server direkt. Jede Anfrage läuft durch Cloudflare, und nur freigeschaltete
Familienmitglieder (Login mit Google oder Einmal-Code per Mail) kommen bis zur App. Das Backend prüft
das Access-Token zusätzlich selbst (`CloudflareAccessFilter`). Der App-Login mit Passwort bleibt
vorerst als zweite Schicht.

```
Browser ──HTTPS──> Cloudflare (Access-Login) ──Tunnel──> cloudflared ──http──> caddy:80 ──> backend / frontends
                                                     (keine offenen Ports auf dem Server)
```

Die Reihenfolge ist wichtig: zuerst Tunnel und Access einrichten und testen, dann den Schalter im
Backend einschalten, zuletzt die Ports schließen.

## 1. Zertifikat prüfen

`*.admin.baier-family.de` liegt zwei Ebenen unter der Zone. Dafür braucht Cloudflare **Advanced
Certificate Manager** (läuft schon für `money.admin…`). Unter *SSL/TLS → Edge Certificates* muss ein
Zertifikat mit `admin.baier-family.de` und `*.admin.baier-family.de` stehen. Fehlt es, dort
eines bestellen.

## 2. Tunnel anlegen

*Zero Trust → Networks → Tunnels → Create a tunnel → Cloudflared*, Name `familyadmin`. Den
**Token** kopieren und auf dem Server in `.env.production` eintragen:

```
CLOUDFLARE_TUNNEL_TOKEN=eyJ...
```

Unter *Public Hostnames* je Host einen Eintrag, alle mit Service **HTTP → `caddy:80`**:

| Hostname |
|---|
| `admin.baier-family.de` |
| `notes.admin.baier-family.de` |
| `documents.admin.baier-family.de` |
| `finance.admin.baier-family.de` |
| `tasks.admin.baier-family.de` |
| `travel.admin.baier-family.de` |
| `sport.admin.baier-family.de` |
| `recipes.admin.baier-family.de` |
| `money.admin.baier-family.de` (Finance) |
| alte Adresse (`APP_LEGACY_DOMAIN`), solange die Weiterleitung noch gebraucht wird |

Cloudflare ersetzt die bestehenden DNS-Einträge dabei durch CNAMEs auf den Tunnel.

## 3. `docker-compose.prod.yml` (von Hand einfügen)

Neuer Dienst, im selben Netz wie Caddy:

```yaml
  cloudflared:
    image: cloudflare/cloudflared:latest   # besser eine konkrete Version pinnen
    restart: unless-stopped
    command: tunnel --no-autoupdate run
    environment:
      TUNNEL_TOKEN: ${CLOUDFLARE_TUNNEL_TOKEN}
    depends_on:
      - caddy
```

Beim `backend` unter `environment:` ergänzen:

```yaml
      CF_ACCESS_ENABLED: ${CF_ACCESS_ENABLED:-false}
      CF_TEAM_DOMAIN: ${CF_TEAM_DOMAIN:-}
      CF_ACCESS_AUD: ${CF_ACCESS_AUD:-}
```

## 4. Caddy auf internes HTTP umstellen

Hinter dem Tunnel macht Cloudflare das HTTPS. Caddy kann ohne offene Ports keine Zertifikate mehr
holen und soll nur noch HTTP auf :80 sprechen. Im `Caddyfile` oben einen globalen Block ergänzen und
vor jede Site-Adresse `http://` setzen:

```
{
    auto_https off
}

http://{$APP_DOMAIN} {
    import app frontend
}
http://notes.{$APP_DOMAIN} { ... }
# … ebenso für alle anderen Hosts, Finance und die alte Adresse
```

Die Security-Header (HSTS usw.) setzt Caddy weiterhin. Danach
`docker compose -f docker-compose.prod.yml up -d cloudflared caddy` und testen, ob alle Hosts über
den Tunnel laden. In Cloudflare *SSL/TLS → Overview* auf **Full** lassen. Beim Tunnel spielt das
keine Rolle, für alte Einträge aber schon.

## 5. Access einrichten

**Login-Methoden** (*Zero Trust → Settings → Authentication*):
- **Google** hinzufügen (OAuth-Client in der Google Cloud Console, Redirect-URL
  `https://<team>.cloudflareaccess.com/cdn-cgi/access/callback`)
- **One-time PIN** aktiv lassen, für alle ohne Google-Konto

**Anwendung „FamilyAdmin“** (*Access → Applications → Add → Self-hosted*):
- Domains: `admin.baier-family.de` und `*.admin.baier-family.de`. Die eigene Anwendung von Finance
  für `money.admin…` ist genauer und hat deshalb weiter Vorrang.
- Session Duration: **1 Monat**, damit die installierte iPhone-App nicht dauernd neu fragt
- Policy 1 „Familie“: Action *Allow*, Include → *Emails*: eure Adressen
- Policy 2 „Skripte“: Action *Service Auth*, Include → *Service Token*: die Tokens aus Schritt 6
- Unter *Overview* den **Application Audience (AUD) Tag** kopieren

**Anwendung „FamilyAdmin öffentlich“** (Self-hosted, Policy Action **Bypass**, Include *Everyone*).
Pfade:
- `*.admin.baier-family.de/api/public/*` (geteilte Rezepte, Fotos)
- `recipes.admin.baier-family.de/share/*` und `recipes.admin.baier-family.de/_next/*` (die
  Rezept-Freigabeseite samt JS/CSS)
- `admin.baier-family.de/api/webhooks/whatsapp` (Meta, erst wenn WhatsApp wieder kommt)
- `admin.baier-family.de/api/trips/ingest/email` (Resend-Webhook, durch eigenes Secret geschützt)

Für die Pfade unter `/api/` muss die Bypass-Liste im Backend gleich sein: Standard von
`CF_ACCESS_BYPASS_PATHS` ist
`/actuator/health,/api/webhooks/whatsapp,/api/public/**,/api/trips/ingest/email`.

## 6. Service Tokens für Mac-Skript und iOS-Shortcut

*Access → Service Auth → Create Service Token*, je eines für `mac-sync` und `ios-health`. Jede
Anfrage dieser Clients schickt dann zusätzlich:

```
CF-Access-Client-Id: <id>.access
CF-Access-Client-Secret: <secret>
```

- `~/familyadmin-sync/inbox.py` (und andere Sync-Skripte): die beiden Header zu den Requests
  ergänzen, die Werte aus einer Datei bzw. aus dem Schlüsselbund lesen, nicht im Code
- iOS-Shortcut Apple Health: in der Aktion „Inhalte von URL abrufen“ zwei Header hinzufügen

Cloudflare tauscht die Header gegen ein signiertes Token, das der Backend-Filter wie ein normales
Login akzeptiert.

## 7. Backend-Prüfung einschalten

In `.env.production`:

```
CF_ACCESS_ENABLED=true
CF_TEAM_DOMAIN=<team>.cloudflareaccess.com
CF_ACCESS_AUD=<AUD-Tag aus Schritt 5>
```

`docker compose -f docker-compose.prod.yml up -d backend`, danach im Log
`Cloudflare Access check on for …` prüfen. Ab jetzt lehnt das Backend jede Anfrage ohne gültiges
Access-Token mit 403 ab. Hinter dem Tunnel nutzt die Login-Sperre `CF-Connecting-IP` als
Client-IP.

## 8. Ports schließen

Erst wenn alles über den Tunnel läuft: in `docker-compose.prod.yml` bei `caddy` den Block `ports:`
entfernen und in der **Hetzner Cloud Firewall** eingehend nur noch SSH (22) erlauben, am besten nur
von euren IPs. 80/443 bleiben zu. `cloudflared` baut die Verbindung von innen nach außen auf.

## Rückweg

`CF_ACCESS_ENABLED=false` setzen, Ports wieder öffnen, im Caddyfile `http://` und `auto_https off`
entfernen, DNS-Einträge wieder auf die Server-IP zeigen lassen.
