"use client";

import { CheckCheck, Save, ChevronDown } from "lucide-react";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { toast } from "sonner";
import { AppShell } from "@/components/app-shell";
import { Panel, StatGrid } from "@/components/kit";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { useSchoolContext } from "@/hooks/use-school";
import { useTeacherClasses } from "@/hooks/use-teacher-classes";
import { supabase } from "@/integrations/supabase/client";
import { classLabel, todayISO, type AttStatus, type StudentRow } from "@/lib/school-data";
import { cn } from "@/lib/utils";

const STATUSES: { key: AttStatus; label: string }[] = [
  { key: "present", label: "P" }, { key: "absent", label: "A" }, { key: "late", label: "L" }, { key: "leave", label: "Lv" },
];

type HistoryRow = { att_date: string; present: number; absent: number; late: number; leave: number; total: number };

export function TeacherAttendancePage() {
  const { user, activeSchool, activeRole, ready, error } = useSchoolContext();
  const { classes, loading: classesLoading } = useTeacherClasses();
  const [classId, setClassId] = useState("");
  const [date, setDate] = useState(todayISO());
  const [students, setStudents] = useState<StudentRow[]>([]);
  const [marks, setMarks] = useState<Record<string, AttStatus>>({});
  const [savedMarks, setSavedMarks] = useState<Record<string, AttStatus>>({});
  const [loading, setLoading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [history, setHistory] = useState<HistoryRow[]>([]);

  const selectedClass = classes.find((c) => c.id === classId);
  const dirty = useMemo(() => JSON.stringify(marks) !== JSON.stringify(savedMarks), [marks, savedMarks]);

  // Warn before leaving with unsaved changes
  useEffect(() => {
    const handler = (e: BeforeUnloadEvent) => {
      if (dirty) { e.preventDefault(); }
    };
    window.addEventListener("beforeunload", handler);
    return () => window.removeEventListener("beforeunload", handler);
  }, [dirty]);

  const loadClassRecords = useCallback(async () => {
    if (!selectedClass || !activeSchool) { setStudents([]); setMarks({}); setSavedMarks({}); return; }
    setLoading(true);
    const [studentResult, attendanceResult] = await Promise.all([
      supabase.from("students").select("id,full_name,roll_no,class_id").eq("class_id", selectedClass.id).order("roll_no"),
      supabase.from("attendance_records").select("student_id,status").eq("class_id", selectedClass.id).eq("att_date", date),
    ]);
    if (studentResult.error || attendanceResult.error) toast.error(`Unable to load: ${(studentResult.error ?? attendanceResult.error)?.message}`);
    setStudents((studentResult.data ?? []) as StudentRow[]);
    const m = Object.fromEntries((attendanceResult.data ?? []).map((r) => [r.student_id, r.status as AttStatus]));
    setMarks(m);
    setSavedMarks(m);

    // Load 7-day history
    const sevenDaysAgo = new Date(Date.now() - 7 * 86400000).toISOString().slice(0, 10);
    const histRes = await supabase.from("attendance_records").select("att_date,status").eq("class_id", selectedClass.id).gte("att_date", sevenDaysAgo).lte("att_date", todayISO());
    const byDate: Record<string, { present: number; absent: number; late: number; leave: number; total: number }> = {};
    for (const rec of (histRes.data ?? [])) {
      const d = rec.att_date as string;
      if (!byDate[d]) byDate[d] = { present: 0, absent: 0, late: 0, leave: 0, total: 0 };
      byDate[d].total += 1;
      const s = rec.status as AttStatus;
      if (s in byDate[d]) byDate[d][s] += 1;
    }
    setHistory(Object.entries(byDate).sort(([a], [b]) => b.localeCompare(a)).map(([d, v]) => ({ att_date: d, ...v })));
    setLoading(false);
  }, [date, selectedClass, activeSchool]);

  useEffect(() => { void loadClassRecords(); }, [loadClassRecords]);

  const counts = useMemo(() => {
    const tally = { present: 0, absent: 0, late: 0, leave: 0 };
    Object.values(marks).forEach((s) => { tally[s] += 1; });
    return tally;
  }, [marks]);

  const isPastDate = date < todayISO();
  const [pickups, setPickups] = useState<{ id: string; student_id: string; full_name: string; relationship: string; phone: string }[]>([]);
  const [handover, setHandover] = useState<Record<string, { check_in_at: string | null; check_out_at: string | null; pickup_person_id: string; pickup_person_name: string; pickup_verified: boolean; pickup_notes: string }>>({});
  const [expandedStudent, setExpandedStudent] = useState<string | null>(null);

  useEffect(() => {
    if (!activeSchool || !selectedClass) return;
    let cancelled = false;
    (async () => {
      const [{ data: pickupRows }, { data: recRows }] = await Promise.all([
        supabase
          .from("authorized_pickups")
          .select("id,student_id,full_name,relationship,phone")
          .eq("school_id", activeSchool.id)
          .eq("is_active", true),
        supabase
          .from("attendance_records")
          .select("student_id,check_in_at,check_out_at,pickup_person_id,pickup_person_name,pickup_verified,pickup_notes")
          .eq("school_id", activeSchool.id)
          .eq("class_id", selectedClass.id)
          .eq("att_date", date),
      ]);
      if (cancelled) return;
      setPickups((pickupRows ?? []) as { id: string; student_id: string; full_name: string; relationship: string; phone: string }[]);
      const map: Record<string, { check_in_at: string | null; check_out_at: string | null; pickup_person_id: string; pickup_person_name: string; pickup_verified: boolean; pickup_notes: string }> = {};
      for (const r of recRows ?? []) {
        map[r.student_id] = {
          check_in_at: r.check_in_at,
          check_out_at: r.check_out_at,
          pickup_person_id: r.pickup_person_id ?? "",
          pickup_person_name: r.pickup_person_name ?? "",
          pickup_verified: !!r.pickup_verified,
          pickup_notes: r.pickup_notes ?? "",
        };
      }
      setHandover(map);
    })();
    return () => { cancelled = true; };
  }, [activeSchool, selectedClass, date]);

  const save = async () => {
    if (!selectedClass || !user || !activeSchool || !students.length || isPastDate) return;
    const rows = students.filter((s) => marks[s.id]).map((s) => ({
      school_id: activeSchool.id, class_id: selectedClass.id, student_id: s.id, att_date: date, status: marks[s.id]!, marked_by: user.id,
    }));
    if (!rows.length) { toast.error("Mark at least one student first"); return; }
    setSaving(true);
    const { error: saveError } = await supabase.from("attendance_records").upsert(rows, { onConflict: "student_id,att_date" });
    setSaving(false);
    if (saveError) { toast.error(`Save failed: ${saveError.message}`); return; }
    toast.success(`Attendance saved for ${rows.length} students`);
    setSavedMarks({ ...marks });
  };

  const saveCheckInOut = async (studentId: string, mode: "in" | "out") => {
    if (!selectedClass || !user || !activeSchool || isPastDate) return;
    const cur = handover[studentId] ?? { check_in_at: null, check_out_at: null, pickup_person_id: "", pickup_person_name: "", pickup_verified: false, pickup_notes: "" };
    const nowIso = new Date().toISOString();
    const status = marks[studentId] ?? "present";
    const payload = {
      school_id: activeSchool.id,
      class_id: selectedClass.id,
      student_id: studentId,
      att_date: date,
      status,
      marked_by: user.id,
      check_in_at: mode === "in" ? nowIso : (cur.check_in_at ?? nowIso),
      check_out_at: mode === "out" ? nowIso : cur.check_out_at,
      pickup_person_id: cur.pickup_person_id || null,
      pickup_person_name: cur.pickup_person_name.trim(),
      pickup_verified: cur.pickup_verified,
      pickup_notes: cur.pickup_notes.trim(),
    };
    const { error: e } = await supabase.from("attendance_records").upsert([payload], { onConflict: "student_id,att_date" });
    if (e) { toast.error(`Handover update failed: ${e.message}`); return; }
    setMarks((m) => ({ ...m, [studentId]: status }));
    setSavedMarks((m) => ({ ...m, [studentId]: status }));
    setHandover((prev) => ({
      ...prev,
      [studentId]: { ...cur, check_in_at: payload.check_in_at, check_out_at: payload.check_out_at },
    }));
    toast.success(mode === "in" ? "Check-in recorded" : "Check-out & pickup handover recorded");
  };

  if (!ready) return <AppShell title="Attendance"><div className="surface-panel h-40 animate-pulse" /></AppShell>;
  if (error) return <AppShell title="Attendance"><Panel title="Error">{error}</Panel></AppShell>;
  if (!activeSchool || !user) return <AppShell title="Attendance"><Panel title="No school">Ask your principal to assign your account.</Panel></AppShell>;
  if (activeRole !== "teacher") return <AppShell title="Attendance"><Panel title="Not a teacher">Select your teacher membership.</Panel></AppShell>;

  return (
    <AppShell title="Attendance" subtitle={`${activeSchool.name} · Mark class attendance`}>
      <div className="space-y-6">
        {/* Class selector */}
        <Panel title="Select class">
          {classesLoading ? <p className="py-4 text-sm text-muted-foreground">Loading…</p> : classes.length === 0 ? (
            <p className="py-4 text-sm text-muted-foreground">No classes assigned. Ask your principal to assign a class.</p>
          ) : (
            <div className="flex flex-wrap gap-2">
              {classes.map((cls) => (
                <Button key={cls.id} variant={classId === cls.id ? "default" : "outline"} size="sm" onClick={() => { if (dirty && !window.confirm("You have unsaved changes. Continue?")) return; setClassId(cls.id); }}>
                  {classLabel(cls)}
                </Button>
              ))}
            </div>
          )}
        </Panel>

        {selectedClass && <>
          <StatGrid items={[
            ["Students", String(students.length), classLabel(selectedClass)],
            ["Present", String(counts.present + counts.late), `${counts.late} late`],
            ["Absent", String(counts.absent), date],
            ["Unmarked", String(Math.max(0, students.length - Object.keys(marks).length)), "Remaining"],
          ]} />

          <Panel
            title={`Attendance & Pickup · ${classLabel(selectedClass)}`}
            subtitle={isPastDate ? "Historical attendance is read-only for teachers." : "Mark each child's attendance, check-in/out time, and authorized pickup handover."}
            action={
              <div className="flex flex-wrap gap-2">
                <Input type="date" max={todayISO()} value={date} onChange={(e) => { if (dirty && !window.confirm("Unsaved changes. Continue?")) return; setDate(e.target.value); }} className="h-9 w-40" />
                <Button variant="outline" size="sm" disabled={!students.length || isPastDate} onClick={() => setMarks(Object.fromEntries(students.map((s) => [s.id, "present" as AttStatus])))}>
                  <CheckCheck className="mr-2 h-4 w-4" />All present
                </Button>
                <Button size="sm" disabled={saving || loading || !students.length || !dirty || isPastDate} onClick={save}>
                  <Save className="mr-2 h-4 w-4" />{saving ? "Saving…" : "Save"}
                </Button>
              </div>
            }
          >
            {loading ? <p className="py-6 text-sm text-muted-foreground">Loading…</p> : students.length === 0 ? (
              <p className="py-6 text-center text-sm text-muted-foreground">No students enrolled in this class.</p>
            ) : (
              <ul className="divide-y divide-border">
                {students.map((s) => {
                  const h = handover[s.id] ?? { check_in_at: null, check_out_at: null, pickup_person_id: "", pickup_person_name: "", pickup_verified: false, pickup_notes: "" };
                  const studentPickups = pickups.filter((p) => p.student_id === s.id);
                  const isExpanded = expandedStudent === s.id;
                  return (
                    <li key={s.id} className="py-3">
                      <div className="flex flex-wrap items-center justify-between gap-3">
                        <div className="text-sm">
                          <span className="mr-3 inline-block w-8 text-muted-foreground tabular-nums">{s.roll_no}</span>
                          <span className="font-medium">{s.full_name}</span>
                          {(h.check_in_at || h.check_out_at) && (
                            <span className="ml-2 text-xs text-muted-foreground">
                              {h.check_in_at ? `In ${new Date(h.check_in_at).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })}` : ""}
                              {h.check_out_at ? ` · Out ${new Date(h.check_out_at).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })}` : ""}
                            </span>
                          )}
                        </div>
                        <div className="flex flex-wrap items-center gap-1.5">
                          {STATUSES.map((st) => (
                            <button key={st.key} disabled={isPastDate} onClick={() => setMarks((cur) => ({ ...cur, [s.id]: st.key }))} aria-label={`${s.full_name}: ${st.key}`}
                              className={cn("h-8 min-w-9 rounded-md border px-2 text-xs font-semibold disabled:opacity-50", marks[s.id] === st.key ? "border-primary bg-primary text-primary-foreground" : "border-border text-muted-foreground hover:bg-secondary")}>
                              {st.label}
                            </button>
                          ))}
                          {!isPastDate && (
                            <Button type="button" size="sm" variant="outline" className="h-8 text-xs" onClick={() => setExpandedStudent(isExpanded ? null : s.id)}>
                              {isExpanded ? "Hide Pickup" : "Check-in / Pickup"}
                            </Button>
                          )}
                        </div>
                      </div>
                      {isExpanded && !isPastDate && (
                        <div className="mt-2.5 grid gap-2 rounded-lg border border-border bg-surface p-3 text-xs sm:grid-cols-2 lg:grid-cols-4">
                          <div className="space-y-1">
                            <span className="font-medium text-muted-foreground">Authorized pickup</span>
                            <select
                              value={h.pickup_person_id}
                              onChange={(e) => {
                                const found = studentPickups.find((p) => p.id === e.target.value);
                                setHandover((prev) => ({
                                  ...prev,
                                  [s.id]: { ...h, pickup_person_id: e.target.value, pickup_person_name: found ? `${found.full_name} (${found.relationship})` : h.pickup_person_name },
                                }));
                              }}
                              className="h-8 w-full rounded-md border border-input bg-background px-2 text-xs"
                            >
                              <option value="">Select authorized person…</option>
                              {studentPickups.map((p) => <option key={p.id} value={p.id}>{p.full_name} ({p.relationship})</option>)}
                            </select>
                          </div>
                          <div className="space-y-1">
                            <span className="font-medium text-muted-foreground">Pickup person name</span>
                            <Input
                              value={h.pickup_person_name}
                              onChange={(e) => setHandover((prev) => ({ ...prev, [s.id]: { ...h, pickup_person_name: e.target.value } }))}
                              placeholder="If guardian / other"
                              className="h-8 text-xs"
                            />
                          </div>
                          <div className="space-y-1">
                            <span className="font-medium text-muted-foreground">Handover notes</span>
                            <Input
                              value={h.pickup_notes}
                              onChange={(e) => setHandover((prev) => ({ ...prev, [s.id]: { ...h, pickup_notes: e.target.value } }))}
                              placeholder="ID checked, bag handed over"
                              className="h-8 text-xs"
                            />
                          </div>
                          <div className="flex flex-wrap items-end gap-2">
                            <label className="flex items-center gap-1.5 text-xs">
                              <input
                                type="checkbox"
                                checked={h.pickup_verified}
                                onChange={(e) => setHandover((prev) => ({ ...prev, [s.id]: { ...h, pickup_verified: e.target.checked } }))}
                              />
                              Verified
                            </label>
                            <Button type="button" size="sm" variant="outline" className="h-8 text-xs" onClick={() => saveCheckInOut(s.id, "in")}>
                              Check In
                            </Button>
                            <Button type="button" size="sm" className="h-8 text-xs" onClick={() => saveCheckInOut(s.id, "out")}>
                              Check Out
                            </Button>
                          </div>
                        </div>
                      )}
                    </li>
                  );
                })}
              </ul>
            )}
            {dirty && <p className="mt-3 text-xs font-medium text-amber-600">⚠ You have unsaved changes</p>}
          </Panel>

          {/* 7-day history */}
          {history.length > 0 && (
            <Panel title="Past 7 Days" subtitle={`${classLabel(selectedClass)} · Read-only summary`}>
              <div className="overflow-x-auto">
                <table className="w-full min-w-[500px] text-sm">
                  <thead className="border-b border-border text-left text-xs uppercase tracking-wider text-muted-foreground">
                    <tr>
                      <th className="px-3 py-2 font-medium">Date</th>
                      <th className="px-3 py-2 font-medium text-center">Present</th>
                      <th className="px-3 py-2 font-medium text-center">Absent</th>
                      <th className="px-3 py-2 font-medium text-center">Late</th>
                      <th className="px-3 py-2 font-medium text-center">Leave</th>
                      <th className="px-3 py-2 font-medium text-center">Total</th>
                    </tr>
                  </thead>
                  <tbody>
                    {history.map((h) => (
                      <tr key={h.att_date} className="border-b border-border last:border-0">
                        <td className="px-3 py-2 text-muted-foreground">{h.att_date}</td>
                        <td className="px-3 py-2 text-center font-medium text-green-600">{h.present}</td>
                        <td className="px-3 py-2 text-center font-medium text-red-600">{h.absent}</td>
                        <td className="px-3 py-2 text-center text-muted-foreground">{h.late}</td>
                        <td className="px-3 py-2 text-center text-muted-foreground">{h.leave}</td>
                        <td className="px-3 py-2 text-center">{h.total}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </Panel>
          )}
        </>}
      </div>
    </AppShell>
  );
}
