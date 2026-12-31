import { createClient } from "npm:@supabase/supabase-js@2";
import { setVapidDetails, sendNotification } from "npm:web-push";

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function corsHeaders(req: Request): Record<string, string> {
  const headers: Record<string, string> = {
    "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
    "Access-Control-Allow-Methods": "POST, OPTIONS",
  };
  const origin = req.headers.get("Origin") ?? "";
  if (
    origin === "https://sovereign-deal-desk.vercel.app" ||
    origin.startsWith("http://localhost:") ||
    origin.startsWith("http://127.0.0.1:") ||
    (origin.startsWith("https://") && origin.endsWith(".vercel.app"))
  ) headers["Access-Control-Allow-Origin"] = origin;
  return headers;
}

function jsonResponse(req: Request, payload: unknown, status: number) {
  return new Response(JSON.stringify(payload), {
    status,
    headers: { ...corsHeaders(req), "Content-Type": "application/json" },
  });
}

Deno.serve(async (req: Request) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: corsHeaders(req) });
  if (req.method !== "POST") return jsonResponse(req, { error: "Method not allowed" }, 405);

  try {
    const supabaseUrl = Deno.env.get("SUPABASE_URL") ?? "";
    const supabaseAnonKey = Deno.env.get("SUPABASE_ANON_KEY") ?? "";
    const serviceRoleKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") ?? "";
    if (!supabaseUrl || !supabaseAnonKey || !serviceRoleKey) {
      console.error("send-push: missing server configuration");
      return jsonResponse(req, { error: "Internal error" }, 500);
    }

    const authHeader = req.headers.get("Authorization") ?? "";
    if (!authHeader.startsWith("Bearer ")) return jsonResponse(req, { error: "Unauthorized" }, 401);

    const userClient = createClient(supabaseUrl, supabaseAnonKey, {
      global: { headers: { Authorization: authHeader } },
    });
    const { data: authData, error: authError } = await userClient.auth.getUser();
    if (authError || !authData?.user) return jsonResponse(req, { error: "Unauthorized" }, 401);
    const caller = authData.user;
    const callerId = caller.id;

    const admin = createClient(supabaseUrl, serviceRoleKey, {
      auth: { autoRefreshToken: false, persistSession: false },
    });

    const body: any = await req.json().catch(() => null);
    const receiverId = typeof body?.receiverId === "string" ? body.receiverId.trim() : "";
    if (!UUID_RE.test(receiverId)) return jsonResponse(req, { error: "Invalid receiver" }, 400);

    const messageType = typeof body?.messageType === "string" ? body.messageType.slice(0, 50) : "text";
    let content = typeof body?.content === "string" ? body.content.trim().slice(0, 300) : "";
    if (!content) content = messageType.includes("voice") ? "Voice message" : "New message";
    const conversationId = typeof body?.conversationId === "string" ? body.conversationId.slice(0, 100) : null;
    const dealId = typeof body?.dealId === "string" ? body.dealId.slice(0, 100) : null;

    // Authorization: self test-push, an existing conversation with the receiver,
    // an active manager link either way, or a managed message to this receiver.
    let allowed = receiverId === callerId;
    if (!allowed) {
      const a = await admin.from("messages").select("id").eq("sender_id", callerId).eq("receiver_id", receiverId).limit(1).maybeSingle();
      if (a.data) allowed = true;
    }
    if (!allowed) {
      const b = await admin.from("messages").select("id").eq("sender_id", receiverId).eq("receiver_id", callerId).limit(1).maybeSingle();
      if (b.data) allowed = true;
    }
    if (!allowed) {
      const l1 = await admin.from("manager_links").select("id").eq("manager_id", callerId).eq("celebrity_id", receiverId).eq("status", "active").limit(1).maybeSingle();
      if (l1.data) allowed = true;
    }
    if (!allowed) {
      const l2 = await admin.from("manager_links").select("id").eq("manager_id", receiverId).eq("celebrity_id", callerId).eq("status", "active").limit(1).maybeSingle();
      if (l2.data) allowed = true;
    }
    if (!allowed) {
      const { data: managed } = await admin.from("manager_links").select("celebrity_id").eq("manager_id", callerId).eq("status", "active");
      const managedIds = (managed ?? []).map((r: any) => r.celebrity_id).filter(Boolean);
      if (managedIds.length) {
        const m = await admin.from("messages").select("id").eq("receiver_id", receiverId).eq("sender_role", "manager").in("managed_celebrity_id", managedIds).limit(1).maybeSingle();
        if (m.data) allowed = true;
      }
    }
    if (!allowed) return jsonResponse(req, { error: "Forbidden" }, 403);

    // Sender display name is derived server-side; the client-supplied name is ignored.
    const { data: senderProfile } = await admin.from("profiles").select("display_name, username").eq("id", callerId).maybeSingle();
    const senderName = String(senderProfile?.display_name || senderProfile?.username || "Sovereign").slice(0, 80);

    const vapidPublicKey = Deno.env.get("VAPID_PUBLIC_KEY");
    const vapidPrivateKey = Deno.env.get("VAPID_PRIVATE_KEY");
    if (!vapidPublicKey || !vapidPrivateKey) {
      return jsonResponse(req, { sent: 0, message: "VAPID not configured" }, 200);
    }

    const { data: subscriptions, error: subError } = await admin
      .from("push_subscriptions")
      .select("endpoint, p256dh, auth")
      .eq("user_id", receiverId);
    if (subError) {
      console.error("send-push subscriptions fetch failed:", subError.message ?? subError);
      return jsonResponse(req, { error: "Internal error" }, 500);
    }
    if (!subscriptions?.length) return jsonResponse(req, { sent: 0, message: "No subscriptions found" }, 200);

    setVapidDetails("mailto:support@sovereign.app", vapidPublicKey, vapidPrivateKey);

    const payload = JSON.stringify({
      title: senderName,
      body: content,
      icon: "/pwa-192x192.png",
      badge: "/pwa-192x192.png",
      tag: `message-${conversationId || "general"}`,
      data: {
        conversationId,
        dealId,
        senderId: callerId,
        url: `/chat/${callerId}?dealId=${dealId || ""}`,
      },
      actions: [
        { action: "reply", title: "Reply" },
        { action: "view", title: "View" },
      ],
      requireInteraction: true,
      vibrate: [200, 100, 200, 100, 200],
    });

    let sentCount = 0;
    for (const sub of subscriptions as any[]) {
      try {
        await sendNotification({ endpoint: sub.endpoint, keys: { p256dh: sub.p256dh, auth: sub.auth } }, payload);
        sentCount++;
      } catch (err: any) {
        if (err?.statusCode === 410 || err?.statusCode === 404) {
          await admin.from("push_subscriptions").delete().eq("endpoint", sub.endpoint);
        } else {
          console.error("send-push delivery failed:", err?.message ?? err);
        }
      }
    }

    return jsonResponse(req, { sent: sentCount }, 200);
  } catch (e) {
    console.error("send-push failed:", e);
    return jsonResponse(req, { error: "Internal error" }, 500);
  }
});
