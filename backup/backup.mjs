// Denní záloha pokladny Kino Čas: přihlásí se PINem majitele a stáhne úplný
// export databáze (pos_backup_export) jako JSON. Záloha NIKDY neobsahuje
// certifikát EET ani hesla — ty zůstávají jen na serveru (pos_secrets).
// Použití:  POS_URL=https://<projekt>.supabase.co POS_ANON_KEY=<anon> POS_OWNER_PIN=<pin> node backup.mjs [cílový adresář]
// Bez cílového adresáře ukládá do ~/workspace/zalohy/kinocas/pokladna/ (na tomto počítači).
import fs from "node:fs";
import path from "node:path";
const url = process.env.POS_URL, key = process.env.POS_ANON_KEY, pin = process.env.POS_OWNER_PIN;
if (!url || !key || !pin) { console.error("Chybí POS_URL / POS_ANON_KEY / POS_OWNER_PIN."); process.exit(1); }
const dir = process.argv[2] || path.join(process.env.HOME, "workspace/zalohy/kinocas/pokladna");
async function rpc(name, args) {
  const r = await fetch(url.replace(/\/$/, "") + "/rest/v1/rpc/" + name, {
    method: "POST",
    headers: { apikey: key, Authorization: "Bearer " + key, "Content-Type": "application/json" },
    body: JSON.stringify(args || {}),
  });
  return r.json();
}
const login = await rpc("pos_login", { p_pin: pin });
if (!login || !login.token) { console.error("Přihlášení pro zálohu selhalo."); process.exit(1); }
const backup = await rpc("pos_backup_export", { p_token: login.token });
if (!backup || !backup.tables) { console.error("Export zálohy selhal."); process.exit(1); }
fs.mkdirSync(dir, { recursive: true });
const stamp = new Date().toISOString().replace(/[:.]/g, "-");
const file = path.join(dir, "zaloha-" + stamp + ".json");
fs.writeFileSync(file, JSON.stringify(backup, null, 1));
// ponech jen posledních 60 záloh v cílovém adresáři
const files = fs.readdirSync(dir).filter(f => f.startsWith("zaloha-") && f.endsWith(".json")).sort();
for (const f of files.slice(0, Math.max(0, files.length - 60))) fs.unlinkSync(path.join(dir, f));
console.log("Záloha uložena:", file);
