import { createClient, type SupabaseClient } from "@supabase/supabase-js";

const url = import.meta.env.VITE_SUPABASE_URL as string | undefined;
const key = import.meta.env.VITE_SUPABASE_ANON_KEY as string | undefined;

export const configured = Boolean(url && key);

/** Staff client (signed-in research team, teachers, coders, raters). */
export const supabase: SupabaseClient = createClient(url ?? "http://localhost", key ?? "missing", {
  auth: { persistSession: true, autoRefreshToken: true, storageKey: "study-staff-auth" },
});

export const functionsUrl = `${url ?? ""}/functions/v1`;
export const anonKey = key ?? "";
