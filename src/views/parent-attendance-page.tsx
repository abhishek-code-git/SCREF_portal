"use client";

import { useMemo, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { AppShell } from "@/components/app-shell";
import { Panel, Pill, StatGrid } from "@/components/kit";
import { ParentChildBar } from "@/components/parent-child-bar";
import { Input } from "@/components/ui/input";
import { useParentChildren } from "@/hooks/use-parent-children";
import { useSchoolContext } from "@/hooks/use-school";
import { supabase } from "@/integrations/supabase/client";
import { cn } from "@/lib/utils";

type AttRecord = {
  att_date: string;
  status: string;
  check_in_at: string | null;
  check_out_at: string | null;
  pickup_person_name: string;
  pickup_verified: boolean;
  pickup_notes: string;
};

export function ParentAttendancePage() {
  const { activeRole, ready, error } = useSchoolContext();
  const { children, activeChild, setActiveChildId, isLoading, error: childErr } = useParentChildren();
  const [month, setMonth] = useState(() => new Date().toISOString().slice(0, 7));

  const query = useQuery<AttRecord[], Error>({
    queryKey: ["parent-attendance-month", activeChild?.id, month],
    enabled: !!activeChild && !!month,
    queryFn: async () => {
      const start = `${month}-01`;
      const [y = 2026, m = 1] = month.split("-").map(Number);
      const endDate = new Date(y, m, 0).toISOString().slice(0, 10);
      const { data, error: e } = await supabase
        .from("attendance_records")
        .select("att_date,status,check_in_at,check_out_at,pickup_person_name,pickup_verified,pickup_notes")
        .eq("student_id", activeChild!.id)
        .gte("att_date", start)
        .lte("att_date", endDate)
        .order("att_date", { ascending: false });
      if (e) throw e;
      return (data ?? []) as AttRecord[];
    },
  });

  const records = useMemo(() => query.data ?? [], [query.data]);
  const byDate = useMemo(() => new Map(records.map((r) => [r.att_date, r])), [records]);

  const calendarDays = useMemo(() => {
    const [y, m] = month.split("-").map(Number);
    if (!y || !m) return [];
    const total = new Date(y, m, 0).getDate();
    const firstWeekday = new Date(y, m - 1, 1).getDay();
    const cells: { day: number | null; iso?: string }[] = Array.from({ length: firstWeekday }, () => ({ day: null }));
    for (let d = 1; d <= total; d++) {
      const iso = `${month}-${String(d).padStart(2, "0")}`;
      cells.push({ day: d, iso });
    }
    return cells;
  }, [month]);

  if (!ready || isLoading) return <AppShell title="Attendance & Pickup"><div className="surface-panel h-40 animate-pulse" /></AppShell>;
  if (error || childErr) return <AppShell title="Attendance & Pickup"><Panel title="Access unavailable">{error ?? childErr}</Panel></AppShell>;
  if (activeRole !== "parent") return <AppShell title="Attendance & Pickup"><Panel title="Parent account required">Select your parent membership.</Panel></AppShell>;
  if (!activeChild) return <AppShell title="Attendance & Pickup"><Panel title="No linked children">Ask your school administrator to link your child.</Panel></AppShell>;

  const present = records.filter((r) => r.status === "present").length;
  const late = records.filter((r) => r.status === "late").length;
  const absent = records.filter((r) => r.status === "absent").length;
  const leave = records.filter((r) => r.status === "leave").length;

  return (
    <AppShell title="Attendance & Pickup" subtitle="Official school arrival, departure & pickup history (read-only)">
      <div className="space-y-6">
        <ParentChildBar childrenList={children} activeChild={activeChild} onSelect={setActiveChildId} />

        <StatGrid items={[
          ["Present", String(present), month],
          ["Late", String(late), month],
          ["Absent", String(absent), month],
          ["Approved Leave", String(leave), month],
        ]} />

        <div className="grid gap-4 lg:grid-cols-[1.1fr_1.3fr]">
          <Panel
            title="Monthly Calendar"
            action={<Input type="month" value={month} onChange={(e) => setMonth(e.target.value)} className="h-9 w-40" />}
          >
            <div className="grid grid-cols-7 gap-1 text-center text-[11px] font-medium text-muted-foreground">
              {["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"].map((w) => <div key={w} className="py-1">{w}</div>)}
            </div>
            <div className="mt-1 grid grid-cols-7 gap-1.5">
              {calendarDays.map((cell, idx) => {
                if (!cell.day || !cell.iso) return <div key={`e-${idx}`} className="h-11 rounded-md bg-transparent" />;
                const rec = byDate.get(cell.iso);
                const tone = rec?.status === "present"
                  ? "bg-emerald-500/15 text-emerald-700 border-emerald-500/30"
                  : rec?.status === "late"
                    ? "bg-amber-500/15 text-amber-700 border-amber-500/30"
                    : rec?.status === "absent"
                      ? "bg-destructive/15 text-destructive border-destructive/30"
                      : rec?.status === "leave"
                        ? "bg-secondary text-foreground border-border"
                        : "bg-surface text-muted-foreground border-border/60";
                return (
                  <div key={cell.iso} className={cn("flex h-11 flex-col items-center justify-center rounded-md border text-xs", tone)}>
                    <span className="font-semibold tabular-nums">{cell.day}</span>
                    {rec && <span className="text-[9px] uppercase">{rec.status.slice(0, 3)}</span>}
                  </div>
                );
              })}
            </div>
          </Panel>

          <Panel title="Check-in, Check-out & Pickup Log" subtitle={`${records.length} recorded day(s) in ${month}`}>
            {query.isPending ? (
              <p className="text-sm text-muted-foreground">Loading attendance…</p>
            ) : records.length === 0 ? (
              <p className="py-8 text-center text-sm text-muted-foreground">No attendance records recorded for {month}.</p>
            ) : (
              <ul className="divide-y divide-border">
                {records.map((r) => (
                  <li key={r.att_date} className="py-3 text-sm">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="font-medium">{new Date(`${r.att_date}T00:00:00`).toLocaleDateString("en-IN", { weekday: "short", day: "numeric", month: "short" })}</span>
                      <Pill tone={r.status === "present" ? "navy" : r.status === "absent" ? "red" : "muted"}>{r.status}</Pill>
                    </div>
                    <p className="mt-1 text-xs text-muted-foreground">
                      {r.check_in_at ? `In: ${new Date(r.check_in_at).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })}` : "In: —"}
                      {" · "}
                      {r.check_out_at ? `Out: ${new Date(r.check_out_at).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })}` : "Out: —"}
                    </p>
                    {r.pickup_person_name && (
                      <p className="mt-0.5 text-xs text-muted-foreground">
                        Picked up by: <span className="font-medium text-foreground">{r.pickup_person_name}</span>
                        {r.pickup_verified ? " (ID verified)" : ""}
                        {r.pickup_notes ? ` · ${r.pickup_notes}` : ""}
                      </p>
                    )}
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
