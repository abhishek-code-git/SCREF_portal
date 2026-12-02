import { NextResponse } from "next/server";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-server";
import { supabaseAdmin } from "@/integrations/supabase/client.server";

const linkSchema = z.object({
  student_id: z.string().uuid(),
  email: z.string().trim().email().max(320),
  full_name: z.string().trim().min(2).max(120),
  phone: z.string().trim().max(40).optional(),
  relationship: z.string().trim().min(2).max(60).default("Parent"),
  is_primary: z.boolean().optional().default(false),
});

const patchSchema = z.object({
  link_id: z.string().uuid(),
  action: z.enum(["revoke", "reactivate"]),
});

const fail = (error: string, status: number) => NextResponse.json({ error }, { status });

async function authorizeSchoolAccess(caller: Awaited<ReturnType<typeof requireSupabaseAuth>>, schoolId: string) {
  const { data: memberships, error } = await caller.supabase
    .from("memberships")
    .select("role,school_id,franchise_id")
    .eq("user_id", caller.userId);
  if (error) return false;

  const isCentral = memberships.some((m) => m.role === "central_super_admin" || m.role === "central_ops_admin");
  if (isCentral) return true;

  const directSchool = memberships.some(
    (m) => m.school_id === schoolId && ["school_principal", "franchise_owner", "admissions_staff"].includes(m.role),
  );
  if (directSchool) {
    const { data: writable } = await caller.supabase.rpc("school_is_writable", { _school_id: schoolId });
    return !!writable;
  }

  const franchiseIds = memberships.filter((m) => m.role === "franchise_owner" && m.franchise_id).map((m) => m.franchise_id!);
  if (franchiseIds.length > 0) {
    const { data: school } = await supabaseAdmin.from("schools").select("franchise_id").eq("id", schoolId).maybeSingle();
    if (school?.franchise_id && franchiseIds.includes(school.franchise_id)) {
      const { data: writable } = await caller.supabase.rpc("school_is_writable", { _school_id: schoolId });
      return !!writable;
    }
  }
  return false;
}

export async function POST(request: Request) {
  let caller: Awaited<ReturnType<typeof requireSupabaseAuth>>;
  try {
    caller = await requireSupabaseAuth(request);
  } catch (cause) {
    return cause instanceof Response ? cause : fail("Unauthorized", 401);
  }

  const parsed = linkSchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return fail(parsed.error.issues[0]?.message ?? "Invalid guardian link details.", 400);
  const payload = parsed.data;

  const { data: student, error: studentErr } = await supabaseAdmin
    .from("students")
    .select("id,school_id,full_name")
    .eq("id", payload.student_id)
    .maybeSingle();
  if (studentErr || !student) return fail("Student record not found.", 404);

  const authorized = await authorizeSchoolAccess(caller, student.school_id);
  if (!authorized) return fail("You are not authorized to link guardians for this school.", 403);

  let parentUserId: string | null = null;
  try {
    const { data, error } = await supabaseAdmin.rpc("admin_find_user_by_email", { _email: payload.email });
    if (error) throw error;
    parentUserId = data;
  } catch {
    return fail("Unable to look up guardian account.", 500);
  }

  const siteUrl = (process.env.NEXT_PUBLIC_SITE_URL || new URL(request.url).origin).replace(/\/$/, "");
  let invited = false;
  if (!parentUserId) {
    const { data, error } = await supabaseAdmin.auth.admin.inviteUserByEmail(payload.email, {
      data: { full_name: payload.full_name, phone: payload.phone ?? "", invited_by_admin: true },
      redirectTo: `${siteUrl}/reset-password`,
    });
    if (error || !data.user) return fail(error?.message ?? "Unable to send guardian invitation.", 400);
    parentUserId = data.user.id;
    invited = true;
  }

  await supabaseAdmin.from("profiles").upsert(
    { user_id: parentUserId, full_name: payload.full_name, phone: payload.phone ?? "" },
    { onConflict: "user_id", ignoreDuplicates: false },
  );

  await supabaseAdmin.from("memberships").upsert(
    { user_id: parentUserId, school_id: student.school_id, role: "parent" },
    { onConflict: "user_id,school_id,role", ignoreDuplicates: true },
  );

  const { data: link, error: linkErr } = await supabaseAdmin
    .from("parent_student_links")
    .upsert(
      {
        school_id: student.school_id,
        parent_user_id: parentUserId,
        student_id: student.id,
        relationship: payload.relationship,
        is_primary: payload.is_primary,
        status: "active",
        invited_email: payload.email.toLowerCase(),
        invited_by: caller.userId,
        revoked_at: null,
        updated_at: new Date().toISOString(),
      },
      { onConflict: "parent_user_id,student_id" },
    )
    .select("id,parent_user_id,student_id,relationship,status,is_primary,invited_email")
    .single();

  if (linkErr) return fail(linkErr.message, 400);

  return NextResponse.json({
    ok: true,
    invited,
    link,
    message: invited
      ? `Invitation sent to ${payload.email} and linked to ${student.full_name}.`
      : `Existing account ${payload.email} linked to ${student.full_name}.`,
  });
}

export async function PATCH(request: Request) {
  let caller: Awaited<ReturnType<typeof requireSupabaseAuth>>;
  try {
    caller = await requireSupabaseAuth(request);
  } catch (cause) {
    return cause instanceof Response ? cause : fail("Unauthorized", 401);
  }

  const parsed = patchSchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return fail("Invalid request.", 400);

  const { data: existing, error: findErr } = await supabaseAdmin
    .from("parent_student_links")
    .select("id,school_id")
    .eq("id", parsed.data.link_id)
    .maybeSingle();
  if (findErr || !existing) return fail("Guardian link not found.", 404);

  const authorized = await authorizeSchoolAccess(caller, existing.school_id);
  if (!authorized) return fail("You are not authorized to manage guardian links for this school.", 403);

  const isRevoke = parsed.data.action === "revoke";
  const { error: updateErr } = await supabaseAdmin
    .from("parent_student_links")
    .update({
      status: isRevoke ? "revoked" : "active",
      revoked_at: isRevoke ? new Date().toISOString() : null,
      updated_at: new Date().toISOString(),
    })
    .eq("id", existing.id);

  if (updateErr) return fail(updateErr.message, 400);
  return NextResponse.json({ ok: true, status: isRevoke ? "revoked" : "active" });
}
