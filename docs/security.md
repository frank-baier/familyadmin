# Sicherheit: Google-Login, Login-Sperre, Firewall

Stand 2026-12. Was schon im Code steckt:

| Schutz | Status |
|---|---|
| Login-Sperre: 5 Fehlversuche pro E-Mail bzw. 20 pro IP in 15 Min → 429 | live |
| API-Key der Mac-Skripte in konstanter Zeit verglichen | live |
| **Mit Google anmelden** (nur bestehende Benutzer, nie Neuanlage) | im Code; `GOOGLE_CLIENT_ID` auf dem Server eingetragen (2026-12-26) |
| Security-Header in Caddy (HSTS, nosniff, volle CSP, COOP, Permissions-Policy) + Zugriffsprotokoll | live (2026-12-27) |
| **Passwort-Login nur für Admins** (Notzugang), alle anderen nur mit Google | live (2026-12-27) |
| **Zweiter Faktor (TOTP) für den Admin-Notzugang**, siehe Abschnitt 6 | Pflicht ab `ADMIN_TOTP_REQUIRED_FROM` (Standard 2027-01-31) |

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
- **Andere Google-Adresse** (z. B. App `…@gmx.ch`, Google `…@gmail.com`): solange noch angemeldet,
  *Profil* → **Anmeldung mit Google** → mit Google fortfahren. Ab dann zählt die feste
  Google-Konto-ID, nicht mehr die Adresse. Wer nicht mehr angemeldet ist: Der Admin trägt unter
  *Admin → Benutzer* die Google-Adresse als App-Adresse ein.
- Unbekannte Google-Konten werden abgewiesen. Neue Benutzer legt weiter nur der Admin an.
- Verknüpfung aufheben: *Profil* → „Verknüpfung aufheben“ (nur Admins; Mitglieder würden sich sonst aussperren).

Die Sicherheit hängt jetzt am Google-Konto: Dort **2-Faktor-Anmeldung** einschalten
(<https://myaccount.google.com/signinoptions/two-step-verification>), am besten mit Passkey oder der
Google-App.

Mit Passwort kommen seit 2026-12-27 nur noch **Admins** rein (Notzugang, kleiner Link auf der
Login-Seite). Mitglieder mit richtigem Passwort bekommen dieselbe Antwort wie bei einem falschen;
der Versuch zählt für die Login-Sperre.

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

Die Header stehen im Caddyfile und sind seit 2026-12-27 aktiv. Nach jeder Änderung am Caddyfile
Caddy **neu starten**: Die Datei ist als einzelne Datei eingehängt, nach `git pull` sieht der laufende
Container sonst weiter die alte Fassung (auch `caddy reload` liest die alte).

```bash
docker compose -f docker-compose.prod.yml restart caddy
```

Zugriffsprotokoll: `docker compose -f docker-compose.prod.yml exec caddy tail -f /data/access.log`

**Test:** `curl -sI https://admin.baier-family.de | grep -i strict-transport` zeigt den Header.

## 6. Zweiter Faktor (TOTP) für den Admin-Notzugang

Einrichten: mit Google anmelden → *Profil* → **Zweiter Faktor für den Notzugang** → Einrichten →
„In Passwörter hinzufügen“ (iPhone/Mac) oder den Schlüssel von Hand eingeben → Code bestätigen →
die **10 Backup-Codes** ausdrucken (jeder gilt einmal statt des 6-stelligen Codes).

- Login mit Passwort fragt danach den Code ab. Ein Code gilt nur einmal, falsche Codes zählen für
  die Login-Sperre.
- Bis `ADMIN_TOTP_REQUIRED_FROM` (Standard 2027-01-31, Umgebungsvariable des Backends) geht der
  Notzugang noch ohne Code; danach nur mit.
- Ausschalten und neue Backup-Codes nur mit gültigem Code.
- Das Geheimnis liegt AES-GCM-verschlüsselt in `user_totp` (Schlüssel aus `JWT_SECRET` abgeleitet),
  Backup-Codes nur als Hash. **Wird `JWT_SECRET` geändert, ist TOTP neu einzurichten** (Reset unten).

**Notfall-Reset** (Handy und Backup-Codes weg; nur mit Server-Zugang):

```bash
cd /root/familyadmin && docker compose -f docker-compose.prod.yml exec postgres \
  psql -U "$POSTGRES_USER" -d familyadmin -c \
  "DELETE FROM user_totp WHERE user_id = (SELECT id FROM users WHERE email = '<admin-adresse>');
   DELETE FROM totp_backup_codes WHERE user_id = (SELECT id FROM users WHERE email = '<admin-adresse>');"
```

Danach geht der Notzugang bis zum Stichtag wieder ohne Code; nach dem Stichtag zuerst mit Google
anmelden und TOTP neu einrichten.

## Später möglich

- **Login per E-Mail-Code** als Ausweg ohne Google, aber nur sinnvoll, wenn das Postfach selbst 2FA hat.
- **Passkeys** direkt in der App (Face ID / Touch ID), ganz ohne Google.
- **Cloudflare Access + Tunnel** vor allem: eigenes Cloudflare-Konto nötig, `baier-family.de` liegt
  bei IONOS (mit Mail). Das wäre ein eigenes Projekt.
