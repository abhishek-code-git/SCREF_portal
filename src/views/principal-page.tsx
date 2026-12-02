"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  AlertTriangle,
  ArrowRight,
  Baby,
  CalendarCheck,
  Palette,
  Plus,
  ShieldAlert,
  Sparkles,
  Trash2,
} from "lucide-react";
import Link from "next/link";
import { useState, type FormEvent } from "react";
import { toast } from "sonner";
import { AppShell } from "@/components/app-shell";
import { ConfirmDialog, Panel, Pill, StatGrid } from "@/components/kit";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { useSchoolContext, useSchoolWritable } from "@/hooks/use-school";
import { supabase } from "@/integrations/supabase/client";

type PreschoolOverview = {
  enrolled_children: number;
  present_today: number;
  absent_or_late_today: number;
  total_teachers: number;
  admissions_enquiries: number;
  outstanding_fees_inr: number;
  activities_total_today: number;
  activities_completed_today: number;
  pending_parent_requests: number;
  open_incidents: number;
  pending_parent_updates: number;
  pending_leaves: number;
};

type Task = { id: string; title: string; done: boolean; due_date: string | null };
type NoticePreview = { id: string; title: string; audience: string; pinned: boolean; created_at: string };

function PrincipalTasks({ schoolId, isWritable }: { schoolId: string; isWritable: boolean }) {
  const { user } = useSchoolContext();
  const queryClient = useQueryClient();
  const [title, setTitle] = useState("");
  const [dueDate, setDueDate] = useState("");
  const [confirmDelete, setConfirmDelete] = useState<Task | null>(null);

  const tasksQuery = useQuery<Task[], Error>({
    queryKey: ["principal-tasks", schoolId, user?.id],
    enabled: !!user,
    queryFn: async () => {
      const { data, error } = await supabase
        .from("principal_tasks")
        .select("id,title,done,due_date")
        .order("done")
        .order("created_at", { ascending: false })
        .limit(50);
      if (error) throw error;
      return data ?? [];
    },
  });

  const addMutation = useMutation({
    mutationFn: async () => {
      const { error } = await supabase.from("principal_tasks").insert({ title: title.trim(), due_date: dueDate || null });
      if (error) throw error;
    },
    onSuccess: async () => {
      setTitle("");
      setDueDate("");
      toast.success("Task added");
      await queryClient.invalidateQueries({ queryKey: ["principal-tasks", schoolId, user?.id] });
    },
    onError: (err: Error) => toast.error(`Unable to add task: ${err.message}`),
  });

  const toggleMutation = useMutation({
    mutationFn: async (task: Task) => {
      const { error } = await supabase.from("principal_tasks").update({ done: !task.done }).eq("id", task.id);
      if (error) throw error;
    },
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: ["principal-tasks", schoolId, user?.id] });
    },
    onError: (err: Error) => toast.error(`Unable to update task: ${err.message}`),
  });

  const deleteMutation = useMutation({
    mutationFn: async (taskId: string) => {
      const { error } = await supabase.from("principal_tasks").delete().eq("id", taskId);
      if (error) throw error;
    },
    onSuccess: async () => {
      setConfirmDelete(null);
      toast.success("Task deleted");
      await queryClient.invalidateQueries({ queryKey: ["principal-tasks", schoolId, user?.id] });
    },
    onError: (err: Error) => toast.error(`Unable to delete task: ${err.message}`),
  });

  const onSubmit = (e: FormEvent) => {
    e.preventDefault();
    if (!title.trim() || !isWritable) return;
    addMutation.mutate();
  };

  return (
    <Panel title="My Centre Tasks" subtitle="Personal action items for today">
      {isWritable && (
        <form onSubmit={onSubmit} className="mb-4 flex flex-col gap-2 sm:flex-row">
          <Input placeholder="Add a follow-up task…" value={title} onChange={(e) => setTitle(e.target.value)} className="flex-1" />
          <Input type="date" value={dueDate} onChange={(e) => setDueDate(e.target.value)} className="sm:w-40" />
          <Button type="submit" size="sm" disabled={addMutation.isPending || !title.trim()}>
            <Plus className="mr-1 h-4 w-4" /> Add
          </Button>
        </form>
      )}
      {tasksQuery.isPending ? (
        <p className="text-sm text-muted-foreground">Loading tasks…</p>
      ) : (tasksQuery.data?.length ?? 0) === 0 ? (
        <p className="py-6 text-center text-sm text-muted-foreground">No tasks yet.</p>
      ) : (
        <ul className="divide-y divide-border">
          {tasksQuery.data!.map((t) => (
            <li key={t.id} className="flex items-center gap-3 py-2.5 text-sm">
              <input type="checkbox" checked={t.done} disabled={!isWritable || toggleMutation.isPending} onChange={() => toggleMutation.mutate(t)} className="h-4 w-4 rounded border-input" />
              <span className={t.done ? "flex-1 text-muted-foreground line-through" : "flex-1"}>{t.title}</span>
              {t.due_date && <span className="text-xs text-muted-foreground">{t.due_date}</span>}
              {isWritable && (
                <button type="button" onClick={() => setConfirmDelete(t)} className="text-muted-foreground hover:text-destructive" aria-label="Delete task">
                  <Trash2 className="h-4 w-4" />
                </button>
              )}
            </li>
          ))}
        </ul>
      )}
      <ConfirmDialog open={!!confirmDelete} onOpenChange={(o) => !o && setConfirmDelete(null)} title="Delete task" description={`Delete "${confirmDelete?.title}"?`} confirmLabel="Delete" destructive busy={deleteMutation.isPending} onConfirm={() => { if (confirmDelete) deleteMutation.mutate(confirmDelete.id); }} />
    </Panel>
  );
}

export function PrincipalPage() {
  const { activeSchool, ready, error } = useSchoolContext();
  const { isWritable } = useSchoolWritable(activeSchool?.id);

  const overviewQuery = useQuery<PreschoolOverview | null, Error>({
    queryKey: ["preschool-principal-overview", activeSchool?.id],
    enabled: !!activeSchool,
    queryFn: async () => {
      const { data, error: e } = await supabase.rpc("preschool_principal_overview", { _school_id: activeSchool!.id });
      if (e) throw e;
      return (data?.[0] as PreschoolOverview | undefined) ?? null;
    },
  });

  const noticesQuery = useQuery<NoticePreview[], Error>({
    queryKey: ["principal-notices-preview", activeSchool?.id],
    enabled: !!activeSchool,
    queryFn: async () => {
      const { data, error: e } = await supabase
        .from("notices")
        .select("id,title,audience,pinned,created_at")
        .eq("school_id", activeSchool!.id)
        .order("pinned", { ascending: false })
        .order("created_at", { ascending: false })
        .limit(5);
      if (e) throw e;
      return (data ?? []) as NoticePreview[];
    },
  });

  if (!ready) return <AppShell title="Centre Director"><div className="surface-panel h-40 animate-pulse" /></AppShell>;
  if (error) return <AppShell title="Centre Director"><Panel title="Access unavailable">{error}</Panel></AppShell>;
  if (!activeSchool) return <AppShell title="Centre Director"><Panel title="No school selected">Select a centre workspace.</Panel></AppShell>;

  const o = overviewQuery.data;
  const loading = overviewQuery.isPending;

  const attention = o ? [
    ...(o.open_incidents > 0 ? [{ label: `${o.open_incidents} open safety incident(s) need review`, href: "/operations", tone: "red" as const }] : []),
    ...(o.pending_parent_updates > 0 ? [{ label: `${o.pending_parent_updates} parent daily update(s) awaiting approval`, href: "/parents", tone: "muted" as const }] : []),
    ...(o.pending_parent_requests > 0 ? [{ label: `${o.pending_parent_requests} open parent request(s)`, href: "/parents", tone: "muted" as const }] : []),
    ...(o.pending_leaves > 0 ? [{ label: `${o.pending_leaves} pending leave request(s)`, href: "/leaves", tone: "muted" as const }] : []),
    ...(o.admissions_enquiries > 0 ? [{ label: `${o.admissions_enquiries} active admissions enquiries`, href: "/admissions", tone: "muted" as const }] : []),
  ] : [];

  return (
    <AppShell title="Centre Director Overview" subtitle={`${activeSchool.name} · ${activeSchool.academic_year}`}>
      <div className="space-y-6">
        {overviewQuery.error && (
          <div role="alert" className="surface-panel p-4 text-sm text-destructive">{overviewQuery.error.message}</div>
        )}

        <StatGrid items={[
          ["Children Enrolled", loading ? "—" : String(o?.enrolled_children ?? 0), `${o?.total_teachers ?? 0} teachers & caregivers`],
          ["Present Today", loading ? "—" : String(o?.present_today ?? 0), `${o?.absent_or_late_today ?? 0} absent or late`],
          ["Activities Today", loading ? "—" : `${o?.activities_completed_today ?? 0} / ${o?.activities_total_today ?? 0}`, "Completed vs scheduled"],
          ["Outstanding Fees", loading ? "—" : `₹${Number(o?.outstanding_fees_inr ?? 0).toLocaleString("en-IN")}`, `${o?.admissions_enquiries ?? 0} open enquiries`],
        ]} />

        <div className="grid gap-4 lg:grid-cols-2">
          <Panel title="Needs attention" subtitle="Safety alerts, parent updates & approvals">
            {loading ? <p className="text-sm text-muted-foreground">Checking centre status…</p> : attention.length === 0 ? (
              <p className="py-4 text-sm text-muted-foreground">All daily safety, update, and approval items are up to date.</p>
            ) : (
              <ul className="divide-y divide-border">
                {attention.map((item) => (
                  <li key={item.label} className="flex items-center justify-between gap-3 py-3 text-sm">
                    <div className="flex items-center gap-2">
                      <AlertTriangle className="h-4 w-4 text-amber-600" />
                      <span>{item.label}</span>
                    </div>
                    <Button size="sm" variant="outline" asChild><Link href={item.href}>Open <ArrowRight className="ml-1 h-3.5 w-3.5" /></Link></Button>
                  </li>
                ))}
              </ul>
            )}
          </Panel>

          <Panel title="Quick centre actions">
            <div className="grid gap-3 sm:grid-cols-2">
              {[
                { label: "Classrooms & Age Groups", to: "/classes", icon: CalendarCheck },
                { label: "Children & Guardians", to: "/students", icon: Baby },
                { label: "Curriculum & Activities", to: "/activities", icon: Palette },
                { label: "Child Development", to: "/development", icon: Sparkles },
                { label: "Operations & Safety", to: "/operations", icon: ShieldAlert },
                { label: "Fees & Finance", to: "/finance", icon: Plus },
              ].map((link) => {
                const Icon = link.icon;
                return (
                  <Link key={link.to} href={link.to} className="surface-panel flex items-center gap-3 rounded-lg p-3.5 text-sm font-medium transition-colors hover:bg-secondary">
                    <Icon className="h-4 w-4 text-muted-foreground" />
                    {link.label}
                  </Link>
                );
              })}
            </div>
          </Panel>
        </div>

        <div className="grid gap-4 lg:grid-cols-2">
          <PrincipalTasks schoolId={activeSchool.id} isWritable={isWritable} />
          <Panel title="Recent centre notices" action={<Link href="/notices" className="text-xs text-primary hover:underline">Manage notices →</Link>}>
            {noticesQuery.isPending ? <p className="text-sm text-muted-foreground">Loading…</p> : (noticesQuery.data?.length ?? 0) === 0 ? (
              <p className="py-6 text-center text-sm text-muted-foreground">No notices posted yet.</p>
            ) : (
              <ul className="divide-y divide-border">
                {noticesQuery.data!.map((n) => (
                  <li key={n.id} className="flex items-center justify-between gap-3 py-2.5 text-sm">
                    <span className="truncate font-medium">{n.title}</span>
                    <Pill tone={n.pinned ? "navy" : "muted"}>{n.audience}</Pill>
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
