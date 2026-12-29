# Pokladna baru — Kino Čas (samostatná verze bez Muse)

Jedna pokladna ve třech částech nad **jednou centrální databází**:

1. **Android APK** na barový tablet — instaluje se jako soubor, žádný účet Muse, žádný prohlížeč pro obsluhu.
2. **Webová verze** pro dotykové PC na baru a majitelův počítač (GitHub Pages).
3. **Centrální databáze Supabase** (vlastní projekt Kina Čas, oddělený od M-Packu) se zálohami na více místech.

Dnešní webová pokladna (Space `pokladna-baru-kino-cas`) běží dál beze změny, dokud majitel novou verzi neotestuje na svých zařízeních a neschválí přepnutí.

## Co pokladna umí (jen pokladna, nic navíc)

- Prodej velkými dlaždicemi s fotkami zboží (77 položek, 8 kategorií, ceník přesně dle Dotykačky), účet vpravo / na mobilu jako spodní lišta, návod 1-2-3 na prodejní obrazovce.
- Platby hotově / kartou / kombi / poukazem, vracení, spropitné, rychlý prodej (vlastní název a cena).
- Stoly a otevřené účty + mapa baru (pozice Bar), dělení a přesuny účtů.
- Objednávky ze stolu — tablet na stole i QR do telefonu hosta (`?stul=TOKEN`) — s **opakovaným zvukovým upozorněním**, dokud je obsluha nepřijme; přivolání obsluhy.
- Zákaznický displej (`?rezim=displej`) a menu board (`?rezim=menu`), denní nabídka akce Kina Čas (ručně editovatelná majitelem v Nastavení) na displeji i na účtence.
- Směny s předáním, uzávěrky denní / měsíční / roční, pokladní kniha (vklady/výběry), očekávaná hotovost.
- Storna položek i účtenek **jen s důvodem a PINem majitele** — nic se fyzicky nemaže, originál zůstává v historii (jediné mazání v celém systému jsou přihlašovací relace, což je mechanika přihlášení, ne provozní data).
- Statistiky a exporty Excel / PDF pro účetní (součty na haléř), historie a auditní stopa.
- Dárkové poukazy, akční pravidla (happy hours, 1+1).
- DPH: režim plátce od 1. 1. 2027 (DIČ CZ73854867 editovatelné v Nastavení, sazby u zboží — ověřit s účetní).
- **EET 2.0**: fronta tržeb, testovací režim (kódy TEST-…), storno jako navazující záznam. Ostré odeslání se aktivuje až po nahrání reálného certifikátu majitele přímo v pokladně (Majitel → Nastavení → EET 2.0); certifikát se ukládá jen na serveru a nikdy nechodí do chatu ani do záloh.
- Offline prodej s frontou v zařízení a automatickou dosynchronizací (idempotentní — bez duplikací).
- Přihlášení obsluha / majitel PINem. Prémiový tmavý vzhled „kino noc" (červený akcent, zlaté ceny, velké foto-karty zboží) + přepínač jasu per zařízení (Světlá / Tmavá prémiová / Nejtemnější). Logo Kina Čas beze změny, na světlé podložce.
- BEZ skladu, inventur, surovin a receptur, chytrých pomocníků, věrnostních karet, plánování směn, mezd a checklistů (majitel je výslovně zrušil 28.–29. 12. 2026).

## Uvedení do provozu (jednou, v tomto pořadí)

### 1. Databáze (Supabase, zdarma) — krok majitele / rodičovského agenta
Stávající registrovaný konektor Supabase Management vrací 401 (neplatný token cizího projektu) a Muse neumí zakládat projekty pro účet kin — projekt proto zakládá majitel, nebo rodičovský agent po obnovení přístupu:

1. Na supabase.com založit **nový projekt** (organizace účtu kin, region EU — Frankfurt), název např. `pokladna-kino-cas`. Projekt M-Packu se nesmí použít.
2. V SQL editoru spustit postupně soubory `supabase/01_schema.sql`, `02_rpcs.sql`, `03_admin_rpcs.sql`, `04_seed.sql`.
3. Z Project Settings → API zkopírovat **Project URL** a **anon/publishable klíč** do `config.js` (klíč je určený pro klienty; data chrání RPC funkce, přímý přístup k tabulkám je zakázaný).

### 2. První přihlášení a PIN
- Majitelský účet **Marian**, dočasný PIN **1234** — při prvním přihlášení si ho majitel **ihned změní** (Majitel → Účty, nebo vlastní změna PINu v aplikaci). Aplikace na přihlášení PINem 1234 sama upozorní.
- Pak založit účty obsluhy (Majitel → Účty) a nastavit stoly/map baru (Majitel → Zboží a stoly).

### 3. Webová verze (GitHub Pages) — krok majitele
Muse GitHub App neumí zakládat repozitáře (403). Majitel proto:
1. Na účtu **Marianstycha** založí prázdné repo `pokladna-kino-cas` a dá aplikaci Muse přístup.
2. Rodičovský agent nahraje obsah tohoto adresáře a zapne se Pages (Settings → Pages → main / root).
3. Web poběží na `https://marianstycha.github.io/pokladna-kino-cas/` — na PC stačí otevřít a připnout; service worker zajistí rychlý start.

### 4. APK na tablet
1. Vyplnit `config.js` produkčními údaji (krok 1).
2. Spustit `android/build-apk.sh` (používá JDK a Android SDK z `~/workspace/pokladna-apk/tools`) → vznikne `dist/pokladna-kino-cas.apk`.
3. APK přenést do tabletu a nainstalovat (povolit instalaci z tohoto zdroje). Podpisový klíč je v `android/keystore/` jen na tomto počítači — nikdy ho nesdílet ani necommitovat (je v `.gitignore`); aktualizace se podepisují stejným klíčem.
4. V APK se service worker neregistruje (pozná origin `appassets.androidplatform.net`); aplikace běží z lokálních souborů, data jdou na centrální databázi.

### 5. Tiskárna
Účtenka se tiskne přes systémový tisk (Android tisk / prohlížeč), šířka 58/80 mm se volí v Nastavení; tisková podoba účtenky je ta, co se zobrazí po zaplacení. Konkrétní model tiskárny se ověří na místě (otevřený bod).

### 6. EET 2.0 aktivace (leden 2027, pilot bez pokut)
1. Registrace v DIS+ podle dodaného návodu (zvláštní dokument), stažení certifikátu `.p12`.
2. V pokladně: Majitel → Nastavení → EET 2.0 → nahrát certifikát (jde jen na server), vyplnit číslo evidenční jednotky a zařízení.
3. Přepnout režim na „ostrý“ — tržby se řadí do fronty; odesílací adaptér na finanční správu se ověří společně v lednovém pilotu. Do té doby fronta nic neztrácí.

## Zálohy (podmínka majitele: všude a ověřená obnova)
- **Export z aplikace**: Majitel → Nastavení → Záloha dat stáhne úplný JSON export všech provozních tabulek.
- **Denní skript**: `backup/backup.mjs` (env `POS_URL`, `POS_ANON_KEY`, `POS_OWNER_PIN`) ukládá datované zálohy do `~/workspace/zalohy/kinocas/pokladna/` (drží 60 posledních).
- **Druhé místo**: GitHub Action `.github/workflows/backup.yml` denně uloží zálohu do `backups/` v repozitáři (po nastavení secrets).
- **Platforma**: Supabase má vlastní zálohy projektu.
- **Obnova**: `backup/restore.mjs` nahraje zálohu do databáze jen se schématem (`01_schema.sql`). Certifikát EET se do záloh záměrně neukládá — po obnově se nahraje znovu.
- Obnova byla **ověřena testem** (29. 12. 2026): export → obnova do čerstvé databáze → shoda počtů všech 18 tabulek i součtu tržeb (viz `tests/restore-test.js`).

## Ověření (29. 12. 2026, lokální PostgreSQL 16 + PostgREST, Chromium)
- Akceptační testy: **40/40 PASS** — UI testy v prohlížeči 28/28 (`tests/test.js`, `tests/test2.js`, screenshoty v `tests/screenshots/`): přihlášení, otevření směny, prodej dlaždicemi na telefonu/tabletu/PC, rychlý prodej, účet na stůl, platby hotově i kartou, storno s důvodem a PINem, statistiky, restart a perzistence, offline prodej + dosynchronizace bez duplikace, EET test kód na účtence + storno záznam ve frontě EET, objednávka hosta přes `?stul=` → přijetí na účet stolu, zákaznický displej, menu board, export Excel se součtem shodným s databází. API testy 12/12 (`tests/test3.js`): vydání/ověření/uplatnění poukazu (podruhé nejde), happy hours −50 %, akce 1+1 (řádka zdarma), denní a měsíční uzávěrky, uzavření směny s nulovým rozdílem hotovosti.
- Testy odhalily a opravily se 4 skutečné chyby: chybějící RPC pro menu hosta a nastavení EET, řazení v agregacích statistik/účtenek/uzávěrek, nekvalifikovaný časový sloupec v motoru akcí (happy hours padaly) a chybějící volba způsobu platby při placení účtu stolu.
- APK: sestaveno a podepsáno, `apksigner verify` OK, balíček `cz.kinocas.pokladna` v1.0 (min Android 8), všechny webové soubory uvnitř. **Instalace na skutečném zařízení/emulátoru nebyla v tomto prostředí možná** (žádné /dev/kvm, SDK bez emulátoru) — instalaci a spuštění ověří majitel na barovém tabletu jako součást svého testu před přepnutím.
- Známé otevřené body na majitele: test na tabletu a PC, tiskárna (model/zapojení), certifikát EET z DIS+, sazby DPH u zboží s účetní, změna PINu 1234.
