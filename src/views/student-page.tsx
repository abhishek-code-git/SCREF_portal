"use client";

import Link from "next/link";
import { useQuery } from "@tanstack/react-query";
import { Award, BookOpen, Palette, Sparkles } from "lucide-react";
import { AppShell } from "@/components/app-shell";
import { Panel, Pill } from "@/components/kit";
import { Button } from "@/components/ui/button";
import { useSchoolContext } from "@/hooks/use-school";
import { useStudentPortal } from "@/hooks/use-student-portal";
import { supabase } from "@/integrations/supabase/client";

const todayISO = () => new Date().toISOString().slice(0, 10);

export function StudentPage() {
  const { ready, error } = useSchoolContext();
  const { isStudent, isSupervisor, roster, activeStudent, setSupervisedStudentId, isLoading, error: stuErr } = useStudentPortal();
  const today = todayISO();

  const homeQuery = useQuery({
    queryKey: ["student-preschool-home", activeStudent?.id, today],
    enabled: !!activeStudent,
    queryFn: async () => {
      const s = activeStudent!;
      const [plansRes, learningRes, progressRes, noticesRes] = await Promise.all([
        supabase
          .from("activity_plans")
          .select("id,title,domain,scheduled_time")
          .eq("school_id", s.school_id)
          .eq("plan_date", today)
          .or(`class_id.eq.${s.class_id},class_id.is.null`)
          .order("scheduled_time"),
        supabase
          .from("student_learning_activities")
          .select("id,title,activity_type,instructions")
          .eq("school_id", s.school_id)
          .eq("is_published", true)
          .or(`class_id.eq.${s.class_id},class_id.is.null`)
          .limit(12),
        supabase
          .from("student_activity_progress")
          .select("id,activity_id,stars,teacher_feedback,approved_for_student,completed_at")
          .eq("student_id", s.id)
          .order("completed_at", { ascending: false })
          .limit(20),
        supabase
          .from("notices")
          .select("id,title,body")
          .eq("school_id", s.school_id)
          .in("audience", ["all", "students"])
          .or(`class_id.eq.${s.class_id},class_id.is.null`)
          .order("created_at", { ascending: false })
          .limit(3),
      ]);

      return {
        classActivities: plansRes.data ?? [],
        learningActivities: learningRes.data ?? [],
        progress: progressRes.data ?? [],
        notices: noticesRes.data ?? [],
      };
    },
  });

  if (!ready || isLoading) return <AppShell title="Preschool Home"><div className="surface-panel h-40 animate-pulse" /></AppShell>;
  if (error || stuErr) return <AppShell title="Preschool Home"><Panel title="Access unavailable">{error ?? stuErr}</Panel></AppShell>;
  if (!isStudent && !isSupervisor) return <AppShell title="Preschool Home"><Panel title="Student or teacher access required">Sign in with a student or classroom teacher account.</Panel></AppShell>;
  if (!activeStudent) {
    return (
      <AppShell title="Preschool Home">
        <Panel title="No child profile linked">
          {isStudent
            ? "Ask your teacher or principal to link your account, or use Supervised Classroom Mode on a teacher device."
            : "No active children found in your assigned classrooms yet."}
        </Panel>
      </AppShell>
    );
  }

  const d = homeQuery.data;
  const totalStars = (d?.progress ?? []).reduce((sum, p) => sum + Number(p.stars || 0), 0);

  return (
    <AppShell
      title={`Hi, ${activeStudent.first_name}!`}
      subtitle={`${activeStudent.school_name} · ${activeStudent.class_name}`}
      actions={
        isSupervisor && setSupervisedStudentId && roster.length > 0 ? (
          <select
            aria-label="Supervised child selector"
            value={activeStudent.id}
            onChange={(e) => setSupervisedStudentId(e.target.value)}
            className="h-9 rounded-md border border-input bg-background px-3 text-xs font-medium"
          >
            {roster.map((c) => <option key={c.id} value={c.id}>Supervised: {c.full_name} ({c.class_name})</option>)}
          </select>
        ) : undefined
      }
    >
      <div className="space-y-6">
        {isSupervisor && (
          <div role="status" className="rounded-lg border border-primary/30 bg-primary/5 px-4 py-2.5 text-xs font-medium text-foreground">
            Supervised Classroom Mode · Viewing child workspace for <span className="font-bold">{activeStudent.full_name}</span>. Only authorized classroom teachers and school leadership can switch children.
          </div>
        )}

        {/* Child-friendly hero card */}
        <div className="surface-panel flex flex-col items-start justify-between gap-4 bg-gradient-to-r from-primary/10 via-background to-amber-500/10 p-6 sm:flex-row sm:items-center">
          <div className="flex items-center gap-4">
            <div className="flex h-16 w-16 shrink-0 items-center justify-center rounded-2xl bg-primary text-2xl font-bold text-primary-foreground shadow-sm">
              {activeStudent.first_name.slice(0, 1).toUpperCase()}
            </div>
            <div>
              <h2 className="font-display text-2xl font-bold">Welcome, {activeStudent.first_name}!</h2>
              <p className="text-sm text-muted-foreground">{activeStudent.class_name} · {totalStars} Star{totalStars === 1 ? "" : "s"} earned</p>
            </div>
          </div>
          <div className="flex flex-wrap gap-3">
            <Button size="lg" className="h-12 rounded-xl px-6 text-base" asChild>
              <Link href="/student/activities"><Palette className="mr-2 h-5 w-5" />Play &amp; Learn</Link>
            </Button>
            <Button size="lg" variant="outline" className="h-12 rounded-xl px-6 text-base" asChild>
              <Link href="/student/progress"><Award className="mr-2 h-5 w-5" />My Stars</Link>
            </Button>
          </div>
        </div>

        {/* Large touch-friendly activity cards */}
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          {[
            { title: "Colors & Shapes", desc: "Match bright colors & shapes", href: "/student/activities?mode=colors", tone: "bg-rose-500/10 border-rose-500/20" },
            { title: "Letters & Numbers", desc: "Tap ABCs & count 1-10", href: "/student/activities?mode=letters", tone: "bg-sky-500/10 border-sky-500/20" },
            { title: "Stories & Words", desc: "Listen & learn new words", href: "/student/activities?mode=story", tone: "bg-amber-500/10 border-amber-500/20" },
            { title: "Creative Drawing", desc: "Draw freely with colors", href: "/student/activities?mode=drawing", tone: "bg-emerald-500/10 border-emerald-500/20" },
          ].map((card) => (
            <Link key={card.title} href={card.href} className={`block rounded-2xl border p-5 transition-transform hover:-translate-y-0.5 ${card.tone}`}>
              <Sparkles className="h-7 w-7 text-primary" />
              <p className="mt-3 font-display text-lg font-bold">{card.title}</p>
              <p className="mt-1 text-xs text-muted-foreground">{card.desc}</p>
            </Link>
          ))}
        </div>

        <div className="grid gap-4 lg:grid-cols-2">
          <Panel title="Today's Classroom Schedule" subtitle={activeStudent.class_name}>
            {homeQuery.isPending ? (
              <p className="text-sm text-muted-foreground">Loading today&apos;s plan…</p>
            ) : (d?.classActivities.length ?? 0) === 0 ? (
              <p className="py-6 text-center text-sm text-muted-foreground">No classroom activities posted for today yet.</p>
            ) : (
              <ul className="divide-y divide-border">
                {d!.classActivities.map((a) => (
                  <li key={a.id} className="flex items-center justify-between gap-3 py-3 text-sm">
                    <div className="flex items-center gap-2.5">
                      <BookOpen className="h-4 w-4 text-primary" />
                      <span className="font-medium">{a.title}</span>
                    </div>
                    <Pill tone="muted">{a.scheduled_time || a.domain.replace(/_/g, " ")}</Pill>
                  </li>
                ))}
              </ul>
            )}
          </Panel>

          <Panel title="Teacher Messages & Class Notes">
            {(d?.notices.length ?? 0) === 0 ? (
              <p className="py-6 text-center text-sm text-muted-foreground">No class notices right now.</p>
            ) : (
              <ul className="space-y-2.5 text-sm">
                {d!.notices.map((n) => (
                  <li key={n.id} className="rounded-lg bg-surface p-3">
                    <p className="font-semibold">{n.title}</p>
                    <p className="mt-1 text-xs text-muted-foreground">{n.body}</p>
                  </li>
                ))}
              </ul>
            )}
          </Panel>
        </div>
      </div>
    </AppShell>
  );
}
