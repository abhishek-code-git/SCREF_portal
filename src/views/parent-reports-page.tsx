"use client";

import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { AppShell } from "@/components/app-shell";
import { Panel, Pill } from "@/components/kit";
import { ParentChildBar } from "@/components/parent-child-bar";
import { Input } from "@/components/ui/input";
import { useParentChildren } from "@/hooks/use-parent-children";
import { useSchoolContext } from "@/hooks/use-school";
import { supabase } from "@/integrations/supabase/client";

const todayISO = () => new Date().toISOString().slice(0, 10);

export function ParentReportsPage() {
  const { activeRole, ready, error } = useSchoolContext();
  const { children, activeChild, setActiveChildId, isLoading, error: childErr } = useParentChildren();
  const [date, setDate] = useState(todayISO);
  const isToday = date === todayISO();

  const reportQuery = useQuery({
    queryKey: ["parent-daily-report", activeChild?.id, date],
    enabled: !!activeChild && !!date,
    queryFn: async () => {
      const child = activeChild!;
      const [updateRes, careRes, plansRes, completionsRes, historyRes] = await Promise.all([
        supabase
          .from("parent_daily_updates")
          .select("summary_text,highlights,published_at")
          .eq("student_id", child.id)
          .eq("update_date", date)
          .eq("status", "published")
          .maybeSingle(),
        supabase
          .from("daily_care_logs")
          .select("meals_notes,nap_notes,toileting_notes,mood,care_summary")
          .eq("student_id", child.id)
          .eq("log_date", date)
          .maybeSingle(),
        supabase
          .from("activity_plans")
          .select("id,title,domain,scheduled_time,description")
          .eq("school_id", child.school_id)
          .eq("plan_date", date)
          .or(`class_id.eq.${child.class_id},class_id.is.null`)
          .order("scheduled_time"),
        supabase
          .from("activity_completions")
          .select("activity_plan_id,observation_notes,completed_at")
          .eq("class_id", child.class_id)
          .gte("completed_at", `${date}T00:00:00`)
          .lte("completed_at", `${date}T23:59:59`),
        supabase
          .from("parent_daily_updates")
          .select("id,update_date,summary_text,highlights")
          .eq("student_id", child.id)
          .eq("status", "published")
          .order("update_date", { ascending: false })
          .limit(10),
      ]);

      const completionByPlan = new Map((completionsRes.data ?? []).map((c) => [c.activity_plan_id, c]));
      return {
        dailyUpdate: updateRes.data,
        careLog: careRes.data,
        activities: (plansRes.data ?? []).map((p) => ({ ...p, completion: completionByPlan.get(p.id) ?? null })),
        recentUpdates: historyRes.data ?? [],
      };
    },
  });

  if (!ready || isLoading) return <AppShell title="Daily Preschool Report"><div className="surface-panel h-40 animate-pulse" /></AppShell>;
  if (error || childErr) return <AppShell title="Daily Preschool Report"><Panel title="Access unavailable">{error ?? childErr}</Panel></AppShell>;
  if (activeRole !== "parent") return <AppShell title="Daily Preschool Report"><Panel title="Parent account required">Select your parent membership.</Panel></AppShell>;
  if (!activeChild) return <AppShell title="Daily Preschool Report"><Panel title="No linked children">Ask your school administrator to link your child.</Panel></AppShell>;

  const d = reportQuery.data;
  const hasAnyForDate = !!(d?.dailyUpdate || d?.careLog || (d?.activities.length ?? 0) > 0);

  return (
    <AppShell
      title="Daily Preschool Report"
      subtitle={isToday ? `Today (${date})` : `Historical report (${date})`}
      actions={<Input type="date" max={todayISO()} value={date} onChange={(e) => setDate(e.target.value)} className="h-9 w-40" />}
    >
      <div className="space-y-6">
        <ParentChildBar childrenList={children} activeChild={activeChild} onSelect={setActiveChildId} />

        {reportQuery.isPending ? (
          <div className="surface-panel h-40 animate-pulse" />
        ) : !hasAnyForDate ? (
          <Panel title={isToday ? "Today's Report" : `Report for ${date}`}>
            <p className="py-6 text-center text-sm text-muted-foreground">
              Your child&apos;s daily update hasn&apos;t been shared yet for {date}.
            </p>
          </Panel>
        ) : (
          <div className="grid gap-4 lg:grid-cols-2">
            <Panel title="Teacher's Daily Note" subtitle={isToday ? "Today's published summary" : `Published for ${date}`}>
              {d?.dailyUpdate ? (
                <div className="space-y-2 text-sm">
                  <p className="leading-relaxed">{d.dailyUpdate.summary_text}</p>
                  {d.dailyUpdate.highlights && (
                    <div className="rounded-lg bg-surface p-3 text-xs text-muted-foreground">
                      <span className="font-semibold text-foreground">Highlights: </span>{d.dailyUpdate.highlights}
                    </div>
                  )}
                </div>
              ) : (
                <p className="text-sm text-muted-foreground">No teacher daily note has been published for this date yet.</p>
              )}
            </Panel>

            <Panel title="Meals, Nap & Care Log" subtitle="Recorded by classroom teachers">
              {d?.careLog ? (
                <div className="grid gap-3 text-sm sm:grid-cols-2">
                  <div className="rounded-lg bg-surface p-3">
                    <p className="text-xs font-semibold uppercase text-muted-foreground">Meals &amp; Snacks</p>
                    <p className="mt-1">{d.careLog.meals_notes || "Not recorded"}</p>
                  </div>
                  <div className="rounded-lg bg-surface p-3">
                    <p className="text-xs font-semibold uppercase text-muted-foreground">Nap &amp; Rest</p>
                    <p className="mt-1">{d.careLog.nap_notes || "Not recorded"}</p>
                  </div>
                  <div className="rounded-lg bg-surface p-3">
                    <p className="text-xs font-semibold uppercase text-muted-foreground">Toileting &amp; Care</p>
                    <p className="mt-1">{d.careLog.toileting_notes || "Not recorded"}</p>
                  </div>
                  <div className="rounded-lg bg-surface p-3">
                    <p className="text-xs font-semibold uppercase text-muted-foreground">Mood &amp; Comfort</p>
                    <p className="mt-1">{[d.careLog.mood, d.careLog.care_summary].filter(Boolean).join(" · ") || "Not recorded"}</p>
                  </div>
                </div>
              ) : (
                <p className="text-sm text-muted-foreground">No meal, nap, or care entries were recorded for this date.</p>
              )}
            </Panel>

            <Panel title="Classroom Activities" subtitle={`${d?.activities.length ?? 0} planned`} className="lg:col-span-2">
              {(d?.activities.length ?? 0) === 0 ? (
                <p className="text-sm text-muted-foreground">No classroom activities scheduled for this date.</p>
              ) : (
                <ul className="divide-y divide-border">
                  {d!.activities.map((a) => (
                    <li key={a.id} className="flex flex-wrap items-start justify-between gap-3 py-3 text-sm">
                      <div>
                        <p className="font-medium">{a.title}</p>
                        <p className="text-xs text-muted-foreground">
                          {a.domain.replace(/_/g, " ")}{a.scheduled_time ? ` · ${a.scheduled_time}` : ""}
                          {a.description ? ` — ${a.description}` : ""}
                        </p>
                        {a.completion?.observation_notes && (
                          <p className="mt-1 text-xs text-foreground">Teacher note: {a.completion.observation_notes}</p>
                        )}
                      </div>
                      <Pill tone={a.completion ? "navy" : "muted"}>{a.completion ? "Completed" : "Scheduled"}</Pill>
                    </li>
                  ))}
                </ul>
              )}
            </Panel>
          </div>
        )}

        {(d?.recentUpdates.length ?? 0) > 0 && (
          <Panel title="Recent Published Updates" subtitle="Select a date above or click below to view">
            <div className="divide-y divide-border">
              {d!.recentUpdates.map((u) => (
                <button key={u.id} type="button" onClick={() => setDate(u.update_date)} className="flex w-full items-start justify-between gap-3 py-3 text-left text-sm hover:bg-surface/60">
                  <div>
                    <p className="font-medium">{u.update_date}</p>
                    <p className="line-clamp-1 text-xs text-muted-foreground">{u.summary_text}</p>
                  </div>
                  <Pill tone={u.update_date === date ? "navy" : "muted"}>View</Pill>
                </button>
              ))}
            </div>
          </Panel>
        )}
      </div>
    </AppShell>
  );
}
