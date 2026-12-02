import { NextResponse } from "next/server";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-server";
import { supabaseAdmin } from "@/integrations/supabase/client.server";

const ALLOWED_MIME = new Set(["application/pdf", "image/jpeg", "image/png", "image/webp"]);
const MAX_BYTES = 5 * 1024 * 1024;

const schema = z.discriminatedUnion("action", [
  z.object({
    action: z.literal("upload_url"),
    student_id: z.string().uuid(),
    file_name: z.string().trim().min(1).max(160),
    mime_type: z.string().trim(),
    size_bytes: z.number().int().positive().max(MAX_BYTES),
  }),
  z.object({
    action: z.literal("download_url"),
    document_id: z.string().uuid(),
  }),
]);

const fail = (error: string, status: number) => NextResponse.json({ error }, { status });

async function canAccessStudentDocs(caller: Awaited<ReturnType<typeof requireSupabaseAuth>>, studentId: string) {
  const { data: student } = await supabaseAdmin
    .from("students")
    .select("id,school_id,class_id")
    .eq("id", studentId)
    .maybeSingle();
  if (!student) return { ok: false as const, schoolId: null, isStaff: false };

  const { data: memberships } = await caller.supabase
    .from("memberships")
    .select("role,school_id")
    .eq("user_id", caller.userId);

  const isCentral = (memberships ?? []).some((m) => m.role === "central_super_admin" || m.role === "central_ops_admin");
  const isLeader = (memberships ?? []).some(
    (m) => m.school_id === student.school_id && ["school_principal", "franchise_owner", "admissions_staff"].includes(m.role),
  );
  if (isCentral || isLeader) return { ok: true as const, schoolId: student.school_id, isStaff: true };

  const { data: teacherAssign } = await supabaseAdmin
    .from("class_teacher_assignments")
    .select("id")
    .eq("class_id", student.class_id)
    .eq("teacher_user_id", caller.userId)
    .maybeSingle();
  if (teacherAssign) return { ok: true as const, schoolId: student.school_id, isStaff: true };

  const { data: activeLink } = await supabaseAdmin
    .from("parent_student_links")
    .select("id")
    .eq("student_id", studentId)
    .eq("parent_user_id", caller.userId)
    .eq("status", "active")
    .maybeSingle();
  if (activeLink) return { ok: true as const, schoolId: student.school_id, isStaff: false };

  return { ok: false as const, schoolId: null, isStaff: false };
}

export async function POST(request: Request) {
  let caller: Awaited<ReturnType<typeof requireSupabaseAuth>>;
  try {
    caller = await requireSupabaseAuth(request);
  } catch (cause) {
    return cause instanceof Response ? cause : fail("Unauthorized", 401);
  }

  const parsed = schema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return fail(parsed.error.issues[0]?.message ?? "Invalid document request.", 400);
  const body = parsed.data;

  if (body.action === "upload_url") {
    if (!ALLOWED_MIME.has(body.mime_type)) {
      return fail("Unsupported file type. Allowed: PDF, JPEG, PNG, WEBP.", 400);
    }
    const access = await canAccessStudentDocs(caller, body.student_id);
    if (!access.ok || !access.schoolId) return fail("Forbidden", 403);

    const safeName = body.file_name.replace(/[^a-zA-Z0-9._-]/g, "_");
    const storagePath = `${access.schoolId}/${body.student_id}/${Date.now()}-${safeName}`;
    const { data, error } = await supabaseAdmin.storage
      .from("student-documents")
      .createSignedUploadUrl(storagePath);
    if (error || !data) return fail(error?.message ?? "Unable to create upload URL.", 400);

    return NextResponse.json({
      ok: true,
      school_id: access.schoolId,
      storage_path: storagePath,
      signed_url: data.signedUrl,
      token: data.token,
    });
  }

  const { data: doc, error: docErr } = await supabaseAdmin
    .from("student_documents")
    .select("id,student_id,storage_path,parent_visible")
    .eq("id", body.document_id)
    .maybeSingle();
  if (docErr || !doc || !doc.storage_path) return fail("Document not found.", 404);

  const access = await canAccessStudentDocs(caller, doc.student_id);
  if (!access.ok || (!access.isStaff && !doc.parent_visible)) {
    return fail("Forbidden", 403);
  }

  const { data, error } = await supabaseAdmin.storage
    .from("student-documents")
    .createSignedUrl(doc.storage_path, 120);
  if (error || !data) return fail(error?.message ?? "Unable to generate download link.", 400);

  return NextResponse.json({ ok: true, signed_url: data.signedUrl });
}
