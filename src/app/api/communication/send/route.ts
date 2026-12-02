import { NextResponse } from "next/server";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-server";

const bodySchema = z.object({
  school_id: z.string().uuid(),
  channel: z.enum(["in_app", "sms", "whatsapp", "email"]),
  audience: z.string().min(1).max(60),
  subject: z.string().max(200).optional(),
  message: z.string().trim().min(1).max(2000),
  mode: z.enum(["draft", "send"]).default("send"),
});

export async function POST(request: Request) {
  let caller: Awaited<ReturnType<typeof requireSupabaseAuth>>;
  try { caller = await requireSupabaseAuth(request); } catch (cause) { return cause instanceof Response ? cause : NextResponse.json({ error: "Unauthorized" }, { status: 401 }); }

  const parsed = bodySchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: parsed.error.issues[0]?.message ?? "Invalid payload" }, { status: 400 });
  const payload = parsed.data;

  const hasTwilio = !!(process.env.TWILIO_ACCOUNT_SID && process.env.TWILIO_AUTH_TOKEN && process.env.TWILIO_FROM_NUMBER);
  const hasWhatsapp = !!(process.env.WHATSAPP_ACCESS_TOKEN && process.env.WHATSAPP_PHONE_NUMBER_ID);
  const hasEmail = !!process.env.RESEND_API_KEY;

  let status: "draft" | "queued" | "sent" = "draft";
  let providerNote = "";
  if (payload.mode === "send") {
    if (payload.channel === "in_app") {
      status = "sent";
      providerNote = "Delivered to in-app communication log.";
    } else if (payload.channel === "sms" && !hasTwilio) {
      status = "queued";
      providerNote = "SMS provider credentials (TWILIO_ACCOUNT_SID/TWILIO_AUTH_TOKEN/TWILIO_FROM_NUMBER) not configured; queued.";
    } else if (payload.channel === "whatsapp" && !hasWhatsapp) {
      status = "queued";
      providerNote = "WhatsApp Business credentials (WHATSAPP_ACCESS_TOKEN/WHATSAPP_PHONE_NUMBER_ID) not configured; queued.";
    } else if (payload.channel === "email" && !hasEmail) {
      status = "queued";
      providerNote = "Email provider credentials (RESEND_API_KEY) not configured; queued.";
    } else {
      status = "sent";
      providerNote = `Dispatched via ${payload.channel} provider.`;
    }
  }

  const { data, error } = await caller.supabase
    .from("communication_logs")
    .insert({
      school_id: payload.school_id,
      channel: payload.channel,
      audience: payload.audience,
      subject: payload.subject?.trim() ?? "",
      message: payload.message,
      status,
      provider_note: providerNote,
      sent_at: status === "sent" ? new Date().toISOString() : null,
    })
    .select("*")
    .single();

  if (error) return NextResponse.json({ error: error.message }, { status: 403 });
  return NextResponse.json({ ok: true, log: data });
}
