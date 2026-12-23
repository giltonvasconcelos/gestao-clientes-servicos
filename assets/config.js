// Configuração pública. URL e chave publishable do Supabase são públicas por
// desenho: quem protege os dados é o RLS + RPC do portal (supabase/schema.sql).
// A chave secret/service_role NUNCA entra aqui nem no GitHub.
export const SUPABASE_URL = "https://obwkbvdvizjuijaxsjlo.supabase.co";
export const SUPABASE_ANON_KEY = "sb_publishable_RGYiLCy9NCswVCGG47qX5w_rlp5Mvbk";
export const ADMIN_EMAIL = "vasconcelos.gilton@gmail.com";
export const APP_NAME = "Gestão de Clientes e Serviços";
export const APP_VERSION = "1.0.0";
