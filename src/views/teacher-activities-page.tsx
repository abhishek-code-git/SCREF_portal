"use client";

import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { CheckCircle2, Palette } from "lucide-react";
import { toast } from "sonner";
import { AppShell } from "@/components/app-shell";
import { Panel, Pill } from "@/components/kit";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { useSchoolContext } from "@/hooks/use-school";
import { useTeacherClasses } from "@/hooks/use-teacher-classes";
import { supabase } from "@/integrations/supabase/client";
import { classLabel } from "@/lib/school-data";

type PlanRow = { id: string; class_id: string | null; title: string; domain: string; plan_date: string; scheduled_time: string; description: string; materials: string };
type CompRow = { id: string; activity_plan_id: string; class_id: string; observation_notes: string; needs_followup: boolean };

export function TeacherActivitiesPage() {
  const { user, activeSchool, ready, error } = useSchoolContext();
  const { classes, loading: classesLoading } = useTeacherClasses();
  const queryClient = useQueryClient();
  const [selectedClassId, setSelectedClassId] = useState("");
  const [notes, setNotes] = useState<Record<string, string>>({});
  const [followup, setFollowup] = useState<Record<string, boolean>>({});

  const activeClassId = selectedClassId || classes[0]?.id || "";

  const query = useQuery({
    queryKey: ["teacher-activities", activeSchool?.id, activeClassId],
    enabled: !!activeSchool && !!activeClassId,
    queryFn: async () => {
      const [plansRes, compRes] = await Promise.all([
        supabase.from("activity_plans").select("*").eq("school_id", activeSchool!.id).in("status", ["published", "completed"]).order("plan_date", { ascending: false }).limit(50),
        supabase.from("activity_completions").select("*").eq("class_id", activeClassId),
      ]);
      const err = plansRes.error ?? compRes.error;
      if (err) throw err;
      const plans = ((plansRes.data ?? []) as PlanRow[]).filter((p) => !p.class_id || p.class_id === activeClassId);
      const compMap = new Map(((compRes.data ?? []) as CompRow[]).map((c) => [c.activity_plan_id, c]));
      return { plans, compMap };
    },
  });

  const completeMut = useMutation({
    mutationFn: async (planId: string) => {
      const { error: e } = await supabase.from("activity_completions").upsert({
        school_id: activeSchool!.id,
        activity_plan_id: planId,
        class_id: activeClassId,
        completed_by: user?.id ?? null,
        observation_notes: (notes[planId] ?? "").trim(),
        needs_followup: !!followup[planId],
      }, { onConflict: "activity_plan_id,class_id" });
      if (e) throw e;
    },
    onSuccess: async () => {
      toast.success("Activity completion recorded.");
      await queryClient.invalidateQueries({ queryKey: ["teacher-activities", activeSchool?.id, activeClassId] });
    },
    onError: (e: Error) => toast.error(e.message),
  });

  if (!ready || classesLoading) return <AppShell title="Daily Activities"><div className="surface-panel h-40 animate-pulse" /></AppShell>;
  if (error) return <AppShell title="Daily Activities"><Panel title="Access unavailable">{error}</Panel></AppShell>;

  const plans = query.data?.plans ?? [];
  const compMap = query.data?.compMap ?? new Map<string, CompRow>();

  return (
    <AppShell title="Daily Activities" subtitle="Classroom activity schedule & completion">
      <div className="space-y-6">
        {classes.length > 0 && (
          <div className="flex flex-wrap gap-2">
            {classes.map((c) => (
              <Button key={c.id} size="sm" variant={activeClassId === c.id ? "default" : "outline"} onClick={() => setSelectedClassId(c.id)}>
                {classLabel(c)}
              </Button>
            ))}
          </div>
        )}

        <Panel title="Assigned activity plans">
          {query.isPending ? <p className="text-sm text-muted-foreground">Loading…</p> : plans.length === 0 ? (
            <div className="py-10 text-center text-sm text-muted-foreground">
              <Palette className="mx-auto mb-2 h-7 w-7 opacity-50" />
              No activity plans published for this classroom yet.
            </div>
          ) : (
            <div className="divide-y divide-border">
              {plans.map((p) => {
                const done = compMap.get(p.id);
                return (
                  <div key={p.id} className="space-y-3 py-4 text-sm">
                    <div className="flex flex-wrap items-start justify-between gap-2">
                      <div>
                        <p className="font-medium">{p.title}</p>
                        <p className="text-xs text-muted-foreground capitalize">{p.domain.replace(/_/g, " ")} · {p.plan_date}{p.scheduled_time ? ` at ${p.scheduled_time}` : ""}</p>
                      </div>
                      <Pill tone={done ? "navy" : "muted"}>{done ? "Completed" : "Pending"}</Pill>
                    </div>
                    {p.description && <p className="text-xs text-muted-foreground">{p.description}</p>}
                    <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
                      <Input
                        placeholder="Observation notes (optional)"
                        value={notes[p.id] ?? done?.observation_notes ?? ""}
                        onChange={(e) => setNotes({ ...notes, [p.id]: e.target.value })}
                        className="flex-1"
                      />
                      <label className="flex items-center gap-1.5 text-xs">
                        <input type="checkbox" checked={followup[p.id] ?? done?.needs_followup ?? false} onChange={(e) => setFollowup({ ...followup, [p.id]: e.target.checked })} />
                        Follow-up
                      </label>
                      <Button size="sm" disabled={completeMut.isPending} onClick={() => completeMut.mutate(p.id)}>
                        <CheckCircle2 className="mr-1 h-4 w-4" />{done ? "Update" : "Mark completed"}
                      </Button>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </Panel>
      </div>
    </AppShell>
  );
}
