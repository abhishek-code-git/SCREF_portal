"use client";

import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Plus, ShieldAlert } from "lucide-react";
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

type IncidentRow = {
  id: string;
  student_id: string | null;
  severity: string;
  title: string;
  description: string;
  first_aid_given: string;
  parent_notified: boolean;
  followup_action: string;
  status: string;
  internal_notes: string;
  occurred_at: string;
};
type PickupRow = { id: string; student_id: string; full_name: string; relationship: string; phone: string; is_emergency_contact: boolean; is_active: boolean };
type StudentMin = { id: string; full_name: string };

export function OperationsPage() {
  const { user, activeSchool, ready, error } = useSchoolContext();
  const { isWritable } = useSchoolWritable(activeSchool?.id);
  const queryClient = useQueryClient();

  const [tab, setTab] = useState<"incidents" | "pickups">("incidents");
  const [showNewInc, setShowNewInc] = useState(false);
  const [showNewPickup, setShowNewPickup] = useState(false);
  const [incForm, setIncForm] = useState({ student_id: "", severity: "minor", title: "", description: "", first_aid_given: "", internal_notes: "" });
  const [pickupForm, setPickupForm] = useState({ student_id: "", full_name: "", relationship: "Guardian", phone: "", is_emergency_contact: true });

  const query = useQuery({
    queryKey: ["preschool-operations", activeSchool?.id],
    enabled: !!activeSchool,
    queryFn: async () => {
      const [incRes, pkRes, stuRes] = await Promise.all([
        supabase.from("incident_reports").select("*").eq("school_id", activeSchool!.id).order("occurred_at", { ascending: false }).limit(100),
        supabase.from("authorized_pickups").select("id,student_id,full_name,relationship,phone,is_emergency_contact,is_active").eq("school_id", activeSchool!.id).order("full_name").limit(300),
        supabase.from("students").select("id,full_name").eq("school_id", activeSchool!.id).eq("status", "active").order("full_name").limit(500),
      ]);
      const err = incRes.error ?? pkRes.error ?? stuRes.error;
      if (err) throw err;
      return {
        incidents: (incRes.data ?? []) as IncidentRow[],
        pickups: (pkRes.data ?? []) as PickupRow[],
        students: (stuRes.data ?? []) as StudentMin[],
      };
    },
  });

  const createIncMut = useMutation({
    mutationFn: async () => {
      const { error: e } = await supabase.from("incident_reports").insert({
        school_id: activeSchool!.id,
        student_id: incForm.student_id || null,
        severity: incForm.severity,
        title: incForm.title.trim(),
        description: incForm.description.trim(),
        first_aid_given: incForm.first_aid_given.trim(),
        internal_notes: incForm.internal_notes.trim(),
      });
      if (e) throw e;
    },
    onSuccess: async () => {
      toast.success("Incident report logged.");
      setShowNewInc(false);
      setIncForm({ student_id: "", severity: "minor", title: "", description: "", first_aid_given: "", internal_notes: "" });
      await queryClient.invalidateQueries({ queryKey: ["preschool-operations", activeSchool?.id] });
    },
    onError: (e: Error) => toast.error(e.message),
  });

  const resolveIncMut = useMutation({
    mutationFn: async (id: string) => {
      const { error: e } = await supabase.from("incident_reports").update({ status: "resolved", resolved_by: user?.id ?? null }).eq("id", id);
      if (e) throw e;
    },
    onSuccess: async () => {
      toast.success("Incident marked resolved.");
      await queryClient.invalidateQueries({ queryKey: ["preschool-operations", activeSchool?.id] });
    },
    onError: (e: Error) => toast.error(e.message),
  });

  const createPickupMut = useMutation({
    mutationFn: async () => {
      const { error: e } = await supabase.from("authorized_pickups").insert({
        school_id: activeSchool!.id,
        student_id: pickupForm.student_id,
        full_name: pickupForm.full_name.trim(),
        relationship: pickupForm.relationship.trim(),
        phone: pickupForm.phone.trim(),
        is_emergency_contact: pickupForm.is_emergency_contact,
      });
      if (e) throw e;
    },
    onSuccess: async () => {
      toast.success("Authorized pickup person added.");
      setShowNewPickup(false);
      setPickupForm({ student_id: "", full_name: "", relationship: "Guardian", phone: "", is_emergency_contact: true });
      await queryClient.invalidateQueries({ queryKey: ["preschool-operations", activeSchool?.id] });
    },
    onError: (e: Error) => toast.error(e.message),
  });

  if (!ready) return <AppShell title="Operations & Safety"><div className="surface-panel h-40 animate-pulse" /></AppShell>;
  if (error) return <AppShell title="Operations & Safety"><Panel title="Access unavailable">{error}</Panel></AppShell>;
  if (!activeSchool) return <AppShell title="Operations & Safety"><Panel title="No school selected">Select a centre first.</Panel></AppShell>;

  const incidents = query.data?.incidents ?? [];
  const pickups = query.data?.pickups ?? [];
  const students = query.data?.students ?? [];
  const stuMap = new Map(students.map((s) => [s.id, s.full_name]));

  return (
    <AppShell
      title="Operations & Safety"
      subtitle={`${activeSchool.name} · Incidents, first aid & authorized pickups`}
      actions={isWritable ? (
        <div className="flex flex-wrap gap-2">
          <Button size="sm" variant="outline" onClick={() => setShowNewPickup(true)}><Plus className="mr-1 h-4 w-4" />Authorized pickup</Button>
          <Button size="sm" onClick={() => setShowNewInc(true)}><Plus className="mr-1 h-4 w-4" />Log incident</Button>
        </div>
      ) : undefined}
    >
      <div className="space-y-6">
        <PrincipalBreadcrumb items={[{ label: "Operations & Safety" }]} />
        {!isWritable && <ReadOnlyBanner visible />}
        {query.error && <div role="alert" className="surface-panel p-4 text-sm text-destructive">{query.error.message}</div>}

        <StatGrid items={[
          ["Open Incidents", String(incidents.filter((i) => i.status !== "resolved").length)],
          ["Resolved Incidents", String(incidents.filter((i) => i.status === "resolved").length)],
          ["Authorized Pickups", String(pickups.filter((p) => p.is_active).length)],
          ["Emergency Contacts", String(pickups.filter((p) => p.is_emergency_contact).length)],
        ]} />

        <div className="flex gap-2">
          <Button size="sm" variant={tab === "incidents" ? "default" : "outline"} onClick={() => setTab("incidents")}>Safety & Incidents</Button>
          <Button size="sm" variant={tab === "pickups" ? "default" : "outline"} onClick={() => setTab("pickups")}>Authorized Pickups</Button>
        </div>

        {tab === "incidents" ? (
          <Panel title="Incident & injury reports" subtitle="Internal safety notes are restricted to school leadership and assigned teachers.">
            {query.isPending ? <p className="text-sm text-muted-foreground">Loading…</p> : incidents.length === 0 ? (
              <div className="py-10 text-center text-sm text-muted-foreground">
                <ShieldAlert className="mx-auto mb-2 h-7 w-7 opacity-50" />
                No safety incidents logged.
              </div>
            ) : (
              <div className="divide-y divide-border">
                {incidents.map((inc) => (
                  <div key={inc.id} className="space-y-2 py-4 text-sm">
                    <div className="flex flex-wrap items-start justify-between gap-3">
                      <div>
                        <p className="font-medium">{inc.title} {inc.student_id ? `· ${stuMap.get(inc.student_id) ?? "Child"}` : ""}</p>
                        <p className="text-xs text-muted-foreground">{new Date(inc.occurred_at).toLocaleString("en-IN")} · Severity: {inc.severity}</p>
                      </div>
                      <div className="flex items-center gap-2">
                        <Pill tone={inc.status === "resolved" ? "navy" : inc.severity === "serious" ? "red" : "muted"}>{inc.status}</Pill>
                        {isWritable && inc.status !== "resolved" && (
                          <Button size="sm" variant="outline" onClick={() => resolveIncMut.mutate(inc.id)}>Resolve</Button>
                        )}
                      </div>
                    </div>
                    <p className="text-xs text-muted-foreground">{inc.description}</p>
                    {inc.first_aid_given && <p className="text-xs">First aid: {inc.first_aid_given}</p>}
                  </div>
                ))}
              </div>
            )}
          </Panel>
        ) : (
          <Panel title="Authorized pickup persons">
            {query.isPending ? <p className="text-sm text-muted-foreground">Loading…</p> : pickups.length === 0 ? (
              <p className="py-8 text-center text-sm text-muted-foreground">No authorized pickup persons added yet.</p>
            ) : (
              <div className="divide-y divide-border">
                {pickups.map((p) => (
                  <div key={p.id} className="flex flex-wrap items-center justify-between gap-3 py-3 text-sm">
                    <div>
                      <p className="font-medium">{p.full_name} ({p.relationship})</p>
                      <p className="text-xs text-muted-foreground">Child: {stuMap.get(p.student_id) ?? "Child"} · {p.phone}</p>
                    </div>
                    <div className="flex gap-2">
                      {p.is_emergency_contact && <Pill tone="navy">Emergency Contact</Pill>}
                      <Pill tone={p.is_active ? "navy" : "muted"}>{p.is_active ? "Active" : "Inactive"}</Pill>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </Panel>
        )}
      </div>

      <Dialog open={showNewInc} onOpenChange={setShowNewInc}>
        <DialogContent>
          <DialogHeader><DialogTitle>Log safety incident</DialogTitle></DialogHeader>
          <div className="grid gap-3">
            <div className="space-y-1"><Label>Child (optional)</Label>
              <select value={incForm.student_id} onChange={(e) => setIncForm({ ...incForm, student_id: e.target.value })} className="h-10 w-full rounded-md border border-input bg-background px-3 text-sm">
                <option value="">General / Facility</option>
                {students.map((s) => <option key={s.id} value={s.id}>{s.full_name}</option>)}
              </select>
            </div>
            <div className="space-y-1"><Label>Severity</Label>
              <select value={incForm.severity} onChange={(e) => setIncForm({ ...incForm, severity: e.target.value })} className="h-10 w-full rounded-md border border-input bg-background px-3 text-sm">
                <option value="minor">Minor</option><option value="moderate">Moderate</option><option value="serious">Serious</option>
              </select>
            </div>
            <div className="space-y-1"><Label>Title</Label><Input value={incForm.title} onChange={(e) => setIncForm({ ...incForm, title: e.target.value })} /></div>
            <div className="space-y-1"><Label>Description</Label><Textarea rows={3} value={incForm.description} onChange={(e) => setIncForm({ ...incForm, description: e.target.value })} /></div>
            <div className="space-y-1"><Label>First aid given</Label><Input value={incForm.first_aid_given} onChange={(e) => setIncForm({ ...incForm, first_aid_given: e.target.value })} /></div>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setShowNewInc(false)}>Cancel</Button>
            <Button disabled={createIncMut.isPending || !incForm.title.trim() || !incForm.description.trim()} onClick={() => createIncMut.mutate()}>Log incident</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <Dialog open={showNewPickup} onOpenChange={setShowNewPickup}>
        <DialogContent>
          <DialogHeader><DialogTitle>Add authorized pickup person</DialogTitle></DialogHeader>
          <div className="grid gap-3">
            <div className="space-y-1"><Label>Child</Label>
              <select value={pickupForm.student_id} onChange={(e) => setPickupForm({ ...pickupForm, student_id: e.target.value })} className="h-10 w-full rounded-md border border-input bg-background px-3 text-sm">
                <option value="">Select child</option>
                {students.map((s) => <option key={s.id} value={s.id}>{s.full_name}</option>)}
              </select>
            </div>
            <div className="space-y-1"><Label>Full name</Label><Input value={pickupForm.full_name} onChange={(e) => setPickupForm({ ...pickupForm, full_name: e.target.value })} /></div>
            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-1"><Label>Relationship</Label><Input value={pickupForm.relationship} onChange={(e) => setPickupForm({ ...pickupForm, relationship: e.target.value })} /></div>
              <div className="space-y-1"><Label>Phone</Label><Input value={pickupForm.phone} onChange={(e) => setPickupForm({ ...pickupForm, phone: e.target.value })} /></div>
            </div>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setShowNewPickup(false)}>Cancel</Button>
            <Button disabled={createPickupMut.isPending || !pickupForm.student_id || !pickupForm.full_name.trim()} onClick={() => createPickupMut.mutate()}>Save</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </AppShell>
  );
}
