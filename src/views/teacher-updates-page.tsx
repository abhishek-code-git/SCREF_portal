"use client";

import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { MessageSquare, Send } from "lucide-react";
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
import { classLabel, todayISO } from "@/lib/school-data";

type StudentMin = { id: string; full_name: string };
type UpdateRow = { id: string; student_id: string; update_date: string; summary_text: string; highlights: string; status: string };

export function TeacherUpdatesPage() {
  const { user, activeSchool, ready, error } = useSchoolContext();
  const { classes, loading: classesLoading } = useTeacherClasses();
  const queryClient = useQueryClient();
  const [selectedClassId, setSelectedClassId] = useState("");
  const [date] = useState(todayISO());
  const [form, setForm] = useState({ student_id: "", summary_text: "", highlights: "" });

  const activeClassId = selectedClassId || classes[0]?.id || "";

  const query = useQuery({
    queryKey: ["teacher-parent-updates", activeClassId, date],
    enabled: !!activeSchool && !!activeClassId,
    queryFn: async () => {
      const [stuRes, updRes] = await Promise.all([
        supabase.from("students").select("id,full_name").eq("class_id", activeClassId).eq("status", "active").order("full_name"),
        supabase.from("parent_daily_updates").select("id,student_id,update_date,summary_text,highlights,status").eq("class_id", activeClassId).eq("update_date", date),
      ]);
      const err = stuRes.error ?? updRes.error;
      if (err) throw err;
      return {
        students: (stuRes.data ?? []) as StudentMin[],
        updates: (updRes.data ?? []) as UpdateRow[],
      };
    },
  });

  const submitMut = useMutation({
    mutationFn: async (status: "draft" | "pending_approval") => {
      const { error: e } = await supabase.from("parent_daily_updates").upsert({
        school_id: activeSchool!.id,
        student_id: form.student_id,
        class_id: activeClassId,
        update_date: date,
        summary_text: form.summary_text.trim(),
        highlights: form.highlights.trim(),
        status,
        drafted_by: user?.id ?? null,
      }, { onConflict: "student_id,update_date" });
      if (e) throw e;
    },
    onSuccess: async (_d, status) => {
      toast.success(status === "pending_approval" ? "Submitted for Centre Director approval." : "Draft saved.");
      setForm({ student_id: "", summary_text: "", highlights: "" });
      await queryClient.invalidateQueries({ queryKey: ["teacher-parent-updates", activeClassId, date] });
    },
    onError: (e: Error) => toast.error(e.message),
  });

  if (!ready || classesLoading) return <AppShell title="Parent Updates"><div className="surface-panel h-40 animate-pulse" /></AppShell>;
  if (error) return <AppShell title="Parent Updates"><Panel title="Access unavailable">{error}</Panel></AppShell>;

  const students = query.data?.students ?? [];
  const updates = query.data?.updates ?? [];
  const stuMap = new Map(students.map((s) => [s.id, s.full_name]));

  return (
    <AppShell title="Parent Updates" subtitle="Draft & submit daily child updates for guardian delivery">
      <div className="space-y-6">
        <div className="flex flex-wrap gap-2">
          {classes.map((c) => (
            <Button key={c.id} size="sm" variant={activeClassId === c.id ? "default" : "outline"} onClick={() => setSelectedClassId(c.id)}>
              {classLabel(c)}
            </Button>
          ))}
        </div>

        <Panel title="Write daily child update">
          <div className="grid gap-3">
            <div className="space-y-1"><Label>Child</Label>
              <select value={form.student_id} onChange={(e) => setForm({ ...form, student_id: e.target.value })} className="h-10 w-full rounded-md border border-input bg-background px-3 text-sm">
                <option value="">Select child</option>
                {students.map((s) => <option key={s.id} value={s.id}>{s.full_name}</option>)}
              </select>
            </div>
            <div className="space-y-1"><Label>Daily summary</Label><Textarea rows={3} value={form.summary_text} onChange={(e) => setForm({ ...form, summary_text: e.target.value })} placeholder="Enjoyed circle time, finger painting, and story hour…" /></div>
            <div className="space-y-1"><Label>Highlights (optional)</Label><Input value={form.highlights} onChange={(e) => setForm({ ...form, highlights: e.target.value })} placeholder="Shared toys with friends" /></div>
            <div className="flex flex-wrap gap-2">
              <Button size="sm" variant="outline" disabled={submitMut.isPending || !form.student_id || !form.summary_text.trim()} onClick={() => submitMut.mutate("draft")}>Save draft</Button>
              <Button size="sm" disabled={submitMut.isPending || !form.student_id || !form.summary_text.trim()} onClick={() => submitMut.mutate("pending_approval")}><Send className="mr-1 h-4 w-4" />Submit for approval</Button>
            </div>
          </div>
        </Panel>

        <Panel title={`Today's updates (${date})`}>
          {query.isPending ? <p className="text-sm text-muted-foreground">Loading…</p> : updates.length === 0 ? (
            <div className="py-8 text-center text-sm text-muted-foreground"><MessageSquare className="mx-auto mb-2 h-6 w-6 opacity-50" />No updates drafted today.</div>
          ) : (
            <div className="divide-y divide-border">
              {updates.map((u) => (
                <div key={u.id} className="flex flex-wrap items-start justify-between gap-2 py-3 text-sm">
                  <div>
                    <p className="font-medium">{stuMap.get(u.student_id) ?? "Child"}</p>
                    <p className="text-xs text-muted-foreground">{u.summary_text}</p>
                  </div>
                  <Pill tone={u.status === "published" ? "navy" : "muted"}>{u.status.replace(/_/g, " ")}</Pill>
                </div>
              ))}
            </div>
          )}
        </Panel>
      </div>
    </AppShell>
  );
}
