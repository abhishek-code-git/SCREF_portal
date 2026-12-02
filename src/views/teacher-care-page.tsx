"use client";

import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { HeartHandshake, Save } from "lucide-react";
import { toast } from "sonner";
import { AppShell } from "@/components/app-shell";
import { Panel, Pill } from "@/components/kit";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { useSchoolContext } from "@/hooks/use-school";
import { useTeacherClasses } from "@/hooks/use-teacher-classes";
import { supabase } from "@/integrations/supabase/client";
import { classLabel, todayISO } from "@/lib/school-data";

type StudentMin = { id: string; full_name: string; roll_no: number };
type CareRow = { id: string; student_id: string; meals_notes: string; nap_notes: string; toileting_notes: string; mood: string; care_summary: string };

export function TeacherCarePage() {
  const { user, activeSchool, ready, error } = useSchoolContext();
  const { classes, loading: classesLoading } = useTeacherClasses();
  const queryClient = useQueryClient();
  const [selectedClassId, setSelectedClassId] = useState("");
  const [date, setDate] = useState(todayISO());
  const [drafts, setDrafts] = useState<Record<string, { meals_notes: string; nap_notes: string; toileting_notes: string; mood: string }>>({});

  const activeClassId = selectedClassId || classes[0]?.id || "";

  const query = useQuery({
    queryKey: ["teacher-care-logs", activeClassId, date],
    enabled: !!activeSchool && !!activeClassId,
    queryFn: async () => {
      const [stuRes, careRes] = await Promise.all([
        supabase.from("students").select("id,full_name,roll_no").eq("class_id", activeClassId).eq("status", "active").order("roll_no"),
        supabase.from("daily_care_logs").select("id,student_id,meals_notes,nap_notes,toileting_notes,mood,care_summary").eq("class_id", activeClassId).eq("log_date", date),
      ]);
      const err = stuRes.error ?? careRes.error;
      if (err) throw err;
      return {
        students: (stuRes.data ?? []) as StudentMin[],
        careMap: new Map(((careRes.data ?? []) as CareRow[]).map((c) => [c.student_id, c])),
      };
    },
  });

  const saveMut = useMutation({
    mutationFn: async (studentId: string) => {
      const existing = query.data?.careMap.get(studentId);
      const d = drafts[studentId] ?? {
        meals_notes: existing?.meals_notes ?? "",
        nap_notes: existing?.nap_notes ?? "",
        toileting_notes: existing?.toileting_notes ?? "",
        mood: existing?.mood ?? "",
      };
      const { error: e } = await supabase.from("daily_care_logs").upsert({
        school_id: activeSchool!.id,
        student_id: studentId,
        class_id: activeClassId,
        log_date: date,
        meals_notes: d.meals_notes.trim(),
        nap_notes: d.nap_notes.trim(),
        toileting_notes: d.toileting_notes.trim(),
        mood: d.mood.trim(),
        logged_by: user?.id ?? null,
      }, { onConflict: "student_id,log_date" });
      if (e) throw e;
    },
    onSuccess: async () => {
      toast.success("Daily care log saved.");
      await queryClient.invalidateQueries({ queryKey: ["teacher-care-logs", activeClassId, date] });
    },
    onError: (e: Error) => toast.error(e.message),
  });

  if (!ready || classesLoading) return <AppShell title="Daily Care Log"><div className="surface-panel h-40 animate-pulse" /></AppShell>;
  if (error) return <AppShell title="Daily Care Log"><Panel title="Access unavailable">{error}</Panel></AppShell>;

  const students = query.data?.students ?? [];
  const careMap = query.data?.careMap ?? new Map<string, CareRow>();

  return (
    <AppShell title="Daily Care Log" subtitle="Optional meals, nap, toileting & mood notes per child">
      <div className="space-y-6">
        <div className="flex flex-wrap items-center gap-2">
          {classes.map((c) => (
            <Button key={c.id} size="sm" variant={activeClassId === c.id ? "default" : "outline"} onClick={() => setSelectedClassId(c.id)}>
              {classLabel(c)}
            </Button>
          ))}
          <Input type="date" value={date} onChange={(e) => setDate(e.target.value)} className="w-40" />
        </div>

        <Panel title="Children in classroom">
          {query.isPending ? <p className="text-sm text-muted-foreground">Loading…</p> : students.length === 0 ? (
            <div className="py-10 text-center text-sm text-muted-foreground">
              <HeartHandshake className="mx-auto mb-2 h-7 w-7 opacity-50" />
              No active children in this classroom.
            </div>
          ) : (
            <div className="divide-y divide-border">
              {students.map((s) => {
                const existing = careMap.get(s.id);
                const val = drafts[s.id] ?? {
                  meals_notes: existing?.meals_notes ?? "",
                  nap_notes: existing?.nap_notes ?? "",
                  toileting_notes: existing?.toileting_notes ?? "",
                  mood: existing?.mood ?? "",
                };
                const setVal = (patch: Partial<typeof val>) => setDrafts({ ...drafts, [s.id]: { ...val, ...patch } });
                return (
                  <div key={s.id} className="space-y-2 py-4 text-sm">
                    <div className="flex items-center justify-between">
                      <p className="font-medium">{s.full_name} <span className="text-xs text-muted-foreground">Roll {s.roll_no}</span></p>
                      <Pill tone={existing ? "navy" : "muted"}>{existing ? "Logged" : "Not logged"}</Pill>
                    </div>
                    <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-5">
                      <Input placeholder="Meals / snacks" value={val.meals_notes} onChange={(e) => setVal({ meals_notes: e.target.value })} />
                      <Input placeholder="Nap / rest" value={val.nap_notes} onChange={(e) => setVal({ nap_notes: e.target.value })} />
                      <Input placeholder="Toileting / diaper" value={val.toileting_notes} onChange={(e) => setVal({ toileting_notes: e.target.value })} />
                      <Input placeholder="Mood (e.g. Happy)" value={val.mood} onChange={(e) => setVal({ mood: e.target.value })} />
                      <Button size="sm" disabled={saveMut.isPending} onClick={() => saveMut.mutate(s.id)}>
                        <Save className="mr-1 h-4 w-4" />Save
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
