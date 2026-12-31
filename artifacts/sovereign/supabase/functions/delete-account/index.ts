import { serve } from "https://deno.land/std@0.168.0/http/server.ts";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2";

const ALLOWED_ORIGINS = new Set([
  "https://sovereign-deal-desk.vercel.app",
  "http://localhost:5173",
  "http://127.0.0.1:5173",
  "http://localhost:4173",
  "http://127.0.0.1:4173",
]);

function corsHeaders(req: Request): Record<string, string> {
  const headers: Record<string, string> = {
    "Access-Control-Allow-Methods": "POST, OPTIONS",
    "Access-Control-Allow-Headers": "Authorization, Content-Type, apikey",
  };
  const origin = req.headers.get("Origin") ?? "";
  if (ALLOWED_ORIGINS.has(origin)) headers["Access-Control-Allow-Origin"] = origin;
  return headers;
}

function json(req: Request, payload: unknown, status: number) {
  return new Response(JSON.stringify(payload), {
    status,
    headers: { ...corsHeaders(req), "Content-Type": "application/json" },
  });
}

serve(async (req) => {
  if (req.method === "OPTIONS") return new Response(null, { status: 204, headers: corsHeaders(req) });
  if (req.method !== "POST") return json(req, { error: "Method not allowed" }, 405);

  try {
    const authHeader = req.headers.get("Authorization") ?? "";
    if (!authHeader.startsWith("Bearer ")) return json(req, { error: "Unauthorized" }, 401);
    const token = authHeader.slice("Bearer ".length).trim();
    if (!token) return json(req, { error: "Unauthorized" }, 401);

    const supabaseUrl = Deno.env.get("SUPABASE_URL") ?? "";
    const serviceRoleKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") ?? "";
    if (!supabaseUrl || !serviceRoleKey) {
      console.error("delete-account: missing server configuration");
      return json(req, { error: "Internal error" }, 500);
    }

    const admin = createClient(supabaseUrl, serviceRoleKey, {
      auth: { autoRefreshToken: false, persistSession: false },
    });

    // Identity is derived ONLY from the validated bearer token.
    const { data: authData, error: authError } = await admin.auth.getUser(token);
    if (authError || !authData?.user) return json(req, { error: "Unauthorized" }, 401);
    const uid = authData.user.id;

    // Backward compat: older clients send { user_id } / { password: '' } in the body.
    // The body can never select another account; a mismatch is rejected outright.
    const body: any = await req.json().catch(() => ({}));
    if (body?.user_id && body.user_id !== uid) return json(req, { error: "Forbidden" }, 403);

    const cleanup = async (label: string, op: PromiseLike<{ error: any }>) => {
      try {
        const { error } = await op;
        if (error) console.error(`delete-account cleanup ${label} failed:`, error.message ?? error);
      } catch (e) {
        console.error(`delete-account cleanup ${label} exception:`, e);
      }
    };

    await cleanup("messages", admin.from("messages").delete().or(`sender_id.eq.${uid},receiver_id.eq.${uid}`));
    await cleanup("deal_cards", admin.from("deal_cards").delete().or(`sender_id.eq.${uid},celebrity_id.eq.${uid}`));
    await cleanup("manager_links", admin.from("manager_links").delete().or(`manager_id.eq.${uid},celebrity_id.eq.${uid}`));
    await cleanup("device_keys", admin.from("device_keys").delete().eq("user_id", uid));
    await cleanup("encrypted_key_backups", admin.from("encrypted_key_backups").delete().eq("user_id", uid));
    await cleanup("push_subscriptions", admin.from("push_subscriptions").delete().eq("user_id", uid));
    await cleanup("message_limits", admin.from("message_limits").delete().eq("user_id", uid));
    await cleanup("pinned_conversations", admin.from("pinned_conversations").delete().eq("user_id", uid));
    await cleanup("direct_access", admin.from("direct_access").delete().or(`owner_id.eq.${uid},allowed_user_id.eq.${uid}`));
    await cleanup("manager_invitations", admin.from("manager_invitations").delete().or(`celebrity_id.eq.${uid},manager_id.eq.${uid}`));

    // Best-effort avatar cleanup (folder-per-user layout).
    try {
      const { data: files } = await admin.storage.from("avatars").list(uid);
      const paths = (files ?? []).filter((f: any) => f?.id).map((f: any) => `${uid}/${f.name}`);
      if (paths.length) await admin.storage.from("avatars").remove(paths);
    } catch (e) {
      console.error("delete-account avatar cleanup exception:", e);
    }

    await cleanup("profile", admin.from("profiles").delete().eq("id", uid));

    const { error: userError } = await admin.auth.admin.deleteUser(uid);
    if (userError) {
      console.error("delete-account auth deletion failed:", userError.message ?? userError);
      return json(req, { error: "Internal error" }, 500);
    }

    return json(req, { success: true, message: "Account deleted successfully" }, 200);
  } catch (e) {
    console.error("delete-account failed:", e);
    return json(req, { error: "Internal error" }, 500);
  }
});
