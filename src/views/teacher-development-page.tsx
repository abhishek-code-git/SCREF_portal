"use client";

import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Plus, Sparkles } from "lucide-react";
import { toast } from "sonner";
import { AppShell } from "@/components/app-shell";
import { Panel, Pill } from "@/components/kit";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { useSchoolContext } from "@/hooks/use-school";
import { useTeacherClasses } from "@/hooks/use-teacher-classes";
import { supabase } from "@/integrations/supabase/client";
import { classLabel } from "@/lib/school-data";

type StudentMin = { id: string; full_name: string };
type ObsRow = { id: string; student_id: string; domain: string; milestone_title: string; observation_date: string; progress_level: string; teacher_notes: string; review_status: string };

const DOMAINS = [
  ["language", "Language & Communication"],
  ["cognitive_numeracy", "Cognitive & Early Numeracy"],
  ["motor", "Fine & Gross Motor"],
  ["social", "Social Interaction"],
  ["emotional", "Emotional Development"],
  ["creativity", "Creativity"],
  ["independence", "Independence & Self-Help"],
] as const;

export function TeacherDevelopmentPage() {
  const { user, activeSchool, ready, error } = useSchoolContext();
  const { classes, loading: classesLoading } = useTeacherClasses();
  const queryClient = useQueryClient();
  const [selectedClassId, setSelectedClassId] = useState("");
  const [form, setForm] = useState({ student_id: "", domain: "language", milestone_title: "", progress_level: "developing", teacher_notes: "" });

  const activeClassId = selectedClassId || classes[0]?.id || "";

  const query = useQuery({
    queryKey: ["teacher-development", activeClassId],
    enabled: !!activeSchool && !!activeClassId,
    queryFn: async () => {
      const [stuRes, obsRes] = await Promise.all([
        supabase.from("students").select("id,full_name").eq("class_id", activeClassId).eq("status", "active").order("full_name"),
        supabase.from("child_observations").select("id,student_id,domain,milestone_title,observation_date,progress_level,teacher_notes,review_status").eq("class_id", activeClassId).order("observation_date", { ascending: false }).limit(50),
      ]);
      const err = stuRes.error ?? obsRes.error;
      if (err) throw err;
      return {
        students: (stuRes.data ?? []) as StudentMin[],
        observations: (obsRes.data ?? []) as ObsRow[],
      };
    },
  });

  const addMut = useMutation({
    mutationFn: async () => {
      const { error: e } = await supabase.from("child_observations").insert({
        school_id: activeSchool!.id,
        student_id: form.student_id,
        class_id: activeClassId,
        domain: form.domain,
        milestone_title: form.milestone_title.trim(),
        progress_level: form.progress_level,
        teacher_notes: form.teacher_notes.trim(),
        observed_by: user?.id ?? null,
      });
      if (e) throw e;
    },
    onSuccess: async () => {
      toast.success("Developmental observation saved.");
      setForm({ student_id: "", domain: "language", milestone_title: "", progress_level: "developing", teacher_notes: "" });
      await queryClient.invalidateQueries({ queryKey: ["teacher-development", activeClassId] });
    },
    onError: (e: Error) => toast.error(e.message),
  });

  if (!ready || classesLoading) return <AppShell title="Child Development"><div className="surface-panel h-40 animate-pulse" /></AppShell>;
  if (error) return <AppShell title="Child Development"><Panel title="Access unavailable">{error}</Panel></AppShell>;

  const students = query.data?.students ?? [];
  const observations = query.data?.observations ?? [];
  const stuMap = new Map(students.map((s) => [s.id, s.full_name]));

  return (
    <AppShell title="Child Development" subtitle="Quick milestone & observation entry">
      <div className="space-y-6">
        <div className="flex flex-wrap gap-2">
          {classes.map((c) => (
            <Button key={c.id} size="sm" variant={activeClassId === c.id ? "default" : "outline"} onClick={() => setSelectedClassId(c.id)}>
              {classLabel(c)}
            </Button>
          ))}
        </div>

        <Panel title="Record observation">
          <div className="grid gap-3 sm:grid-cols-2">
            <div className="space-y-1"><Label>Child</Label>
              <select value={form.student_id} onChange={(e) => setForm({ ...form, student_id: e.target.value })} className="h-10 w-full rounded-md border border-input bg-background px-3 text-sm">
                <option value="">Select child</option>
                {students.map((s) => <option key={s.id} value={s.id}>{s.full_name}</option>)}
              </select>
            </div>
            <div className="space-y-1"><Label>Domain</Label>
              <select value={form.domain} onChange={(e) => setForm({ ...form, domain: e.target.value })} className="h-10 w-full rounded-md border border-input bg-background px-3 text-sm">
                {DOMAINS.map(([k, l]) => <option key={k} value={k}>{l}</option>)}
              </select>
            </div>
            <div className="space-y-1"><Label>Milestone</Label><Input value={form.milestone_title} onChange={(e) => setForm({ ...form, milestone_title: e.target.value })} placeholder="e.g. Counts objects 1–10" /></div>
            <div className="space-y-1"><Label>Progress level</Label>
              <select value={form.progress_level} onChange={(e) => setForm({ ...form, progress_level: e.target.value })} className="h-10 w-full rounded-md border border-input bg-background px-3 text-sm">
                <option value="emerging">Emerging</option>
                <option value="developing">Developing</option>
                <option value="proficient">Proficient</option>
              </select>
            </div>
          </div>
          <div className="mt-3 space-y-1"><Label>Teacher notes</Label><Textarea rows={2} value={form.teacher_notes} onChange={(e) => setForm({ ...form, teacher_notes: e.target.value })} /></div>
          <Button className="mt-3" size="sm" disabled={addMut.isPending || !form.student_id || !form.milestone_title.trim()} onClick={() => addMut.mutate()}>
            <Plus className="mr-1 h-4 w-4" />Save observation
          </Button>
        </Panel>

        <Panel title="Recent classroom observations">
          {query.isPending ? <p className="text-sm text-muted-foreground">Loading…</p> : observations.length === 0 ? (
            <div className="py-8 text-center text-sm text-muted-foreground"><Sparkles className="mx-auto mb-2 h-6 w-6 opacity-50" />No observations recorded yet.</div>
          ) : (
            <div className="divide-y divide-border">
              {observations.map((o) => (
                <div key={o.id} className="flex flex-wrap items-start justify-between gap-2 py-3 text-sm">
                  <div>
                    <p className="font-medium">{stuMap.get(o.student_id) ?? "Child"} · {o.milestone_title}</p>
                    <p className="text-xs text-muted-foreground capitalize">{o.domain.replace(/_/g, " ")} · {o.observation_date} · {o.progress_level}</p>
                    {o.teacher_notes && <p className="mt-1 text-xs text-muted-foreground">{o.teacher_notes}</p>}
                  </div>
                  <Pill tone={o.review_status === "published" ? "navy" : "muted"}>{o.review_status}</Pill>
                </div>
              ))}
            </div>
          )}
        </Panel>
      </div>
    </AppShell>
  );
}
