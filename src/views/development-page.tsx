"use client";

import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Sparkles } from "lucide-react";
import { toast } from "sonner";
import { AppShell } from "@/components/app-shell";
import { Panel, Pill, PrincipalBreadcrumb, ReadOnlyBanner, StatGrid } from "@/components/kit";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { useSchoolContext, useSchoolWritable } from "@/hooks/use-school";
import { supabase } from "@/integrations/supabase/client";

type ObsRow = {
  id: string;
  student_id: string;
  class_id: string;
  domain: string;
  milestone_title: string;
  observation_date: string;
  progress_level: string;
  teacher_notes: string;
  parent_summary: string;
  review_status: string;
};

export function DevelopmentPage() {
  const { user, activeSchool, ready, error } = useSchoolContext();
  const { isWritable } = useSchoolWritable(activeSchool?.id);
  const queryClient = useQueryClient();
  const [statusFilter, setStatusFilter] = useState("all");
  const [editing, setEditing] = useState<ObsRow | null>(null);
  const [parentSummary, setParentSummary] = useState("");
  const [reviewStatus, setReviewStatus] = useState("published");

  const query = useQuery({
    queryKey: ["preschool-development", activeSchool?.id],
    enabled: !!activeSchool,
    queryFn: async () => {
      const [obsRes, stuRes] = await Promise.all([
        supabase.from("child_observations").select("*").eq("school_id", activeSchool!.id).order("observation_date", { ascending: false }).limit(150),
        supabase.from("students").select("id,full_name").eq("school_id", activeSchool!.id).limit(500),
      ]);
      const err = obsRes.error ?? stuRes.error;
      if (err) throw err;
      return {
        observations: (obsRes.data ?? []) as ObsRow[],
        students: new Map((stuRes.data ?? []).map((s) => [s.id, s.full_name])),
      };
    },
  });

  const reviewMut = useMutation({
    mutationFn: async () => {
      if (!editing) return;
      const { error: e } = await supabase.from("child_observations").update({
        parent_summary: parentSummary.trim(),
        review_status: reviewStatus,
        reviewed_by: user?.id ?? null,
      }).eq("id", editing.id);
      if (e) throw e;
    },
    onSuccess: async () => {
      toast.success("Observation updated.");
      setEditing(null);
      await queryClient.invalidateQueries({ queryKey: ["preschool-development", activeSchool?.id] });
    },
    onError: (e: Error) => toast.error(e.message),
  });

  if (!ready) return <AppShell title="Child Development"><div className="surface-panel h-40 animate-pulse" /></AppShell>;
  if (error) return <AppShell title="Child Development"><Panel title="Access unavailable">{error}</Panel></AppShell>;
  if (!activeSchool) return <AppShell title="Child Development"><Panel title="No school selected">Select a centre first.</Panel></AppShell>;

  const rows = (query.data?.observations ?? []).filter((o) => statusFilter === "all" || o.review_status === statusFilter);
  const students = query.data?.students ?? new Map<string, string>();

  return (
    <AppShell title="Child Development" subtitle={`${activeSchool.name} · Milestones & developmental observations`}>
      <div className="space-y-6">
        <PrincipalBreadcrumb items={[{ label: "Child Development" }]} />
        {!isWritable && <ReadOnlyBanner visible />}
        {query.error && <div role="alert" className="surface-panel p-4 text-sm text-destructive">{query.error.message}</div>}

        <StatGrid items={[
          ["Total Observations", String(query.data?.observations.length ?? 0)],
          ["Awaiting Review", String((query.data?.observations ?? []).filter((o) => o.review_status === "draft").length)],
          ["Published to Parents", String((query.data?.observations ?? []).filter((o) => o.review_status === "published").length)],
          ["Proficient Milestones", String((query.data?.observations ?? []).filter((o) => o.progress_level === "proficient").length)],
        ]} />

        <div className="flex gap-2">
          <select value={statusFilter} onChange={(e) => setStatusFilter(e.target.value)} className="h-9 rounded-md border border-input bg-background px-3 text-sm">
            <option value="all">All review statuses</option>
            <option value="draft">Draft</option>
            <option value="reviewed">Reviewed</option>
            <option value="published">Published</option>
          </select>
        </div>

        <Panel title="Developmental observations">
          {query.isPending ? <p className="text-sm text-muted-foreground">Loading observations…</p> : rows.length === 0 ? (
            <div className="py-10 text-center text-sm text-muted-foreground">
              <Sparkles className="mx-auto mb-2 h-7 w-7 opacity-50" />
              No developmental observations recorded yet. Teachers record observations from their classroom desk.
            </div>
          ) : (
            <div className="divide-y divide-border">
              {rows.map((obs) => (
                <div key={obs.id} className="space-y-2 py-4 text-sm">
                  <div className="flex flex-wrap items-start justify-between gap-3">
                    <div>
                      <p className="font-medium">{students.get(obs.student_id) ?? "Child"} · {obs.milestone_title}</p>
                      <p className="text-xs text-muted-foreground capitalize">{obs.domain.replace(/_/g, " ")} · {obs.observation_date} · Level: {obs.progress_level}</p>
                    </div>
                    <div className="flex items-center gap-2">
                      <Pill tone={obs.review_status === "published" ? "navy" : "muted"}>{obs.review_status}</Pill>
                      {isWritable && (
                        <Button size="sm" variant="outline" onClick={() => { setEditing(obs); setParentSummary(obs.parent_summary || obs.teacher_notes); setReviewStatus("published"); }}>
                          Review / Publish
                        </Button>
                      )}
                    </div>
                  </div>
                  {obs.teacher_notes && <p className="text-xs text-muted-foreground">Teacher note: {obs.teacher_notes}</p>}
                  {obs.parent_summary && <p className="rounded bg-surface p-2 text-xs">Parent summary: {obs.parent_summary}</p>}
                </div>
              ))}
            </div>
          )}
        </Panel>
      </div>

      <Dialog open={!!editing} onOpenChange={(open) => { if (!open) setEditing(null); }}>
        <DialogContent>
          <DialogHeader><DialogTitle>Review & publish observation</DialogTitle></DialogHeader>
          <div className="grid gap-3">
            <div className="space-y-1"><Label>Status</Label>
              <select value={reviewStatus} onChange={(e) => setReviewStatus(e.target.value)} className="h-10 w-full rounded-md border border-input bg-background px-3 text-sm">
                <option value="draft">Draft (internal only)</option>
                <option value="reviewed">Reviewed (internal)</option>
                <option value="published">Published (visible to linked guardian)</option>
              </select>
            </div>
            <div className="space-y-1"><Label>Parent-facing summary</Label><Textarea rows={4} value={parentSummary} onChange={(e) => setParentSummary(e.target.value)} /></div>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setEditing(null)}>Cancel</Button>
            <Button disabled={reviewMut.isPending} onClick={() => reviewMut.mutate()}>Save</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </AppShell>
  );
}
