"use client";

import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { CheckCircle2, Palette, Plus } from "lucide-react";
import { toast } from "sonner";
import { AppShell } from "@/components/app-shell";
import { Panel, Pill, PrincipalBreadcrumb, ReadOnlyBanner, StatGrid } from "@/components/kit";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { useSchoolContext, useSchoolWritable } from "@/hooks/use-school";
import { supabase } from "@/integrations/supabase/client";

type PlanRow = {
  id: string;
  class_id: string | null;
  age_group_id: string | null;
  title: string;
  domain: string;
  plan_date: string;
  scheduled_time: string;
  description: string;
  materials: string;
  status: string;
};
type CompletionRow = { id: string; activity_plan_id: string; class_id: string; observation_notes: string; needs_followup: boolean; completed_at: string };
type ClassMin = { id: string; name: string; section: string };
type AgeGroupRow = { id: string; name: string; min_months: number; max_months: number };

const DOMAINS = [
  ["language", "Early Language"],
  ["numeracy", "Early Numeracy"],
  ["motor", "Fine & Gross Motor"],
  ["social_emotional", "Social-Emotional"],
  ["creativity", "Creativity & Art"],
  ["independence", "Independence & Self-Help"],
  ["stories_rhymes", "Stories & Rhymes"],
  ["music_movement", "Music & Movement"],
] as const;

export function ActivitiesPage() {
  const { activeSchool, ready, error } = useSchoolContext();
  const { isWritable } = useSchoolWritable(activeSchool?.id);
  const queryClient = useQueryClient();

  const [domainFilter, setDomainFilter] = useState("all");
  const [showNew, setShowNew] = useState(false);
  const [showAgeGroup, setShowAgeGroup] = useState(false);
  const [form, setForm] = useState({
    title: "",
    domain: "language",
    class_id: "",
    age_group_id: "",
    plan_date: new Date().toISOString().slice(0, 10),
    scheduled_time: "09:30",
    description: "",
    materials: "",
    status: "published",
  });
  const [agForm, setAgForm] = useState({ name: "", min_months: "24", max_months: "36", description: "" });

  const query = useQuery({
    queryKey: ["preschool-activities", activeSchool?.id],
    enabled: !!activeSchool,
    queryFn: async () => {
      const [plansRes, compRes, clsRes, agRes] = await Promise.all([
        supabase.from("activity_plans").select("*").eq("school_id", activeSchool!.id).order("plan_date", { ascending: false }).limit(100),
        supabase.from("activity_completions").select("*").eq("school_id", activeSchool!.id).limit(200),
        supabase.from("classes").select("id,name,section").eq("school_id", activeSchool!.id).order("name"),
        supabase.from("age_groups").select("id,name,min_months,max_months").eq("school_id", activeSchool!.id).order("sort_order"),
      ]);
      const err = plansRes.error ?? compRes.error ?? clsRes.error ?? agRes.error;
      if (err) throw err;
      return {
        plans: (plansRes.data ?? []) as PlanRow[],
        completions: (compRes.data ?? []) as CompletionRow[],
        classes: (clsRes.data ?? []) as ClassMin[],
        ageGroups: (agRes.data ?? []) as AgeGroupRow[],
      };
    },
  });

  const createPlanMut = useMutation({
    mutationFn: async () => {
      const { error: e } = await supabase.from("activity_plans").insert({
        school_id: activeSchool!.id,
        class_id: form.class_id || null,
        age_group_id: form.age_group_id || null,
        title: form.title.trim(),
        domain: form.domain,
        plan_date: form.plan_date,
        scheduled_time: form.scheduled_time.trim(),
        description: form.description.trim(),
        materials: form.materials.trim(),
        status: form.status,
      });
      if (e) throw e;
    },
    onSuccess: async () => {
      toast.success("Activity plan saved.");
      setShowNew(false);
      setForm({ title: "", domain: "language", class_id: "", age_group_id: "", plan_date: new Date().toISOString().slice(0, 10), scheduled_time: "09:30", description: "", materials: "", status: "published" });
      await queryClient.invalidateQueries({ queryKey: ["preschool-activities", activeSchool?.id] });
    },
    onError: (e: Error) => toast.error(e.message),
  });

  const createAgMut = useMutation({
    mutationFn: async () => {
      const { error: e } = await supabase.from("age_groups").insert({
        school_id: activeSchool!.id,
        name: agForm.name.trim(),
        min_months: Number(agForm.min_months) || 18,
        max_months: Number(agForm.max_months) || 36,
        description: agForm.description.trim(),
      });
      if (e) throw e;
    },
    onSuccess: async () => {
      toast.success("Age group added.");
      setShowAgeGroup(false);
      setAgForm({ name: "", min_months: "24", max_months: "36", description: "" });
      await queryClient.invalidateQueries({ queryKey: ["preschool-activities", activeSchool?.id] });
    },
    onError: (e: Error) => toast.error(e.message),
  });

  const publishMut = useMutation({
    mutationFn: async (id: string) => {
      const { error: e } = await supabase.from("activity_plans").update({ status: "published" }).eq("id", id);
      if (e) throw e;
    },
    onSuccess: async () => {
      toast.success("Activity plan published to teachers.");
      await queryClient.invalidateQueries({ queryKey: ["preschool-activities", activeSchool?.id] });
    },
    onError: (e: Error) => toast.error(e.message),
  });

  if (!ready) return <AppShell title="Curriculum & Activities"><div className="surface-panel h-40 animate-pulse" /></AppShell>;
  if (error) return <AppShell title="Curriculum & Activities"><Panel title="Access unavailable">{error}</Panel></AppShell>;
  if (!activeSchool) return <AppShell title="Curriculum & Activities"><Panel title="No school selected">Select a centre first.</Panel></AppShell>;

  const plans = query.data?.plans ?? [];
  const completions = query.data?.completions ?? [];
  const classes = query.data?.classes ?? [];
  const ageGroups = query.data?.ageGroups ?? [];
  const filtered = plans.filter((p) => domainFilter === "all" || p.domain === domainFilter);
  const classMap = new Map(classes.map((c) => [c.id, `${c.name}-${c.section}`]));
  const agMap = new Map(ageGroups.map((a) => [a.id, a.name]));

  return (
    <AppShell
      title="Curriculum & Activities"
      subtitle={`${activeSchool.name} · Play-based weekly & daily learning plans`}
      actions={isWritable ? (
        <div className="flex flex-wrap gap-2">
          <Button size="sm" variant="outline" onClick={() => setShowAgeGroup(true)}><Plus className="mr-1 h-4 w-4" />Age group</Button>
          <Button size="sm" onClick={() => setShowNew(true)}><Plus className="mr-1 h-4 w-4" />Activity plan</Button>
        </div>
      ) : undefined}
    >
      <div className="space-y-6">
        <PrincipalBreadcrumb items={[{ label: "Curriculum & Activities" }]} />
        {!isWritable && <ReadOnlyBanner visible />}
        {query.error && <div role="alert" className="surface-panel p-4 text-sm text-destructive">{query.error.message}</div>}

        <StatGrid items={[
          ["Total Plans", String(plans.length)],
          ["Published", String(plans.filter((p) => p.status === "published" || p.status === "completed").length)],
          ["Teacher Completions", String(completions.length)],
          ["Age Groups", String(ageGroups.length)],
        ]} />

        <div className="flex flex-wrap gap-2">
          <select value={domainFilter} onChange={(e) => setDomainFilter(e.target.value)} className="h-9 rounded-md border border-input bg-background px-3 text-sm">
            <option value="all">All developmental domains</option>
            {DOMAINS.map(([k, label]) => <option key={k} value={k}>{label}</option>)}
          </select>
        </div>

        <Panel title="Activity plans">
          {query.isPending ? <p className="text-sm text-muted-foreground">Loading activity plans…</p> : filtered.length === 0 ? (
            <div className="py-10 text-center text-sm text-muted-foreground">
              <Palette className="mx-auto mb-2 h-7 w-7 opacity-50" />
              No activity plans yet. Create a plan to assign daily or weekly activities to classrooms.
            </div>
          ) : (
            <div className="divide-y divide-border">
              {filtered.map((plan) => {
                const planCompletions = completions.filter((c) => c.activity_plan_id === plan.id);
                const domainLabel = DOMAINS.find(([k]) => k === plan.domain)?.[1] ?? plan.domain;
                return (
                  <div key={plan.id} className="space-y-2 py-4 text-sm">
                    <div className="flex flex-wrap items-start justify-between gap-3">
                      <div>
                        <p className="font-medium">{plan.title}</p>
                        <p className="text-xs text-muted-foreground">
                          {domainLabel} · {plan.plan_date}{plan.scheduled_time ? ` at ${plan.scheduled_time}` : ""}
                          {plan.class_id ? ` · ${classMap.get(plan.class_id) ?? "Classroom"}` : " · All classrooms"}
                          {plan.age_group_id ? ` · ${agMap.get(plan.age_group_id) ?? ""}` : ""}
                        </p>
                      </div>
                      <div className="flex items-center gap-2">
                        <Pill tone={plan.status === "published" || plan.status === "completed" ? "navy" : "muted"}>{plan.status}</Pill>
                        {planCompletions.length > 0 && (
                          <Pill tone="navy"><CheckCircle2 className="mr-1 h-3 w-3" />{planCompletions.length} completed</Pill>
                        )}
                        {isWritable && plan.status === "draft" && (
                          <Button size="sm" variant="outline" onClick={() => publishMut.mutate(plan.id)}>Publish</Button>
                        )}
                      </div>
                    </div>
                    {plan.description && <p className="text-xs text-muted-foreground">{plan.description}</p>}
                    {planCompletions.some((c) => c.observation_notes) && (
                      <div className="rounded bg-surface p-2 text-xs text-muted-foreground">
                        Teacher notes: {planCompletions.map((c) => c.observation_notes).filter(Boolean).join(" | ")}
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          )}
        </Panel>
      </div>

      <Dialog open={showNew} onOpenChange={setShowNew}>
        <DialogContent>
          <DialogHeader><DialogTitle>Create activity plan</DialogTitle></DialogHeader>
          <div className="grid gap-3">
            <div className="space-y-1"><Label>Title</Label><Input value={form.title} onChange={(e) => setForm({ ...form, title: e.target.value })} placeholder="e.g. Rainbow Finger Painting" /></div>
            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-1"><Label>Domain</Label>
                <select value={form.domain} onChange={(e) => setForm({ ...form, domain: e.target.value })} className="h-10 w-full rounded-md border border-input bg-background px-3 text-sm">
                  {DOMAINS.map(([k, label]) => <option key={k} value={k}>{label}</option>)}
                </select>
              </div>
              <div className="space-y-1"><Label>Classroom</Label>
                <select value={form.class_id} onChange={(e) => setForm({ ...form, class_id: e.target.value })} className="h-10 w-full rounded-md border border-input bg-background px-3 text-sm">
                  <option value="">All classrooms</option>
                  {classes.map((c) => <option key={c.id} value={c.id}>{c.name}-{c.section}</option>)}
                </select>
              </div>
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-1"><Label>Date</Label><Input type="date" value={form.plan_date} onChange={(e) => setForm({ ...form, plan_date: e.target.value })} /></div>
              <div className="space-y-1"><Label>Time</Label><Input value={form.scheduled_time} onChange={(e) => setForm({ ...form, scheduled_time: e.target.value })} /></div>
            </div>
            {ageGroups.length > 0 && (
              <div className="space-y-1"><Label>Age group</Label>
                <select value={form.age_group_id} onChange={(e) => setForm({ ...form, age_group_id: e.target.value })} className="h-10 w-full rounded-md border border-input bg-background px-3 text-sm">
                  <option value="">Any age group</option>
                  {ageGroups.map((a) => <option key={a.id} value={a.id}>{a.name} ({a.min_months}–{a.max_months}m)</option>)}
                </select>
              </div>
            )}
            <div className="space-y-1"><Label>Materials</Label><Input value={form.materials} onChange={(e) => setForm({ ...form, materials: e.target.value })} placeholder="Non-toxic paint, chart paper" /></div>
            <div className="space-y-1"><Label>Description</Label><Textarea rows={3} value={form.description} onChange={(e) => setForm({ ...form, description: e.target.value })} /></div>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setShowNew(false)}>Cancel</Button>
            <Button disabled={createPlanMut.isPending || !form.title.trim()} onClick={() => createPlanMut.mutate()}>Save plan</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <Dialog open={showAgeGroup} onOpenChange={setShowAgeGroup}>
        <DialogContent>
          <DialogHeader><DialogTitle>Add configurable age group</DialogTitle></DialogHeader>
          <div className="grid gap-3">
            <div className="space-y-1"><Label>Name</Label><Input value={agForm.name} onChange={(e) => setAgForm({ ...agForm, name: e.target.value })} placeholder="e.g. Toddlers / Playgroup" /></div>
            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-1"><Label>Min months</Label><Input type="number" min="0" value={agForm.min_months} onChange={(e) => setAgForm({ ...agForm, min_months: e.target.value })} /></div>
              <div className="space-y-1"><Label>Max months</Label><Input type="number" min="0" value={agForm.max_months} onChange={(e) => setAgForm({ ...agForm, max_months: e.target.value })} /></div>
            </div>
            <div className="space-y-1"><Label>Description</Label><Input value={agForm.description} onChange={(e) => setAgForm({ ...agForm, description: e.target.value })} /></div>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setShowAgeGroup(false)}>Cancel</Button>
            <Button disabled={createAgMut.isPending || !agForm.name.trim()} onClick={() => createAgMut.mutate()}>Add</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </AppShell>
  );
}
