"use client";

import { CalendarCheck, HeartHandshake, MessageSquare, Palette, Sparkles, Users } from "lucide-react";
import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import { AppShell } from "@/components/app-shell";
import { Panel, Pill, StatGrid } from "@/components/kit";
import { useSchoolContext } from "@/hooks/use-school";
import { useTeacherClasses } from "@/hooks/use-teacher-classes";
import { supabase } from "@/integrations/supabase/client";
import { classLabel, todayISO } from "@/lib/school-data";

type ActivityRow = { id: string; title: string; domain: string; scheduled_time: string; class_id: string | null };
type NoticeRow = { id: string; title: string; created_at: string };

export function TeacherPage() {
  const { user, activeSchool, activeRole, ready, error } = useSchoolContext();
  const { classes, loading: classesLoading } = useTeacherClasses();
  const [enrolledCount, setEnrolledCount] = useState(0);
  const [markedToday, setMarkedToday] = useState(0);
  const [careLoggedToday, setCareLoggedToday] = useState(0);
  const [updatesCount, setUpdatesCount] = useState(0);
  const [activities, setActivities] = useState<ActivityRow[]>([]);
  const [completedIds, setCompletedIds] = useState<Set<string>>(new Set());
  const [notices, setNotices] = useState<NoticeRow[]>([]);
  const [loading, setLoading] = useState(true);

  const loadToday = useCallback(async () => {
    if (!activeSchool || !user || activeRole !== "teacher") { setLoading(false); return; }
    setLoading(true);
    const today = todayISO();
    const classIds = classes.map((c) => c.id);

    const [stuRes, attRes, careRes, updRes, actRes, compRes, noticesRes] = await Promise.all([
      classIds.length ? supabase.from("students").select("id", { count: "exact", head: true }).in("class_id", classIds).eq("status", "active") : Promise.resolve({ count: 0, error: null }),
      classIds.length ? supabase.from("attendance_records").select("id", { count: "exact", head: true }).in("class_id", classIds).eq("att_date", today) : Promise.resolve({ count: 0, error: null }),
      classIds.length ? supabase.from("daily_care_logs").select("id", { count: "exact", head: true }).in("class_id", classIds).eq("log_date", today) : Promise.resolve({ count: 0, error: null }),
      classIds.length ? supabase.from("parent_daily_updates").select("id", { count: "exact", head: true }).in("class_id", classIds).eq("update_date", today) : Promise.resolve({ count: 0, error: null }),
      supabase.from("activity_plans").select("id,title,domain,scheduled_time,class_id").eq("school_id", activeSchool.id).eq("plan_date", today).in("status", ["published", "completed"]).order("scheduled_time"),
      classIds.length ? supabase.from("activity_completions").select("activity_plan_id").in("class_id", classIds) : Promise.resolve({ data: [], error: null }),
      supabase.from("notices").select("id,title,created_at").eq("school_id", activeSchool.id).eq("published", true).order("created_at", { ascending: false }).limit(5),
    ]);

    setEnrolledCount(stuRes.count ?? 0);
    setMarkedToday(attRes.count ?? 0);
    setCareLoggedToday(careRes.count ?? 0);
    setUpdatesCount(updRes.count ?? 0);
    setActivities(((actRes.data ?? []) as ActivityRow[]).filter((a) => !a.class_id || classIds.includes(a.class_id)));
    setCompletedIds(new Set(((compRes.data ?? []) as Array<{ activity_plan_id: string }>).map((c) => c.activity_plan_id)));
    setNotices((noticesRes.data ?? []) as NoticeRow[]);
    setLoading(false);
  }, [activeSchool, activeRole, user, classes]);

  useEffect(() => { if (classes.length > 0 || !classesLoading) void loadToday(); }, [loadToday, classes, classesLoading]);

  if (!ready) return <AppShell title="Classroom Desk"><div className="surface-panel h-40 animate-pulse" /></AppShell>;
  if (error) return <AppShell title="Classroom Desk"><Panel title="Access unavailable">{error}</Panel></AppShell>;
  if (!activeSchool || !user) return <AppShell title="Classroom Desk"><Panel title="No school assigned">Ask your Centre Director to assign your account.</Panel></AppShell>;
  if (activeRole !== "teacher") return <AppShell title="Classroom Desk"><Panel title="Teacher workspace required">Select your teacher membership.</Panel></AppShell>;

  const isLoading = loading || classesLoading;

  return (
    <AppShell title="Classroom Desk" subtitle={`${activeSchool.name} · Today`}>
      <div className="space-y-6">
        <StatGrid items={[
          ["My Classrooms", isLoading ? "…" : String(classes.length), classes.map((c) => classLabel(c)).join(", ") || "None assigned"],
          ["Attendance Today", isLoading ? "…" : `${markedToday} / ${enrolledCount}`, "Children checked in/marked"],
          ["Today's Activities", isLoading ? "…" : `${activities.filter((a) => completedIds.has(a.id)).length} / ${activities.length}`, "Completed today"],
          ["Care & Updates", isLoading ? "…" : `${careLoggedToday} care · ${updatesCount} updates`, "Logged today"],
        ]} />

        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          {[
            { label: "Attendance & Pickup", to: "/teacher/attendance", icon: CalendarCheck },
            { label: "Daily Activities", to: "/teacher/activities", icon: Palette },
            { label: "Daily Care Log", to: "/teacher/care", icon: HeartHandshake },
            { label: "Parent Updates", to: "/teacher/updates", icon: MessageSquare },
            { label: "Child Development", to: "/teacher/development", icon: Sparkles },
            { label: "My Children", to: "/teacher/classes", icon: Users },
          ].map((item) => {
            const Icon = item.icon;
            return (
              <Link key={item.to} href={item.to} className="surface-panel flex items-center gap-3 rounded-lg p-4 text-sm font-medium transition-colors hover:bg-secondary">
                <Icon className="h-4 w-4 text-muted-foreground" />
                {item.label}
              </Link>
            );
          })}
        </div>

        <div className="grid gap-4 lg:grid-cols-2">
          <Panel title="Today's activity schedule" action={<Link href="/teacher/activities" className="text-xs text-primary hover:underline">Open activities →</Link>}>
            {isLoading ? <p className="text-sm text-muted-foreground">Loading…</p> : activities.length === 0 ? (
              <p className="py-6 text-center text-sm text-muted-foreground">No activities scheduled for today.</p>
            ) : (
              <ul className="divide-y divide-border">
                {activities.map((a) => (
                  <li key={a.id} className="flex items-center justify-between gap-3 py-2.5 text-sm">
                    <div>
                      <p className="font-medium">{a.title}</p>
                      <p className="text-xs text-muted-foreground capitalize">{a.domain.replace(/_/g, " ")}{a.scheduled_time ? ` · ${a.scheduled_time}` : ""}</p>
                    </div>
                    <Pill tone={completedIds.has(a.id) ? "navy" : "muted"}>{completedIds.has(a.id) ? "Done" : "Pending"}</Pill>
                  </li>
                ))}
              </ul>
            )}
          </Panel>

          <Panel title="Centre announcements" action={<Link href="/teacher/notices" className="text-xs text-primary hover:underline">All notices →</Link>}>
            {isLoading ? <p className="text-sm text-muted-foreground">Loading…</p> : notices.length === 0 ? (
              <p className="py-6 text-center text-sm text-muted-foreground">No announcements yet.</p>
            ) : (
              <ul className="divide-y divide-border">
                {notices.map((n) => (
                  <li key={n.id} className="flex items-center justify-between gap-3 py-2.5 text-sm">
                    <span className="truncate font-medium">{n.title}</span>
                    <time className="text-xs text-muted-foreground">{new Date(n.created_at).toLocaleDateString("en-IN")}</time>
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
