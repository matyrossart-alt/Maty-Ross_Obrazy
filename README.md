# Maty Ross – kniha obrazů (aplikace)

Kniha originálních obrazů Maty Ross s listováním, zkoušením obrazu doma a certifikátem pravosti.
Funguje jako instalovatelná aplikace (PWA) i offline. Provoz: Cloudflare Workers (`wrangler.jsonc`).

- `worker.js` – vrací statické soubory a malé API `/api/stav` (stavy a ceny obrazů).
- Stavy a ceny se ukládají do Cloudflare KV (vazba `STAV`, vytvoří se sama při nasazení).
- Heslo pro správu je tajná proměnná `ADMIN_HESLO` v nastavení Workeru v Cloudflare (není v repozitáři).
- `stav.json` – výchozí stavy a ceny, dokud se v aplikaci poprvé něco neuloží.
