"use client";

import { useQuery } from "@tanstack/react-query";
import { Award, Star } from "lucide-react";
import { AppShell } from "@/components/app-shell";
import { Panel, Pill, StatGrid } from "@/components/kit";
import { useSchoolContext } from "@/hooks/use-school";
import { useStudentPortal } from "@/hooks/use-student-portal";
import { supabase } from "@/integrations/supabase/client";

export function StudentProgressPage() {
  const { ready, error } = useSchoolContext();
  const { isStudent, isSupervisor, roster, activeStudent, setSupervisedStudentId, isLoading, error: stuErr } = useStudentPortal();

  const query = useQuery({
    queryKey: ["student-my-progress", activeStudent?.id],
    enabled: !!activeStudent,
    queryFn: async () => {
      const [progRes, actRes] = await Promise.all([
        supabase
          .from("student_activity_progress")
          .select("id,activity_id,status,stars,teacher_feedback,approved_for_student,completed_at")
          .eq("student_id", activeStudent!.id)
          .order("completed_at", { ascending: false }),
        supabase
          .from("student_learning_activities")
          .select("id,title,activity_type")
          .eq("school_id", activeStudent!.school_id),
      ]);
      if (progRes.error) throw progRes.error;
      const titleById = new Map((actRes.data ?? []).map((a) => [a.id, a]));
      return (progRes.data ?? []).map((p) => ({
        ...p,
        activity: titleById.get(p.activity_id) ?? null,
      }));
    },
  });

  if (!ready || isLoading) return <AppShell title="My Progress"><div className="surface-panel h-40 animate-pulse" /></AppShell>;
  if (error || stuErr) return <AppShell title="My Progress"><Panel title="Access unavailable">{error ?? stuErr}</Panel></AppShell>;
  if (!isStudent && !isSupervisor) return <AppShell title="My Progress"><Panel title="Access required">Sign in as a student or classroom teacher.</Panel></AppShell>;
  if (!activeStudent) return <AppShell title="My Progress"><Panel title="No child selected">No linked child found.</Panel></AppShell>;

  const rows = query.data ?? [];
  const totalStars = rows.reduce((s, r) => s + Number(r.stars || 0), 0);

  return (
    <AppShell
      title={`${activeStudent.first_name}'s Stars`}
      subtitle="Personal learning milestones (encouragement only, no rankings)"
      actions={
        isSupervisor && setSupervisedStudentId && roster.length > 0 ? (
          <select value={activeStudent.id} onChange={(e) => setSupervisedStudentId(e.target.value)} className="h-9 rounded-md border border-input bg-background px-3 text-xs">
            {roster.map((c) => <option key={c.id} value={c.id}>{c.full_name}</option>)}
          </select>
        ) : undefined
      }
    >
      <div className="space-y-6">
        <StatGrid items={[
          ["Stars Earned", String(totalStars), "Keep exploring!"],
          ["Activities Completed", String(rows.length), activeStudent.class_name],
          ["Badges", rows.length >= 3 ? "Super Explorer" : rows.length >= 1 ? "First Star" : "Getting Started", "Personal best"],
        ]} />

        <Panel title="Completed Activities & Teacher Encouragement">
          {query.isPending ? (
            <p className="text-sm text-muted-foreground">Loading stars…</p>
          ) : rows.length === 0 ? (
            <div className="py-10 text-center text-sm text-muted-foreground">
              <Award className="mx-auto mb-2 h-8 w-8 opacity-50" />
              Complete your first learning activity to earn stars!
            </div>
          ) : (
            <ul className="divide-y divide-border">
              {rows.map((r) => (
                <li key={r.id} className="flex flex-wrap items-center justify-between gap-3 py-3 text-sm">
                  <div>
                    <p className="font-semibold">{r.activity?.title ?? "Learning Activity"}</p>
                    <p className="text-xs text-muted-foreground">
                      {new Date(r.completed_at).toLocaleDateString("en-IN")}
                      {r.approved_for_student && r.teacher_feedback ? ` · Teacher says: "${r.teacher_feedback}"` : ""}
                    </p>
                  </div>
                  <Pill tone="navy"><Star className="mr-1 inline h-3.5 w-3.5" />{r.stars} Stars</Pill>
                </li>
              ))}
            </ul>
          )}
        </Panel>
      </div>
    </AppShell>
  );
}
