# Sicherheit: Google-Login, Login-Sperre, Firewall

Stand 2026-12. Was schon im Code steckt:

| Schutz | Status |
|---|---|
| Login-Sperre: 5 Fehlversuche pro E-Mail bzw. 20 pro IP in 15 Min → 429 | live |
| API-Key der Mac-Skripte in konstanter Zeit verglichen | live |
| **Mit Google anmelden** (nur bestehende Benutzer, nie Neuanlage) | im Code; `GOOGLE_CLIENT_ID` auf dem Server eingetragen (2026-12-26) |
| Security-Header in Caddy (HSTS, nosniff, Frame-/Referrer-Policy) | im Caddyfile, wirkt nach Caddy-Neustart |

## 1. Google-OAuth-Client anlegen (einmalig, ca. 10 Min)

1. <https://console.cloud.google.com> → oben ein Projekt anlegen, z. B. `familyadmin-login`
2. *APIs & Services → OAuth consent screen* (heißt evtl. *Google Auth Platform*):
   - User Type **External**, App-Name `FamilyAdmin`, Support-Mail: deine Adresse
   - Keine Scopes hinzufügen. Der Button fragt nur `openid`, `email`, `profile`.
   - Publishing status **In production**. Im Modus *Testing* kommen nur eingetragene Test-Benutzer
     durch. Eine Prüfung durch Google ist ohne sensible Scopes nicht nötig.
3. *APIs & Services → Credentials → Create credentials → OAuth client ID*
   - Application type **Web application**, Name `FamilyAdmin`
   - **Authorized JavaScript origins**: jeder Host, auf dem die Login-Seite läuft:
     ```
     https://admin.baier-family.de
     https://notes.admin.baier-family.de
     https://documents.admin.baier-family.de
     https://finance.admin.baier-family.de
     https://tasks.admin.baier-family.de
     https://travel.admin.baier-family.de
     https://sport.admin.baier-family.de
     https://recipes.admin.baier-family.de
     http://localhost:3000
     ```
   - Authorized redirect URIs: leer lassen (der Button arbeitet mit einem Popup)
   - *Create* → die **Client ID** kopieren (`….apps.googleusercontent.com`). Das Client Secret
     wird nicht gebraucht.

Kommt ein neues Modul mit eigener Subdomain dazu, dessen Host hier ergänzen. Sonst zeigt Google dort
„Error 400: origin_mismatch“.

## 2. Auf dem Server eintragen (von Hand)

In `.env` auf dem Server (`/root/familyadmin/.env`, die Datei, die Compose liest):

```
GOOGLE_CLIENT_ID=134734298502-8hpn4u4nnm6ol0mk1apoeej4pn21clc7.apps.googleusercontent.com
```

In `docker-compose.prod.yml` beim Dienst `backend` unter `environment:`:

```yaml
      GOOGLE_CLIENT_ID: ${GOOGLE_CLIENT_ID:-}
```

Dann `docker compose -f docker-compose.prod.yml up -d backend`. Die Frontends müssen nicht neu
gebaut werden: Sie fragen die Client ID beim Laden über `/api/auth/google/config` ab.

**Test:** `curl -s https://admin.baier-family.de/api/auth/google/config` liefert
`{"enabled":true,"clientId":"…"}`. Auf der Login-Seite erscheint „Mit Google anmelden“.

## 3. Konten verknüpfen

- **Google-Adresse = App-Adresse:** Einfach „Mit Google anmelden“ klicken. Beim ersten Mal wird das
  Konto automatisch verknüpft, sofern Google die Adresse bestätigt hat.
- **Andere Google-Adresse** (z. B. App `…@gmx.ch`, Google `…@gmail.com`): einmal mit Passwort
  anmelden → *Profil* → **Anmeldung mit Google** → mit Google fortfahren. Ab dann zählt die feste
  Google-Konto-ID, nicht mehr die Adresse.
- Unbekannte Google-Konten werden abgewiesen. Neue Benutzer legt weiter nur der Admin an.
- Verknüpfung aufheben: *Profil* → „Verknüpfung aufheben“.

Die Sicherheit hängt jetzt am Google-Konto: Dort **2-Faktor-Anmeldung** einschalten
(<https://myaccount.google.com/signinoptions/two-step-verification>), am besten mit Passkey oder der
Google-App.

Der Passwort-Login bleibt vorerst bestehen, als Ausweg für Personen ohne Google-Konto. Wer Google
nutzt, sollte trotzdem ein langes, zufälliges Passwort haben (Passwort-Manager); die Login-Sperre
bremst Rateversuche.

## 4. Hetzner-Firewall (5 Min)

*Hetzner Cloud Console → Firewalls → Create Firewall*, Name `familyadmin`:

| Richtung | Protokoll | Port | Quelle |
|---|---|---|---|
| Inbound | TCP | 22 | Any (oder nur eure IPs, falls fest) |
| Inbound | TCP | 80 | Any |
| Inbound | TCP | 443 | Any |
| Inbound | UDP | 443 | Any (HTTP/3) |

Outbound leer lassen (alles erlaubt). *Apply to* → den Server. Alles andere (Postgres, Ollama,
Backend-Port) ist dann von außen sicher zu, auch wenn Docker versehentlich einen Port freigibt.

SSH zusätzlich nur mit Schlüssel: in `/etc/ssh/sshd_config` `PasswordAuthentication no` prüfen,
danach `systemctl reload ssh`.

**Test:** `nc -vz -w 3 178.104.152.16 5432` vom Mac läuft ins Timeout; die App lädt normal; die
Backup-Mail der Synology kommt am nächsten Tag.

## 5. Security-Header aktivieren

Die Header stehen im Caddyfile. Damit Caddy neu lädt, ohne Finance zu verlieren, muss der
Finance-Block (`{$FINANCE_DOMAIN}`, bisher nur lokal) mit committet sein. Danach auf dem Server:

```bash
docker compose -f docker-compose.prod.yml exec caddy caddy reload --config /etc/caddy/Caddyfile
```

**Test:** `curl -sI https://admin.baier-family.de | grep -i strict-transport` zeigt den Header.

## Später möglich

- **Passwort-Login abschalten** für Benutzer mit verknüpftem Google-Konto. Dann gibt es nichts mehr
  zu erraten.
- **Login per E-Mail-Code** als Ausweg ohne Google, aber nur sinnvoll, wenn das Postfach selbst 2FA hat.
- **Passkeys** direkt in der App (Face ID / Touch ID), ganz ohne Google.
- **Cloudflare Access + Tunnel** vor allem: eigenes Cloudflare-Konto nötig, `baier-family.de` liegt
  bei IONOS (mit Mail). Das wäre ein eigenes Projekt.
