// Pokladna baru Kino Čas — veřejná konfigurace klienta.
// SUPABASE_URL a SUPABASE_ANON_KEY patří NOVÉMU samostatnému projektu Kina Čas
// (viz README.md, krok „Databáze"). Anon/publishable klíč je určený pro klientské
// aplikace — veškerý přístup k datům jde přes RPC funkce pos_* (SECURITY DEFINER),
// přímý přístup k tabulkám je zakázaný (RLS bez politik).
// NIKDY sem nepatří service-role klíč ani certifikát EET.
// Pro lokální test lze přepsat přes localStorage: pos_cfg = {"url": "...", "key": "..."}
window.POS_CONFIG = {
  SUPABASE_URL: "https://amqaydtflhwndbbyoisz.supabase.co",
  SUPABASE_ANON_KEY: "sb_publishable_FfF_askhzlsjC1zljQgjKQ_bvf3y98b"
};
