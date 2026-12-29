// Obnova databáze pokladny ze zálohy JSON (výstup pos_backup_export).
// Cílová databáze musí mít nahrané pouze schéma (supabase/01_schema.sql).
// Použití: DATABASE_URL=postgres://… node restore.mjs zaloha-YYYY.json
// Pozn.: certifikát EET se do záloh neukládá — po obnově ho majitel nahraje
// znovu v pokladně (Majitel → Nastavení → EET 2.0).
import fs from "node:fs";
import { execFileSync } from "node:child_process";
const file = process.argv[2];
const dbUrl = process.env.DATABASE_URL;
if (!file || !dbUrl) { console.error("Použití: DATABASE_URL=postgres://… node restore.mjs <zaloha.json>"); process.exit(1); }
const backup = JSON.parse(fs.readFileSync(file, "utf8"));
function lit(v) {
  if (v === null || v === undefined) return "NULL";
  if (typeof v === "number") return String(v);
  if (typeof v === "boolean") return v ? "true" : "false";
  if (typeof v === "object") return "'" + JSON.stringify(v).replace(/'/g, "''") + "'::jsonb";
  return "'" + String(v).replace(/'/g, "''") + "'";
}
const order = ["pos_settings", "pos_users", "pos_categories", "pos_products", "pos_price_history",
  "pos_positions", "pos_vouchers", "pos_shifts", "pos_cash_movements", "pos_tabs",
  "pos_receipts", "pos_receipt_items", "pos_tab_items", "pos_orders", "pos_display_offers",
  "pos_promo_rules", "pos_eet_records", "pos_activity"];
let sql = "begin;\n";
for (const t of order) {
  for (const row of backup.tables[t] || []) {
    const cols = Object.keys(row);
    sql += "insert into public." + t + " (" + cols.join(",") + ") values (" + cols.map(c => lit(row[c])).join(",") + ") on conflict do nothing;\n";
  }
}
sql += "select setval('pos_receipt_number_seq', coalesce((select max(number) from pos_receipts), 0) + 1, false);\ncommit;\n";
execFileSync("psql", [dbUrl, "-v", "ON_ERROR_STOP=1", "-q"], { input: sql, stdio: ["pipe", "inherit", "inherit"] });
console.log("Obnova dokončena ze zálohy:", file);
