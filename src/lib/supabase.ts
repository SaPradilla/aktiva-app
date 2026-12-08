import { createClient } from "@supabase/supabase-js";

const url = import.meta.env["VITE_SUPABASE_URL"];
const key = import.meta.env["VITE_SUPABASE_ANON_KEY"];
let client: ReturnType<typeof createClient> | undefined;

export function isSupabaseConfigured(): boolean {
  return Boolean(url && key);
}

export function getSupabase() {
  if (typeof window === "undefined" || !isSupabaseConfigured()) return null;
  return (client ??= createClient(url, key));
}

export function supabaseForUser(authClient: NonNullable<ReturnType<typeof getSupabase>>, id: string) {
  return createClient(url, key, {
    accessToken: async () => {
      const { data, error } = await authClient.auth.getSession();
      if (error || data.session?.user.id !== id) throw new Error("La sesión cambió");
      return data.session.access_token;
    },
  });
}
