"use client";

import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Calendar, Megaphone } from "lucide-react";
import { AppShell } from "@/components/app-shell";
import { Panel, Pill } from "@/components/kit";
import { ParentChildBar } from "@/components/parent-child-bar";
import { useParentChildren } from "@/hooks/use-parent-children";
import { useSchoolContext } from "@/hooks/use-school";
import { supabase } from "@/integrations/supabase/client";

export function ParentNoticesPage() {
  const { activeRole, ready, error } = useSchoolContext();
  const { children, activeChild, setActiveChildId, isLoading, error: childErr } = useParentChildren();
  const [eventFilter, setEventFilter] = useState("all");

  const query = useQuery({
    queryKey: ["parent-notices-calendar", activeChild?.school_id, activeChild?.class_id],
    enabled: !!activeChild,
    queryFn: async () => {
      const child = activeChild!;
      const [noticesRes, eventsRes] = await Promise.all([
        supabase
          .from("notices")
          .select("id,title,body,audience,pinned,created_at,class_id")
          .eq("school_id", child.school_id)
          .in("audience", ["all", "parents"])
          .or(`class_id.eq.${child.class_id},class_id.is.null`)
          .order("pinned", { ascending: false })
          .order("created_at", { ascending: false })
          .limit(30),
        supabase
          .from("school_events")
          .select("id,title,event_type,start_date,end_date,start_time,location,description")
          .eq("school_id", child.school_id)
          .in("audience", ["all", "parents"])
          .or(`class_id.eq.${child.class_id},class_id.is.null`)
          .order("start_date", { ascending: true })
          .limit(40),
      ]);
      if (noticesRes.error) throw noticesRes.error;
      if (eventsRes.error) throw eventsRes.error;
      return { notices: noticesRes.data ?? [], events: eventsRes.data ?? [] };
    },
  });

  if (!ready || isLoading) return <AppShell title="Notices & Calendar"><div className="surface-panel h-40 animate-pulse" /></AppShell>;
  if (error || childErr) return <AppShell title="Notices & Calendar"><Panel title="Access unavailable">{error ?? childErr}</Panel></AppShell>;
  if (activeRole !== "parent") return <AppShell title="Notices & Calendar"><Panel title="Parent account required">Select your parent membership.</Panel></AppShell>;
  if (!activeChild) return <AppShell title="Notices & Calendar"><Panel title="No linked children">Ask your school administrator to link your child.</Panel></AppShell>;

  const events = (query.data?.events ?? []).filter((e) => eventFilter === "all" || e.event_type === eventFilter);
  const notices = query.data?.notices ?? [];

  return (
    <AppShell title="Notices & Calendar" subtitle="School announcements, holidays, PTMs & activity days">
      <div className="space-y-6">
        <ParentChildBar childrenList={children} activeChild={activeChild} onSelect={setActiveChildId} />

        <div className="grid gap-4 lg:grid-cols-2">
          <Panel
            title="School & Classroom Calendar"
            action={
              <select value={eventFilter} onChange={(e) => setEventFilter(e.target.value)} className="h-9 rounded-md border border-input bg-background px-3 text-xs">
                <option value="all">All events</option>
                <option value="holiday">Holidays</option>
                <option value="ptm">Parent-Teacher Meetings</option>
                <option value="activity_day">Activity Days</option>
                <option value="celebration">Celebrations</option>
                <option value="event">Events</option>
                <option value="deadline">Deadlines</option>
              </select>
            }
          >
            {query.isPending ? (
              <p className="text-sm text-muted-foreground">Loading calendar…</p>
            ) : events.length === 0 ? (
              <div className="py-10 text-center text-sm text-muted-foreground">
                <Calendar className="mx-auto mb-2 h-7 w-7 opacity-50" />
                No school events or holidays posted yet.
              </div>
            ) : (
              <ul className="space-y-3">
                {events.map((ev) => (
                  <li key={ev.id} className="rounded-lg border border-border bg-surface p-3 text-sm">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="font-semibold">{ev.title}</span>
                      <Pill tone={ev.event_type === "holiday" ? "red" : "navy"}>{ev.event_type.replace("_", " ")}</Pill>
                    </div>
                    <p className="mt-1 text-xs text-muted-foreground">
                      {ev.start_date}{ev.end_date !== ev.start_date ? ` → ${ev.end_date}` : ""}
                      {ev.start_time ? ` · ${ev.start_time}` : ""}
                      {ev.location ? ` · ${ev.location}` : ""}
                    </p>
                    {ev.description && <p className="mt-1.5 text-xs text-muted-foreground">{ev.description}</p>}
                  </li>
                ))}
              </ul>
            )}
          </Panel>

          <Panel title="School & Class Announcements">
            {query.isPending ? (
              <p className="text-sm text-muted-foreground">Loading notices…</p>
            ) : notices.length === 0 ? (
              <div className="py-10 text-center text-sm text-muted-foreground">
                <Megaphone className="mx-auto mb-2 h-7 w-7 opacity-50" />
                No announcements published yet.
              </div>
            ) : (
              <ul className="space-y-3">
                {notices.map((n) => (
                  <li key={n.id} className="rounded-lg border border-border bg-surface p-3 text-sm">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="font-semibold">{n.title}</span>
                      <div className="flex gap-1.5">
                        {n.pinned && <Pill tone="red">Pinned</Pill>}
                        <Pill tone="muted">{n.class_id ? "Class" : "School"}</Pill>
                      </div>
                    </div>
                    <p className="mt-1.5 whitespace-pre-wrap text-xs leading-relaxed text-muted-foreground">{n.body}</p>
                    <p className="mt-1.5 text-[11px] text-muted-foreground">{new Date(n.created_at).toLocaleDateString("en-IN")}</p>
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
