"use client";

import { useQuery } from "@tanstack/react-query";
import Link from "next/link";
import { ArrowLeft, Printer } from "lucide-react";
import { AppShell } from "@/components/app-shell";
import { Panel } from "@/components/kit";
import { Button } from "@/components/ui/button";
import { useSchoolContext } from "@/hooks/use-school";
import { supabase } from "@/integrations/supabase/client";

type StudentRow = { id: string; full_name: string; admission_no: string | null; roll_no: number; parent_name: string; date_of_birth: string | null; class_id: string };
type ClassRow = { id: string; name: string; section: string };
type MarkRow = { id: string; exam_id: string; subject_id: string; marks_obtained: number | null; max_marks: number };
type ExamRow = { id: string; name: string; status: string };
type SubjectRow = { id: string; name: string; code: string };

export function StudentReportCardPage({ studentId }: { studentId: string }) {
  const { activeSchool, ready } = useSchoolContext();

  const query = useQuery({
    queryKey: ["student-report-card", studentId, activeSchool?.id],
    enabled: ready && !!activeSchool && !!studentId,
    queryFn: async () => {
      const [stuRes, marksRes, examsRes, subRes] = await Promise.all([
        supabase.from("students").select("id,full_name,admission_no,roll_no,parent_name,date_of_birth,class_id").eq("id", studentId).maybeSingle(),
        supabase.from("exam_marks").select("id,exam_id,subject_id,marks_obtained,max_marks").eq("student_id", studentId),
        supabase.from("exams").select("id,name,status").eq("school_id", activeSchool!.id).eq("status", "published"),
        supabase.from("subjects").select("id,name,code").eq("school_id", activeSchool!.id),
      ]);
      const err = stuRes.error ?? marksRes.error ?? examsRes.error ?? subRes.error;
      if (err) throw err;
      const student = stuRes.data as StudentRow | null;
      const clsRes = student?.class_id ? await supabase.from("classes").select("id,name,section").eq("id", student.class_id).maybeSingle() : { data: null, error: null };
      if (clsRes.error) throw clsRes.error;
      return {
        student,
        klass: clsRes.data as ClassRow | null,
        marks: (marksRes.data ?? []) as MarkRow[],
        exams: (examsRes.data ?? []) as ExamRow[],
        subjects: (subRes.data ?? []) as SubjectRow[],
      };
    },
  });

  if (!ready || query.isPending) return <AppShell title="Report Card"><div className="surface-panel h-40 animate-pulse" /></AppShell>;
  if (query.error) return <AppShell title="Report Card"><Panel title="Unable to load report card">{query.error.message}</Panel></AppShell>;
  if (!query.data?.student || !activeSchool) return <AppShell title="Report Card"><Panel title="Student not found"><Button asChild variant="outline"><Link href="/students">Back to students</Link></Button></Panel></AppShell>;

  const { student, klass, marks, exams, subjects } = query.data;
  const subMap = new Map(subjects.map((s) => [s.id, s]));
  const publishedExamIds = new Set(exams.map((e) => e.id));
  const publishedMarks = marks.filter((m) => publishedExamIds.has(m.exam_id));

  return (
    <AppShell
      title="Report Card"
      subtitle={`${student.full_name} · ${activeSchool.name}`}
      actions={
        <div className="print:hidden flex gap-2">
          <Button variant="outline" size="sm" asChild><Link href={`/students/${student.id}`}><ArrowLeft className="mr-1 h-4 w-4" />Back</Link></Button>
          <Button size="sm" onClick={() => window.print()}><Printer className="mr-1 h-4 w-4" />Print / Save PDF</Button>
        </div>
      }
    >
      <div className="surface-panel mx-auto max-w-3xl space-y-6 p-8 print:border-0 print:shadow-none">
        <div className="border-b border-border pb-4 text-center">
          <h2 className="font-display text-2xl font-semibold">{activeSchool.name}</h2>
          <p className="text-xs text-muted-foreground">{[activeSchool.address, activeSchool.city, activeSchool.state].filter(Boolean).join(", ")}</p>
          <p className="mt-2 text-sm font-semibold uppercase tracking-wider">Academic Progress Report · {activeSchool.academic_year}</p>
        </div>

        <div className="grid gap-3 text-sm sm:grid-cols-2">
          <p><span className="text-muted-foreground">Student:</span> <strong>{student.full_name}</strong></p>
          <p><span className="text-muted-foreground">Admission No:</span> <strong>{student.admission_no ?? "—"}</strong></p>
          <p><span className="text-muted-foreground">Class:</span> <strong>{klass ? `${klass.name} ${klass.section}` : "—"}</strong> (Roll {student.roll_no})</p>
          <p><span className="text-muted-foreground">Parent:</span> <strong>{student.parent_name || "—"}</strong></p>
        </div>

        {exams.length === 0 || publishedMarks.length === 0 ? (
          <p className="py-8 text-center text-sm text-muted-foreground">No published exam results available for this student yet.</p>
        ) : (
          exams.map((exam) => {
            const rows = publishedMarks.filter((m) => m.exam_id === exam.id);
            if (!rows.length) return null;
            const totalObtained = rows.reduce((s, r) => s + (r.marks_obtained ?? 0), 0);
            const totalMax = rows.reduce((s, r) => s + r.max_marks, 0);
            const pct = totalMax ? Math.round((totalObtained / totalMax) * 1000) / 10 : 0;
            return (
              <div key={exam.id} className="space-y-2">
                <h3 className="font-display font-semibold">{exam.name}</h3>
                <table className="w-full border border-border text-sm">
                  <thead className="bg-surface text-left text-xs uppercase text-muted-foreground">
                    <tr><th className="border-b px-3 py-2">Subject</th><th className="border-b px-3 py-2">Marks</th><th className="border-b px-3 py-2">Max</th></tr>
                  </thead>
                  <tbody>
                    {rows.map((r) => {
                      const sub = subMap.get(r.subject_id);
                      return (
                        <tr key={r.id} className="border-b border-border">
                          <td className="px-3 py-2">{sub ? `${sub.name} (${sub.code})` : "Subject"}</td>
                          <td className="px-3 py-2 tabular-nums">{r.marks_obtained ?? "—"}</td>
                          <td className="px-3 py-2 tabular-nums">{r.max_marks}</td>
                        </tr>
                      );
                    })}
                    <tr className="bg-surface font-semibold">
                      <td className="px-3 py-2">Total ({pct}%)</td>
                      <td className="px-3 py-2 tabular-nums">{totalObtained}</td>
                      <td className="px-3 py-2 tabular-nums">{totalMax}</td>
                    </tr>
                  </tbody>
                </table>
              </div>
            );
          })
        )}
      </div>
    </AppShell>
  );
}
