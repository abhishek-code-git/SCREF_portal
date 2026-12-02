"use client";

import Link from "next/link";
import { useMemo, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { MessageSquare, Sparkles } from "lucide-react";
import { AppShell } from "@/components/app-shell";
import { Panel, Pill } from "@/components/kit";
import { ParentChildBar } from "@/components/parent-child-bar";
import { Button } from "@/components/ui/button";
import { useParentChildren } from "@/hooks/use-parent-children";
import { useSchoolContext } from "@/hooks/use-school";
import { supabase } from "@/integrations/supabase/client";

type Obs = {
  id: string;
  domain: string;
  milestone_title: string;
  observation_date: string;
  progress_level: string;
  parent_summary: string;
};

export function ParentDevelopmentPage() {
  const { activeRole, ready, error } = useSchoolContext();
  const { children, activeChild, setActiveChildId, isLoading, error: childErr } = useParentChildren();
  const [domainFilter, setDomainFilter] = useState("all");

  const query = useQuery({
    queryKey: ["parent-development-progress", activeChild?.id],
    enabled: !!activeChild,
    queryFn: async () => {
      const [obsRes, progRes] = await Promise.all([
        supabase
          .from("child_observations")
          .select("id,domain,milestone_title,observation_date,progress_level,parent_summary")
          .eq("student_id", activeChild!.id)
          .eq("review_status", "published")
          .order("observation_date", { ascending: false })
          .limit(60),
        supabase
          .from("student_activity_progress")
          .select("id,activity_id,status,stars,teacher_feedback,approved_for_student,completed_at")
          .eq("student_id", activeChild!.id)
          .order("completed_at", { ascending: false })
          .limit(30),
      ]);
      if (obsRes.error) throw obsRes.error;
      return {
        observations: (obsRes.data ?? []) as Obs[],
        activityProgress: progRes.data ?? [],
      };
    },
  });

  const observations = useMemo(() => query.data?.observations ?? [], [query.data]);
  const domains = useMemo(() => [...new Set(observations.map((o) => o.domain))], [observations]);
  const filtered = useMemo(
    () => (domainFilter === "all" ? observations : observations.filter((o) => o.domain === domainFilter)),
    [observations, domainFilter],
  );

  if (!ready || isLoading) return <AppShell title="Learning & Development"><div className="surface-panel h-40 animate-pulse" /></AppShell>;
  if (error || childErr) return <AppShell title="Learning & Development"><Panel title="Access unavailable">{error ?? childErr}</Panel></AppShell>;
  if (activeRole !== "parent") return <AppShell title="Learning & Development"><Panel title="Parent account required">Select your parent membership.</Panel></AppShell>;
  if (!activeChild) return <AppShell title="Learning & Development"><Panel title="No linked children">Ask your school administrator to link your child.</Panel></AppShell>;

  return (
    <AppShell
      title="Learning & Development"
      subtitle="Teacher-published developmental observations & learning milestones"
      actions={
        <Button size="sm" asChild>
          <Link href="/parent/messages"><MessageSquare className="mr-1.5 h-4 w-4" />Ask Teacher</Link>
        </Button>
      }
    >
      <div className="space-y-6">
        <ParentChildBar childrenList={children} activeChild={activeChild} onSelect={setActiveChildId} />

        <Panel
          title="Development Timeline"
          subtitle="Observations shared by your child's teachers (informational preschool milestones, not medical diagnoses)"
          action={
            domains.length > 0 ? (
              <select
                value={domainFilter}
                onChange={(e) => setDomainFilter(e.target.value)}
                className="h-9 rounded-md border border-input bg-background px-3 text-xs"
              >
                <option value="all">All domains</option>
                {domains.map((d) => <option key={d} value={d}>{d.replace(/_/g, " ")}</option>)}
              </select>
            ) : undefined
          }
        >
          {query.isPending ? (
            <p className="text-sm text-muted-foreground">Loading observations…</p>
          ) : filtered.length === 0 ? (
            <div className="py-10 text-center text-sm text-muted-foreground">
              <Sparkles className="mx-auto mb-2 h-7 w-7 opacity-50" />
              No published developmental observations yet for {activeChild.full_name}.
            </div>
          ) : (
            <div className="space-y-3">
              {filtered.map((o) => (
                <div key={o.id} className="rounded-lg border border-border bg-surface p-4 text-sm">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-semibold">{o.milestone_title}</span>
                      <Pill tone="navy">{o.domain.replace(/_/g, " ")}</Pill>
                    </div>
                    <div className="flex items-center gap-2">
                      <Pill tone="muted">{o.progress_level}</Pill>
                      <span className="text-xs text-muted-foreground">{o.observation_date}</span>
                    </div>
                  </div>
                  {o.parent_summary && <p className="mt-2 text-xs leading-relaxed text-muted-foreground">{o.parent_summary}</p>}
                </div>
              ))}
            </div>
          )}
        </Panel>

        {(query.data?.activityProgress.length ?? 0) > 0 && (
          <Panel title="Recent Preschool Learning Activities" subtitle={`${query.data!.activityProgress.length} recorded`}>
            <div className="divide-y divide-border">
              {query.data!.activityProgress.map((p) => (
                <div key={p.id} className="flex flex-wrap items-center justify-between gap-2 py-2.5 text-sm">
                  <div>
                    <p className="font-medium">Activity completed · {new Date(p.completed_at).toLocaleDateString("en-IN")}</p>
                    {p.approved_for_student && p.teacher_feedback && (
                      <p className="text-xs text-muted-foreground">Teacher feedback: {p.teacher_feedback}</p>
                    )}
                  </div>
                  <Pill tone="navy">{p.stars} star{p.stars === 1 ? "" : "s"}</Pill>
                </div>
              ))}
            </div>
          </Panel>
        )}
      </div>
    </AppShell>
  );
}
