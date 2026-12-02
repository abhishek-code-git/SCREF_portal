"use client";

import Link from "next/link";
import { useQuery } from "@tanstack/react-query";
import { Bell, BookOpen, Calendar, ClipboardCheck, IndianRupee, MessageSquare, Sparkles } from "lucide-react";
import { AppShell } from "@/components/app-shell";
import { Panel, Pill, StatGrid } from "@/components/kit";
import { ParentChildBar } from "@/components/parent-child-bar";
import { Button } from "@/components/ui/button";
import { useParentChildren } from "@/hooks/use-parent-children";
import { useSchoolContext } from "@/hooks/use-school";
import { supabase } from "@/integrations/supabase/client";

const todayISO = () => new Date().toISOString().slice(0, 10);

export function ParentHomePage() {
  const { user, activeRole, ready, error } = useSchoolContext();
  const { children, activeChild, setActiveChildId, isLoading, error: childErr } = useParentChildren();
  const today = todayISO();

  const overviewQuery = useQuery({
    queryKey: ["parent-home-overview", activeChild?.id, today, user?.id],
    enabled: !!activeChild && !!user,
    queryFn: async () => {
      const child = activeChild!;
      const [
        attRes,
        updateRes,
        careRes,
        actPlansRes,
        actDoneRes,
        obsRes,
        eventsRes,
        noticesRes,
        feesRes,
        msgRes,
        notifRes,
      ] = await Promise.all([
        supabase
          .from("attendance_records")
          .select("status,check_in_at,check_out_at,pickup_person_name,pickup_verified")
          .eq("student_id", child.id)
          .eq("att_date", today)
          .maybeSingle(),
        supabase
          .from("parent_daily_updates")
          .select("summary_text,highlights,published_at")
          .eq("student_id", child.id)
          .eq("update_date", today)
          .eq("status", "published")
          .maybeSingle(),
        supabase
          .from("daily_care_logs")
          .select("meals_notes,nap_notes,toileting_notes,mood,care_summary")
          .eq("student_id", child.id)
          .eq("log_date", today)
          .maybeSingle(),
        supabase
          .from("activity_plans")
          .select("id,title,domain,scheduled_time")
          .eq("school_id", child.school_id)
          .eq("plan_date", today)
          .or(`class_id.eq.${child.class_id},class_id.is.null`)
          .order("scheduled_time"),
        supabase
          .from("activity_completions")
          .select("activity_plan_id,completed_at")
          .eq("class_id", child.class_id)
          .gte("completed_at", `${today}T00:00:00`),
        supabase
          .from("child_observations")
          .select("id,domain,milestone_title,progress_level,parent_summary,observation_date")
          .eq("student_id", child.id)
          .eq("review_status", "published")
          .order("observation_date", { ascending: false })
          .limit(3),
        supabase
          .from("school_events")
          .select("id,title,event_type,start_date,start_time")
          .eq("school_id", child.school_id)
          .gte("end_date", today)
          .order("start_date")
          .limit(4),
        supabase
          .from("notices")
          .select("id,title,body,created_at,pinned")
          .eq("school_id", child.school_id)
          .in("audience", ["all", "parents"])
          .order("pinned", { ascending: false })
          .order("created_at", { ascending: false })
          .limit(3),
        supabase
          .from("fee_invoices")
          .select("id,title,amount_inr,due_date,status")
          .eq("student_id", child.id)
          .in("status", ["pending", "overdue"]),
        supabase
          .from("parent_teacher_messages")
          .select("id,body,created_at,read_at,sender_user_id")
          .eq("student_id", child.id)
          .order("created_at", { ascending: false })
          .limit(5),
        supabase
          .from("notifications")
          .select("id,title,body,read_at,created_at")
          .eq("user_id", user!.id)
          .is("read_at", null)
          .order("created_at", { ascending: false })
          .limit(5),
      ]);

      return {
        attendance: attRes.data,
        dailyUpdate: updateRes.data,
        careLog: careRes.data,
        activities: actPlansRes.data ?? [],
        completedIds: new Set((actDoneRes.data ?? []).map((c) => c.activity_plan_id)),
        observations: obsRes.data ?? [],
        events: eventsRes.data ?? [],
        notices: noticesRes.data ?? [],
        pendingFees: feesRes.data ?? [],
        messages: msgRes.data ?? [],
        unreadNotifications: notifRes.data ?? [],
      };
    },
  });

  if (!ready || isLoading) {
    return <AppShell title="Parent Home"><div className="surface-panel h-40 animate-pulse" /></AppShell>;
  }
  if (error || childErr) {
    return <AppShell title="Parent Home"><Panel title="Access unavailable">{error ?? childErr}</Panel></AppShell>;
  }
  if (activeRole !== "parent") {
    return <AppShell title="Parent Home"><Panel title="Parent account required">Switch to your parent membership to view family updates.</Panel></AppShell>;
  }
  if (!activeChild) {
    return (
      <AppShell title="Parent Home" subtitle="Family Portal">
        <Panel title="No linked children yet">
          <p className="text-sm text-muted-foreground">
            Your parent account is active, but no child profile is linked yet. Please ask your school principal or admissions team to link your child to your email address.
          </p>
        </Panel>
      </AppShell>
    );
  }

  const d = overviewQuery.data;
  const att = d?.attendance;
  const pendingFeeTotal = (d?.pendingFees ?? []).reduce((sum, f) => sum + Number(f.amount_inr || 0), 0);
  const unreadMsgs = (d?.messages ?? []).filter((m) => !m.read_at && m.sender_user_id !== user?.id).length;

  return (
    <AppShell
      title="Parent Home"
      subtitle={`Today · ${new Date(`${today}T00:00:00`).toLocaleDateString("en-IN", { weekday: "short", day: "numeric", month: "short", year: "numeric" })}`}
      actions={
        <div className="flex gap-2">
          <Button size="sm" variant="outline" asChild>
            <Link href="/parent/notifications">
              <Bell className="mr-1.5 h-4 w-4" />
              Alerts ({d?.unreadNotifications.length ?? 0})
            </Link>
          </Button>
          <Button size="sm" asChild>
            <Link href="/parent/messages">
              <MessageSquare className="mr-1.5 h-4 w-4" />
              Message Teacher
            </Link>
          </Button>
        </div>
      }
    >
      <div className="space-y-6">
        <ParentChildBar childrenList={children} activeChild={activeChild} onSelect={setActiveChildId} />

        <StatGrid items={[
          [
            "Today's Attendance",
            att ? att.status.toUpperCase() : "Not marked",
            att?.check_in_at
              ? `In ${new Date(att.check_in_at).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })}${att.check_out_at ? ` · Out ${new Date(att.check_out_at).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })}` : ""}`
              : "Check-in pending",
          ],
          [
            "Today's Activities",
            `${d?.completedIds.size ?? 0} / ${d?.activities.length ?? 0}`,
            "Classroom schedule",
          ],
          [
            "Unread Messages",
            String(unreadMsgs),
            `${d?.unreadNotifications.length ?? 0} unread alerts`,
          ],
          [
            "Pending Fees",
            d?.pendingFees.length ? `₹${pendingFeeTotal.toLocaleString("en-IN")}` : "₹0",
            d?.pendingFees.length ? `${d.pendingFees.length} due invoice(s)` : "No dues recorded",
          ],
        ]} />

        <div className="grid gap-4 lg:grid-cols-2">
          <Panel
            title="Today's Daily Preschool Update"
            subtitle={`Published classroom summary for ${activeChild.full_name}`}
            action={<Button size="sm" variant="outline" asChild><Link href="/parent/reports"><BookOpen className="mr-1.5 h-4 w-4" />Full Report</Link></Button>}
          >
            {overviewQuery.isPending ? (
              <p className="text-sm text-muted-foreground">Loading today&apos;s update…</p>
            ) : !d?.dailyUpdate && !d?.careLog ? (
              <div className="rounded-lg bg-surface p-4 text-sm text-muted-foreground">
                Your child&apos;s daily update hasn&apos;t been shared yet. Check back after classroom wrap-up or view past reports.
              </div>
            ) : (
              <div className="space-y-3 text-sm">
                {d.dailyUpdate ? (
                  <div className="rounded-lg bg-surface p-3">
                    <p className="font-medium text-foreground">{d.dailyUpdate.summary_text}</p>
                    {d.dailyUpdate.highlights && (
                      <p className="mt-1 text-xs text-muted-foreground">Highlights: {d.dailyUpdate.highlights}</p>
                    )}
                  </div>
                ) : (
                  <p className="text-xs text-muted-foreground">Teacher&apos;s daily note has not been published yet.</p>
                )}

                {d.careLog && (
                  <div className="grid gap-2 sm:grid-cols-3">
                    <div className="rounded-lg border border-border p-2.5">
                      <p className="text-[11px] font-medium uppercase text-muted-foreground">Meals &amp; Snacks</p>
                      <p className="mt-0.5 text-xs">{d.careLog.meals_notes || "Not recorded"}</p>
                    </div>
                    <div className="rounded-lg border border-border p-2.5">
                      <p className="text-[11px] font-medium uppercase text-muted-foreground">Nap &amp; Rest</p>
                      <p className="mt-0.5 text-xs">{d.careLog.nap_notes || "Not recorded"}</p>
                    </div>
                    <div className="rounded-lg border border-border p-2.5">
                      <p className="text-[11px] font-medium uppercase text-muted-foreground">Mood &amp; Care</p>
                      <p className="mt-0.5 text-xs">{d.careLog.mood || d.careLog.care_summary || "Not recorded"}</p>
                    </div>
                  </div>
                )}
              </div>
            )}
          </Panel>

          <Panel
            title="Today's Classroom Activities"
            subtitle={activeChild.class_name}
            action={<Button size="sm" variant="outline" asChild><Link href="/parent/attendance"><ClipboardCheck className="mr-1.5 h-4 w-4" />Attendance</Link></Button>}
          >
            {overviewQuery.isPending ? (
              <p className="text-sm text-muted-foreground">Loading activities…</p>
            ) : (d?.activities.length ?? 0) === 0 ? (
              <p className="py-6 text-center text-sm text-muted-foreground">No activities scheduled for today.</p>
            ) : (
              <ul className="divide-y divide-border">
                {d!.activities.map((a) => {
                  const done = d!.completedIds.has(a.id);
                  return (
                    <li key={a.id} className="flex items-center justify-between gap-3 py-2.5 text-sm">
                      <div>
                        <p className="font-medium">{a.title}</p>
                        <p className="text-xs text-muted-foreground">{a.domain.replace(/_/g, " ")}{a.scheduled_time ? ` · ${a.scheduled_time}` : ""}</p>
                      </div>
                      <Pill tone={done ? "navy" : "muted"}>{done ? "Completed" : "Scheduled"}</Pill>
                    </li>
                  );
                })}
              </ul>
            )}
          </Panel>
        </div>

        <div className="grid gap-4 lg:grid-cols-3">
          <Panel
            title="Development Progress"
            action={<Button size="sm" variant="outline" asChild><Link href="/parent/development"><Sparkles className="mr-1.5 h-4 w-4" />Timeline</Link></Button>}
          >
            {(d?.observations.length ?? 0) === 0 ? (
              <p className="py-4 text-sm text-muted-foreground">No published observations yet.</p>
            ) : (
              <ul className="space-y-2.5 text-sm">
                {d!.observations.map((o) => (
                  <li key={o.id} className="rounded-lg bg-surface p-2.5">
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-medium">{o.milestone_title}</span>
                      <Pill tone="navy">{o.progress_level}</Pill>
                    </div>
                    <p className="mt-1 text-xs text-muted-foreground">{o.parent_summary || o.domain.replace(/_/g, " ")}</p>
                  </li>
                ))}
              </ul>
            )}
          </Panel>

          <Panel
            title="Upcoming Events & Holidays"
            action={<Button size="sm" variant="outline" asChild><Link href="/parent/notices"><Calendar className="mr-1.5 h-4 w-4" />Calendar</Link></Button>}
          >
            {(d?.events.length ?? 0) === 0 ? (
              <p className="py-4 text-sm text-muted-foreground">No upcoming events scheduled.</p>
            ) : (
              <ul className="space-y-2.5 text-sm">
                {d!.events.map((ev) => (
                  <li key={ev.id} className="flex items-center justify-between gap-2 rounded-lg bg-surface p-2.5">
                    <div>
                      <p className="font-medium">{ev.title}</p>
                      <p className="text-xs text-muted-foreground">{ev.start_date}{ev.start_time ? ` · ${ev.start_time}` : ""}</p>
                    </div>
                    <Pill tone={ev.event_type === "holiday" ? "red" : "muted"}>{ev.event_type.replace("_", " ")}</Pill>
                  </li>
                ))}
              </ul>
            )}
          </Panel>

          <Panel
            title="Notices & Fee Status"
            action={<Button size="sm" variant="outline" asChild><Link href="/parent/fees"><IndianRupee className="mr-1.5 h-4 w-4" />Fees</Link></Button>}
          >
            {(d?.notices.length ?? 0) === 0 ? (
              <p className="py-4 text-sm text-muted-foreground">No recent school notices.</p>
            ) : (
              <ul className="space-y-2.5 text-sm">
                {d!.notices.map((n) => (
                  <li key={n.id} className="rounded-lg bg-surface p-2.5">
                    <p className="font-medium">{n.title}</p>
                    <p className="mt-0.5 line-clamp-2 text-xs text-muted-foreground">{n.body}</p>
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
