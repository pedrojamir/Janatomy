// ==========================================
// CONFIGURAÇÃO DO SUPABASE (BANCO EM NUVEM)
// ==========================================
// Substitua as constantes abaixo pelas suas chaves obtidas no painel do Supabase:
// Project Settings > API > Project URL e anon public key

const SUPABASE_URL = "https://leiplygfqqpxfxkegjrd.supabase.co";
const SUPABASE_ANON_KEY = "sb_publishable_Q6-p97Q3CmgrOMOZE_RxeA_bijhgY0O";

let supabaseClient = null;

function isSupabaseConfigured() {
    return SUPABASE_URL && 
           SUPABASE_ANON_KEY && 
           !SUPABASE_URL.includes("SUA_URL_DO_SUPABASE") && 
           !SUPABASE_ANON_KEY.includes("SUA_CHAVE_ANON");
}

try {
    if (isSupabaseConfigured() && window.supabase && typeof window.supabase.createClient === 'function') {
        supabaseClient = window.supabase.createClient(SUPABASE_URL, SUPABASE_ANON_KEY);
        console.log("🟢 Supabase Conectado com Sucesso!");
    } else {
        console.log("🟡 Supabase não configurado. Executando em Modo LocalStorage.");
    }
} catch (err) {
    console.warn("⚠️ Erro ao inicializar Supabase. Usando Modo LocalStorage.", err);
    supabaseClient = null;
}
