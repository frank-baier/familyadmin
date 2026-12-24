# Cloudflare Tunnel + Access (Google-Login) vor FamilyAdmin

Schritt-für-Schritt-Anleitung, um FamilyAdmin hinter Cloudflare zu stellen. Nach jedem Schritt steht
ein **Test**. Erst weitermachen, wenn er passt. Jeder Schritt lässt sich einzeln zurückdrehen (siehe
[Rückweg](#rückweg)).

Geschätzter Aufwand: 1½–2 Stunden, davon rund 10 Minuten Ausfall beim Umstellen der DNS-Einträge
(Schritt 3).

---

## Inhalt

0. [Worum es geht](#0-worum-es-geht)
1. [Voraussetzungen und Zertifikat](#1-voraussetzungen-und-zertifikat)
2. [Login-Methoden: Google und Einmal-Code](#2-login-methoden-google-und-einmal-code)
3. [Tunnel anlegen und DNS umstellen](#3-tunnel-anlegen-und-dns-umstellen)
4. [cloudflared und Caddy auf dem Server](#4-cloudflared-und-caddy-auf-dem-server)
5. [Access-Anwendungen und Regeln](#5-access-anwendungen-und-regeln)
6. [Service Tokens für Mac-Skripte und iOS-Shortcut](#6-service-tokens-für-mac-skripte-und-ios-shortcut)
7. [Backend-Prüfung einschalten](#7-backend-prüfung-einschalten)
8. [Ports schließen](#8-ports-schließen)
9. [Familie einrichten und Alltag](#9-familie-einrichten-und-alltag)
10. [Fehlerbehebung](#10-fehlerbehebung)
11. [Rückweg](#rückweg)
12. [Checkliste](#checkliste)

---

## 0. Worum es geht

### Heute

```
Internet ──HTTPS :443──> Hetzner (Caddy) ──> backend / frontends
```

Jeder im Internet erreicht die Login-Seite und `/api/auth/login` direkt. Bisher schützt nur das
Passwort, seit Commit `52ff147` zusätzlich eine Sperre nach mehreren Fehlversuchen.

### Danach

```
Browser ──HTTPS──> Cloudflare ──(Access: Google / Einmal-Code)──> Tunnel ──> cloudflared ──http──> caddy:80 ──> backend / frontends
                                                                                ▲
                                          die Verbindung wird vom Server aus aufgebaut, keine offenen Ports
```

| Schicht | Schützt gegen |
|---|---|
| **Tunnel, Ports zu** | Angriffe direkt auf die Server-IP, Port-Scans, Umgehen von Cloudflare |
| **Cloudflare (Proxy, DDoS, WAF)** | Überlastung, bekannte Angriffsmuster, Bots |
| **Access mit Google oder Einmal-Code** | Fremde kommen nicht einmal bis zur Login-Seite; Googles 2FA gilt automatisch mit |
| **`CloudflareAccessFilter` im Backend** | Falls Cloudflare doch umgangen wird oder falsch eingestellt ist: ohne gültiges, signiertes Access-Token antwortet das Backend 403 |
| **App-Login mit Passwort und Sperre** | Zweite Schicht; Rechte pro Person und Modul bleiben wie gehabt |

### Was öffentlich bleibt (Bypass)

| Pfad | Warum | Eigener Schutz |
|---|---|---|
| `/api/public/**`, `recipes…/share/*`, `recipes…/_next/*` | Geteilte Rezepte für Gäste | Zufälliger Share-Token |
| `/api/trips/ingest/email` | Webhook von Resend für eingehende Mails | `RESEND_WEBHOOK_SECRET` |
| `/api/webhooks/whatsapp` | Meta-Webhook (erst wenn WhatsApp kommt) | Verify-Token |
| `/actuator/health` | Docker-Healthcheck, nur intern (Caddy leitet `/actuator` gar nicht weiter) | – |

### Kosten

- **Zero Trust Free:** bis 50 Benutzer kostenlos. Ihr nutzt das schon für Finance.
- **Tunnel:** kostenlos.
- **Advanced Certificate Manager:** rund $10 im Monat, schon gebucht für `money.admin…` (siehe Schritt 1).

---

## 1. Voraussetzungen und Zertifikat

### 1.1 Zone und Team

- Die Zone `baier-family.de` liegt bei Cloudflare (für Finance schon so).
- Das Zero-Trust-Team gibt es schon (Finance). Den **Team-Namen** findest du unter
  *Zero Trust → Settings → Custom Pages* bzw. *Settings → General*: `<team>.cloudflareaccess.com`.
  Er wird in Schritt 2 und 7 gebraucht.

### 1.2 Zertifikat für zwei Ebenen unter der Zone

Cloudflares kostenloses Universal-Zertifikat deckt nur `baier-family.de` und `*.baier-family.de`
ab, **nicht** `*.admin.baier-family.de`.

1. *dash.cloudflare.com → baier-family.de → SSL/TLS → Edge Certificates*
2. Nachsehen, ob es ein Zertifikat (Typ *Advanced*) mit diesen Hostnamen gibt:
   - `admin.baier-family.de`
   - `*.admin.baier-family.de`
3. Fehlt eines davon: *Order Advanced Certificate* → Hostnamen eintragen → Certificate Authority
   egal (Let's Encrypt / Google) → Validation *TXT* (Cloudflare setzt den Eintrag selbst) → bestellen.
   Die Ausstellung dauert ein paar Minuten.

**Test:** Status *Active* bei beiden Hostnamen.

### 1.3 SSL-Modus

*SSL/TLS → Overview*: **Full** (nicht *Flexible*). Hinter dem Tunnel ist das egal, für Einträge,
die noch direkt auf den Server zeigen, aber nicht.

---

## 2. Login-Methoden: Google und Einmal-Code

*Zero Trust → Settings → Authentication → Login methods*

> Falls für Finance schon Google eingerichtet ist: nur prüfen, dann weiter mit 2.3.

### 2.1 Google-OAuth-Client anlegen

1. <https://console.cloud.google.com> → oben ein Projekt wählen oder neu anlegen, z. B.
   `familyadmin-login`.
2. *APIs & Services → OAuth consent screen* (heißt inzwischen evtl. *Google Auth Platform →
   Branding / Audience*):
   - User Type **External**
   - App-Name `Baier Family Login`, Support-Mail: deine Adresse
   - Scopes: nichts hinzufügen (Cloudflare fragt nur `openid`, `email`, `profile`)
   - Audience / Publishing status: **In production** setzen. Im Modus *Testing* kommen nur
     eingetragene Test-Benutzer durch. Eine Prüfung durch Google ist nicht nötig, weil keine
     sensiblen Scopes verwendet werden.
3. *APIs & Services → Credentials → Create credentials → OAuth client ID*
   - Application type **Web application**, Name `Cloudflare Access`
   - Authorized JavaScript origins: `https://<team>.cloudflareaccess.com`
   - Authorized redirect URIs: `https://<team>.cloudflareaccess.com/cdn-cgi/access/callback`
   - *Create* → **Client ID** und **Client secret** kopieren

### 2.2 In Cloudflare eintragen

*Login methods → Add new → Google* → Client ID und Secret einfügen → *Save* → **Test** klicken.
Es muss ein Google-Login aufgehen und danach „Your connection works!“ erscheinen.

### 2.3 Einmal-Code (One-time PIN)

*Login methods → Add new → One-time PIN* (falls noch nicht da). Wer kein Google-Konto hat oder
nehmen will, bekommt einen 6-stelligen Code per Mail. Freigeschaltet werden trotzdem nur die
Adressen aus der Policy in Schritt 5.

---

## 3. Tunnel anlegen und DNS umstellen

### 3.1 Tunnel erstellen

1. *Zero Trust → Networks → Tunnels → Create a tunnel*
2. Typ **Cloudflared** → Name `familyadmin` → *Save tunnel*
3. Auf der Seite „Install and run connectors“ **Docker** wählen. Aus dem angezeigten Befehl nur den
   langen **Token** nach `--token` kopieren (beginnt mit `eyJ…`).
4. Das Fenster offen lassen oder später über *Configure* zurückkommen.

Den Token auf dem Server ablegen. Diese Datei ändert nur der Mensch, nicht Claude:

```bash
ssh root@178.104.152.16
cd /root/familyadmin
cp .env.production .env.bak-$(date +%Y%m%d-%H%M)
echo 'CLOUDFLARE_TUNNEL_TOKEN=eyJ...' >> .env.production
chmod 600 .env.production
```

### 3.2 Public Hostnames

Cloudflare legt einen Hostnamen nur an, wenn es noch **keinen** DNS-Eintrag mit diesem Namen gibt.
Deshalb pro Host: zuerst den alten A/AAAA-Eintrag löschen, dann sofort den Hostnamen im Tunnel
anlegen. Ab hier ist der jeweilige Host weg, bis Schritt 4 läuft. Also 3.2 und 4 direkt
hintereinander machen, am besten abends.

1. *dash.cloudflare.com → baier-family.de → DNS → Records*: einen Screenshot der aktuellen Einträge
   machen (für den Rückweg)
2. Für jeden Host unten: A/AAAA-Eintrag löschen → *Zero Trust → Tunnels → familyadmin → Public
   Hostname → Add a public hostname*:
   - Subdomain / Domain wie in der Tabelle
   - Service: Type **HTTP**, URL **`caddy:80`**
   - *Additional application settings → HTTP Settings → HTTP Host Header*: leer lassen. Caddy
     bekommt den Original-Host und wählt den richtigen Site-Block.

| Subdomain | Domain | Inhalt |
|---|---|---|
| `admin` | `baier-family.de` | Portal |
| `notes.admin` | `baier-family.de` | Notizen |
| `documents.admin` | `baier-family.de` | Dokumente |
| `finance.admin` | `baier-family.de` | Finanzen (FamilyAdmin-Modul) |
| `tasks.admin` | `baier-family.de` | Aufgaben |
| `travel.admin` | `baier-family.de` | Reisen |
| `sport.admin` | `baier-family.de` | Sport |
| `recipes.admin` | `baier-family.de` | Rezepte |
| `money.admin` | `baier-family.de` | Finance-Ledger (eigenes Repo) |
| alte Adresse (`APP_LEGACY_DOMAIN`) | … | Weiterleitung, solange noch gebraucht |

**Test:** Unter *DNS → Records* stehen jetzt CNAMEs `… → <tunnel-id>.cfargotunnel.com`, orange
Wolke (proxied). Die Hosts laden erst nach Schritt 4.

---

## 4. cloudflared und Caddy auf dem Server

### 4.1 `docker-compose.prod.yml` (von Hand)

Neuer Dienst, gleiche Einrückung wie die anderen Dienste, im Standard-Netz des Projekts (dort
erreicht er `caddy` per Namen):

```yaml
  cloudflared:
    image: cloudflare/cloudflared:latest   # besser eine konkrete Version pinnen, z. B. die aktuelle von hub.docker.com
    restart: unless-stopped
    command: tunnel --no-autoupdate run
    environment:
      TUNNEL_TOKEN: ${CLOUDFLARE_TUNNEL_TOKEN}
    depends_on:
      - caddy
```

Beim Dienst `backend` unter `environment:` ergänzen (bleibt aus, bis Schritt 7):

```yaml
      CF_ACCESS_ENABLED: ${CF_ACCESS_ENABLED:-false}
      CF_TEAM_DOMAIN: ${CF_TEAM_DOMAIN:-}
      CF_ACCESS_AUD: ${CF_ACCESS_AUD:-}
```

`ports:` bei `caddy` vorerst **stehen lassen**, das kommt erst in Schritt 8.

### 4.2 Caddyfile auf internes HTTP

Hinter dem Tunnel macht Cloudflare das HTTPS. Caddy spricht intern nur HTTP auf Port 80. Mit
`http://` vor jeder Adresse holt Caddy keine Zertifikate mehr und leitet nicht auf HTTPS um; das
wäre hinter dem Tunnel eine Endlosschleife. So sieht das vollständige Caddyfile aus:

```
# Behind the Cloudflare Tunnel: Cloudflare terminates TLS, cloudflared → caddy:80.
{
    auto_https off
}

# One backend for all hosts; each module app gets its own frontend container (app split).
(app) {
    header {
        Strict-Transport-Security "max-age=31536000; includeSubDomains"
        X-Content-Type-Options "nosniff"
        X-Frame-Options "SAMEORIGIN"
        Content-Security-Policy "frame-ancestors 'self'; base-uri 'self'; object-src 'none'"
        Referrer-Policy "strict-origin-when-cross-origin"
        Permissions-Policy "microphone=(), geolocation=(), payment=(), usb=()"
        -Server
    }
    handle /api/* {
        reverse_proxy backend:8080
    }
    handle /uploads/* {
        reverse_proxy backend:8080
    }
    handle {
        reverse_proxy {args[0]}:3000
    }
}

http://{$APP_DOMAIN} {
    import app frontend
}
http://notes.{$APP_DOMAIN} {
    import app frontend-notes
}
http://documents.{$APP_DOMAIN} {
    import app frontend-documents
}
http://finance.{$APP_DOMAIN} {
    import app frontend-finance
}
http://tasks.{$APP_DOMAIN} {
    import app frontend-tasks
}
http://travel.{$APP_DOMAIN} {
    import app frontend-travel
}
http://sport.{$APP_DOMAIN} {
    import app frontend-sport
}
http://recipes.{$APP_DOMAIN} {
    import app frontend-recipes
}

# Finance ledger (own repo): Cloudflare Access in front, Finance verifies the token itself.
http://{$FINANCE_DOMAIN} {
    reverse_proxy finance:8080
}

http://{$APP_LEGACY_DOMAIN} {
    redir https://{$APP_DOMAIN}{uri} 308
}
```

> Den Finance-Block gibt es lokal nur als uncommittete Änderung. Er sollte zusammen mit dieser
> Umstellung committet werden, sonst fehlt er auf dem Server.

Das Caddyfile kann ich (Claude) ändern und committen. Sag Bescheid, wenn es so weit ist.

### 4.3 Starten

```bash
ssh root@178.104.152.16
cd /root/familyadmin && git pull
docker compose -f docker-compose.prod.yml up -d cloudflared caddy backend
docker compose -f docker-compose.prod.yml logs --tail 20 cloudflared
```

**Test:**
- Im Log von cloudflared stehen 4× `Registered tunnel connection`
- *Zero Trust → Tunnels*: `familyadmin` ist **HEALTHY**
- `curl -sI https://admin.baier-family.de | head -5` liefert `HTTP/2 200` (Access ist noch nicht
  aktiv) und einen `strict-transport-security`-Header
- Alle Hosts aus der Tabelle im Browser öffnen, einloggen, je eine Seite mit Daten laden

---

## 5. Access-Anwendungen und Regeln

*Zero Trust → Access → Applications*

### 5.1 Anwendung „FamilyAdmin“

*Add an application → Self-hosted*

| Feld | Wert |
|---|---|
| Application name | `FamilyAdmin` |
| Session Duration | **1 month** (damit die Homescreen-App auf dem iPhone nicht dauernd neu fragt) |
| Public hostname 1 | Subdomain `admin`, Domain `baier-family.de`, Path leer |
| Public hostname 2 | Subdomain `*.admin`, Domain `baier-family.de`, Path leer |
| Identity providers | **Google** und **One-time PIN**; *Instant Auth* nur, wenn du genau einen willst |
| Cookie settings | *SameSite* **Lax**; *HTTP Only* an; *Enable Binding Cookie* aus (macht sonst Ärger mit den Subdomains) |
| CORS settings | leer lassen. Alle API-Aufrufe sind same-origin über `/api` |

Die eigene Anwendung von Finance für `money.admin.baier-family.de` ist genauer als `*.admin`
und hat Vorrang. Dort ändert sich nichts.

**Policies** (in dieser Reihenfolge):

1. **„Familie“**: Action **Allow**
   - Include → *Emails* → `frank…`, `petra…` (genau die Adressen, mit denen ihr euch bei
     Google oder per Code anmeldet)
   - Optional unter Require → *Country* → Germany, Switzerland (Grenzgänger: beide Länder). Auf
     Reisen dann aber kurz anpassen.
2. **„Skripte“**: Action **Service Auth**
   - Include → *Service Token* → `mac-sync`, `ios-health` (kommen in Schritt 6; Policy danach
     ergänzen)

Speichern. Danach unter *Overview* den **Application Audience (AUD) Tag** kopieren (64 Hex-Zeichen),
er wird in Schritt 7 gebraucht.

**Test:**
- Privates Fenster → `https://tasks.admin.baier-family.de` → Cloudflare-Seite „Sign in with
  Google / Get a login code“ → anmelden → App-Login von FamilyAdmin → Aufgaben laden
- Mit einer fremden Mailadresse anmelden → „That account does not have access.“
- `curl -sI https://tasks.admin.baier-family.de | grep -i location` zeigt auf
  `https://<team>.cloudflareaccess.com/…`

### 5.2 Anwendung „FamilyAdmin öffentlich“ (Bypass)

*Add an application → Self-hosted*, Name `FamilyAdmin öffentlich`, Public hostnames:

| Subdomain | Domain | Path |
|---|---|---|
| `*.admin` | `baier-family.de` | `api/public/*` |
| `admin` | `baier-family.de` | `api/public/*` |
| `recipes.admin` | `baier-family.de` | `share/*` |
| `recipes.admin` | `baier-family.de` | `_next/*` |
| `admin` | `baier-family.de` | `api/trips/ingest/email` |
| `admin` | `baier-family.de` | `api/webhooks/whatsapp` (erst wenn WhatsApp kommt) |

Policy: **„Öffentlich“**, Action **Bypass**, Include → *Everyone*.

Ein genauerer Pfad hat Vorrang vor der Anwendung ohne Pfad, deshalb greift Bypass nur dort.
`_next/*` sind nur die statischen JS/CSS-Dateien von Next.js; ohne sie bleibt die Freigabeseite
leer.

Die Pfade unter `/api/` müssen mit der Bypass-Liste im Backend übereinstimmen. Standardwert von
`CF_ACCESS_BYPASS_PATHS`:

```
/actuator/health,/api/webhooks/whatsapp,/api/public/**,/api/trips/ingest/email
```

Wer in Cloudflare einen Pfad ergänzt, muss ihn auch in `CF_ACCESS_BYPASS_PATHS` (in
`.env.production` und im Compose-Block bei `backend`) ergänzen, sonst antwortet das Backend 403.

**Test:**
- Einen Rezept-Freigabelink im privaten Fenster öffnen: Das Rezept erscheint ohne Login, mit Foto
- Resend: in *Webhooks* einen Test schicken, im Log von `backend` sollte er ankommen

---

## 6. Service Tokens für Mac-Skripte und iOS-Shortcut

Skripte können sich nicht bei Google anmelden. Sie schicken stattdessen zwei Header, und Cloudflare
macht daraus ein signiertes Token, das das Backend wie ein normales Login prüft.

### 6.1 Tokens anlegen

*Zero Trust → Access → Service Auth → Service Tokens → Create Service Token*

| Name | Duration | Benutzt von |
|---|---|---|
| `mac-sync` | 1 year | `~/familyadmin-sync/inbox.py`, `sync.py` |
| `ios-health` | 1 year | iOS-Shortcut „Apple Health → FamilyAdmin“ |

Nach *Generate* werden **Client ID** (endet auf `.access`) und **Client Secret** angezeigt. Das
Secret gibt es **nur einmal**, deshalb sofort sichern. Danach die Policy „Skripte“ aus 5.1 um beide
Tokens ergänzen. Cloudflare mailt vor dem Ablauf; das Datum in den Kalender eintragen.

### 6.2 Mac-Skripte

Die Skripte lesen den API-Key schon aus dem Schlüsselbund. Die Service-Token-Werte kommen genauso
dorthin, einmal im Terminal:

```bash
security add-generic-password -a cf-access-client-id     -s familyadmin -w '<Client ID>.access' -U
security add-generic-password -a cf-access-client-secret -s familyadmin -w '<Client Secret>'    -U
```

In `inbox.py` neben `load_api_key()`:

```python
def load_keychain(account: str) -> str | None:
    try:
        return subprocess.run(
            ["security", "find-generic-password", "-a", account, "-s", KEYCHAIN_SERVICE, "-w"],
            capture_output=True, text=True, check=True,
        ).stdout.strip()
    except subprocess.CalledProcessError:
        return None
```

und wo die Session ihre Header bekommt (heute `session.headers["X-API-Key"] = load_api_key()`):

```python
session.headers["X-API-Key"] = load_api_key()
if cf_id := load_keychain("cf-access-client-id"):
    session.headers["CF-Access-Client-Id"] = cf_id
    session.headers["CF-Access-Client-Secret"] = load_keychain("cf-access-client-secret") or ""
```

In `sync.py` dasselbe in `_headers()`. Fehlen die Einträge im Schlüsselbund, schicken die Skripte
wie bisher nur den API-Key; vor Schritt 7 funktioniert das noch. Diese Änderung kann ich (Claude)
gerne machen.

**Test** (Mac):

```bash
curl -s -o /dev/null -w '%{http_code}\n' \
  -H "CF-Access-Client-Id: $(security find-generic-password -a cf-access-client-id -s familyadmin -w)" \
  -H "CF-Access-Client-Secret: $(security find-generic-password -a cf-access-client-secret -s familyadmin -w)" \
  -H "X-API-Key: $(security find-generic-password -a familyadmin-sync -s familyadmin -w)" \
  https://documents.admin.baier-family.de/api/documents/scan/folders
```

Erwartet `200`. Ohne die beiden CF-Header ein `302` (Weiterleitung zum Login), also blockt Cloudflare.
Danach `python3 ~/familyadmin-sync/sync.py --dry-run` und in `inbox.log` nachsehen.

### 6.3 iOS-Shortcut Apple Health

Kurzbefehle-App → Kurzbefehl öffnen → Aktion **„Inhalte von URL abrufen“** → *Header* aufklappen →
neben dem vorhandenen `X-Health-Token` zwei Header hinzufügen:

| Schlüssel | Wert |
|---|---|
| `CF-Access-Client-Id` | `<Client ID von ios-health>.access` |
| `CF-Access-Client-Secret` | `<Client Secret von ios-health>` |

**Test:** Kurzbefehl manuell starten, danach unter `/sport` den heutigen Tag prüfen.

---

## 7. Backend-Prüfung einschalten

Erst wenn Schritt 5 und 6 funktionieren. In `.env.production` auf dem Server (von Hand):

```
CF_ACCESS_ENABLED=true
CF_TEAM_DOMAIN=<team>.cloudflareaccess.com
CF_ACCESS_AUD=<AUD-Tag aus 5.1>
```

```bash
docker compose -f docker-compose.prod.yml up -d backend
docker compose -f docker-compose.prod.yml logs --tail 50 backend | grep -i cloudflare
```

**Test:**
- Im Log steht `Cloudflare Access check on for https://<team>.cloudflareaccess.com (bypass: […])`
- Im Browser funktionieren alle Module wie bisher
- Vom Server aus, also an Cloudflare vorbei:
  `docker compose -f docker-compose.prod.yml exec caddy wget -qO- --header 'Host: admin.baier-family.de' http://localhost/api/auth/me`
  → `403` mit `Cloudflare Access token missing`
- Mac-Skripte und Shortcut laufen weiter (Log und `/sport` prüfen)
- Freigabelink für ein Rezept geht weiter ohne Login

Fehlen `CF_TEAM_DOMAIN` oder `CF_ACCESS_AUD`, startet das Backend absichtlich nicht
(`IllegalStateException`), damit der Schutz nie still ausfällt.

Ab jetzt nimmt die Login-Sperre `CF-Connecting-IP` als Client-IP. Ohne Tunnel wäre dieser Header
fälschbar, deshalb wird er nur genutzt, wenn der Schalter an ist.

---

## 8. Ports schließen

Erst wenn eine Woche lang alles über den Tunnel läuft.

1. In `docker-compose.prod.yml` beim Dienst `caddy` den ganzen Block entfernen (von Hand):
   ```yaml
       ports:
         - "80:80"
         - "443:443"
         - "443:443/udp"
   ```
   und `docker compose -f docker-compose.prod.yml up -d caddy`
2. **Hetzner Cloud Console → Firewalls → Create Firewall**, Name `familyadmin`
   - Inbound: nur **TCP 22** (SSH), Source: am besten nur eure festen IPs; falls die wechseln:
     *Any*, dafür ist SSH nur mit Key erreichbar (`PasswordAuthentication no` in `sshd_config`
     prüfen)
   - Outbound: leer lassen (alles erlaubt). cloudflared braucht ausgehend Port 7844 und 443.
   - *Apply to* → den Server
3. Die Synology holt ihr Backup per SSH. Kommt sie von einer anderen IP als ihr, deren IP in der
   Firewall-Regel ergänzen oder *Any* lassen.

**Test:**
- Vom Mac aus: `curl -m 5 -sI https://178.104.152.16 -k` läuft ins Timeout, die direkte IP ist zu
- `https://admin.baier-family.de` funktioniert weiter über den Tunnel
- `ssh root@178.104.152.16` funktioniert
- Am nächsten Tag kommt die Backup-Heartbeat-Mail

---

## 9. Familie einrichten und Alltag

- **Petra:** E-Mail-Adresse in die Policy „Familie“ aufnehmen. Beim ersten Öffnen kommt „Sign in
  with Google“ (mit ihrem Google-Konto) oder „Get a login code“ (Code per Mail an genau diese
  Adresse). Danach der gewohnte App-Login.
- **Homescreen-App auf dem iPhone:** Einmal pro Monat (Session Duration) kommt die Cloudflare-Seite.
  Hängt der Google-Login im Homescreen-Modus, dort **Einmal-Code** nehmen. Das klappt im
  Standalone-Modus zuverlässig.
- **Abgelaufene Access-Session mitten in der Nutzung:** API-Aufrufe der offenen Seite schlagen dann
  fehl (Cloudflare leitet zur Login-Seite um). **Seite neu laden** führt durch den Login.
- **Links aus Mails und Benachrichtigungen** (Aufgaben, Reisen) führen zuerst durch Access, danach
  direkt auf die Seite.
- **Neue Person:** Adresse in „Familie“, Benutzer in FamilyAdmin unter *Admin → Benutzer* anlegen.
- **Person entfernen:** Adresse aus „Familie“ löschen und unter *Zero Trust → My Team → Users →
  Revoke* die laufenden Sessions sofort beenden.
- **Wer war wann drin:** *Zero Trust → Logs → Access* zeigt jeden Login und jede Ablehnung.

### Später möglich

- **Kein zweites Passwort mehr:** Das Backend erkennt den Benutzer an der E-Mail im Access-Token
  und überspringt den App-Login, so wie Finance. Das ist ein eigener Schritt, wenn Access stabil
  läuft.
- **WAF-Regeln:** *Security → WAF → Custom rules*, z. B. Länder blockieren, die ihr nie nutzt
  (gilt auch für die Bypass-Pfade).

---

## 10. Fehlerbehebung

| Symptom | Ursache | Lösung |
|---|---|---|
| Tunnel *DOWN*, Log `Unauthorized: Invalid tunnel secret` | Token falsch kopiert | Token im Dashboard neu anzeigen, `.env.production` korrigieren, `up -d cloudflared` |
| `502 Bad Gateway` von Cloudflare | cloudflared erreicht `caddy:80` nicht | Läuft `caddy`? Im selben Compose-Projekt? Service-URL genau `caddy:80`, Typ HTTP |
| Endlose Weiterleitung (`ERR_TOO_MANY_REDIRECTS`) | Caddy leitet HTTP→HTTPS um | Site-Adressen mit `http://`, `auto_https off` |
| Caddy antwortet leer / 200 ohne Inhalt | Host passt zu keinem Site-Block | *HTTP Host Header* im Tunnel leer lassen; `APP_DOMAIN` prüfen |
| „Hostname already exists“ beim Anlegen im Tunnel | Alter DNS-Eintrag noch da | A/AAAA-Eintrag unter *DNS* löschen |
| Zertifikatsfehler auf `*.admin…` | Advanced Certificate fehlt | Schritt 1.2 |
| Google: „Error 400: redirect_uri_mismatch“ | Redirect-URL in der Google Console falsch | genau `https://<team>.cloudflareaccess.com/cdn-cgi/access/callback` |
| Google: „Access blocked: app is in testing“ | OAuth-App im Modus *Testing* | auf *In production* stellen (2.1) |
| App lädt, aber jede API-Anfrage gibt 403 `Cloudflare Access token invalid` | AUD oder Team-Domain falsch | Im Backend-Log steht der Grund (`audience rejected`, `iss claim`); AUD aus der richtigen Anwendung kopieren |
| 403 `token missing` auf einem öffentlichen Pfad | Pfad in Cloudflare auf Bypass, aber nicht im Backend | `CF_ACCESS_BYPASS_PATHS` ergänzen |
| Rezept-Freigabe zeigt eine leere Seite | `recipes…/_next/*` nicht auf Bypass | 5.2 |
| Mac-Skript bekommt HTML statt JSON | Cloudflare-Login-Seite, Service Token fehlt oder abgelaufen | Header prüfen (6.2), Token in der Policy „Skripte“? |
| Login-Sperre greift für alle gleichzeitig | `CF_ACCESS_ENABLED` aus, aber schon hinter dem Tunnel, also alle mit der IP von cloudflared | Schritt 7 durchführen |
| Backend startet nicht, `CF_TEAM_DOMAIN or CF_ACCESS_AUD is missing` | Schalter an, Werte fehlen | `.env.production` ergänzen oder `CF_ACCESS_ENABLED=false` |

Wichtige Logs:

```bash
docker compose -f docker-compose.prod.yml logs --tail 100 cloudflared
docker compose -f docker-compose.prod.yml logs --tail 100 backend | grep -i -E "cloudflare|access"
docker compose -f docker-compose.prod.yml logs --tail 100 caddy
```

---

## Rückweg

Jeder Schritt einzeln, vom letzten zum ersten:

| Rückgängig machen | So |
|---|---|
| 8 Ports | `ports:` bei `caddy` wieder einfügen, `up -d caddy`; in der Hetzner-Firewall 80/443 öffnen |
| 7 Backend-Prüfung | `CF_ACCESS_ENABLED=false`, `up -d backend` |
| 5 Access | Anwendung „FamilyAdmin“ löschen oder Policy „Familie“ auf *Everyone* setzen |
| 4 Caddy | Caddyfile per `git revert` zurück (wieder `https` mit eigenen Zertifikaten), `up -d caddy` |
| 3 Tunnel / DNS | Public Hostnames im Tunnel löschen, A-Einträge laut Screenshot wieder auf `178.104.152.16`, `docker compose … stop cloudflared` |

Notfall, wenn Cloudflare ausfällt: Schritte 8 → 3 rückwärts. DNS-Änderungen wirken bei Cloudflare
nach ein bis zwei Minuten.

---

## Checkliste

- [ ] 1.2 Advanced Certificate für `admin.` und `*.admin.baier-family.de` aktiv
- [ ] 2 Google-Login und Einmal-Code eingerichtet, „Test“ erfolgreich
- [ ] 3.1 Tunnel `familyadmin` angelegt, Token in `.env.production`
- [ ] 4.1 `cloudflared` in `docker-compose.prod.yml`, `CF_*` beim Backend
- [ ] 4.2 Caddyfile auf `http://` umgestellt und committet (mit dem Finance-Block)
- [ ] 3.2 + 4.3 DNS auf den Tunnel, alle Hosts laden, Tunnel *HEALTHY*
- [ ] 5.1 Anwendung „FamilyAdmin“, Policies „Familie“ und „Skripte“, AUD notiert
- [ ] 5.2 Bypass-Anwendung, Rezept-Freigabe ohne Login getestet
- [ ] 6 Service Tokens, Mac-Skripte und Shortcut angepasst und getestet
- [ ] 7 `CF_ACCESS_ENABLED=true`, Log-Zeile da, Test an Cloudflare vorbei gibt 403
- [ ] 8 Ports in Compose entfernt, Hetzner-Firewall nur SSH, Backup-Mail kam an
- [ ] Ablaufdatum der Service Tokens im Kalender
