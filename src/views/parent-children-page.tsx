"use client";

import { useState } from "react";
import { useMutation, useQuery } from "@tanstack/react-query";
import { PenLine, ShieldCheck } from "lucide-react";
import { toast } from "sonner";
import { AppShell } from "@/components/app-shell";
import { Field, Panel, Pill } from "@/components/kit";
import { ParentChildBar } from "@/components/parent-child-bar";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { formatChildAge, useParentChildren } from "@/hooks/use-parent-children";
import { useSchoolContext } from "@/hooks/use-school";
import { supabase } from "@/integrations/supabase/client";

type PickupRow = { id: string; full_name: string; relationship: string; phone: string; id_type: string; id_last4: string; is_emergency_contact: boolean; is_active: boolean };

export function ParentChildrenPage() {
  const { user, activeRole, ready, error } = useSchoolContext();
  const { children, activeChild, setActiveChildId, isLoading, error: childErr } = useParentChildren();
  const [showRequest, setShowRequest] = useState(false);
  const [reqSubject, setReqSubject] = useState("Profile / Pickup Update Request");
  const [reqMessage, setReqMessage] = useState("");

  const pickupsQuery = useQuery<PickupRow[], Error>({
    queryKey: ["parent-child-pickups", activeChild?.id],
    enabled: !!activeChild,
    queryFn: async () => {
      const { data, error: e } = await supabase
        .from("authorized_pickups")
        .select("id,full_name,relationship,phone,id_type,id_last4,is_emergency_contact,is_active")
        .eq("student_id", activeChild!.id)
        .eq("is_active", true)
        .order("full_name");
      if (e) throw e;
      return (data ?? []) as PickupRow[];
    },
  });

  const submitCorrection = useMutation({
    mutationFn: async () => {
      if (!activeChild || !user) return;
      const { error: e } = await supabase.from("parent_requests").insert({
        school_id: activeChild.school_id,
        student_id: activeChild.id,
        category: "Profile Correction",
        subject: reqSubject.trim(),
        message: reqMessage.trim(),
      });
      if (e) throw e;
    },
    onSuccess: () => {
      toast.success("Correction request sent to school office for review.");
      setShowRequest(false);
      setReqMessage("");
    },
    onError: (e: Error) => toast.error(e.message),
  });

  if (!ready || isLoading) return <AppShell title="My Children"><div className="surface-panel h-40 animate-pulse" /></AppShell>;
  if (error || childErr) return <AppShell title="My Children"><Panel title="Access unavailable">{error ?? childErr}</Panel></AppShell>;
  if (activeRole !== "parent") return <AppShell title="My Children"><Panel title="Parent account required">Select your parent membership.</Panel></AppShell>;
  if (!activeChild) return <AppShell title="My Children"><Panel title="No linked children">Ask your school administrator to link your child.</Panel></AppShell>;

  return (
    <AppShell
      title="My Children"
      subtitle="Official child profile, emergency contacts & authorized pickups"
      actions={
        <Button size="sm" variant="outline" onClick={() => setShowRequest(true)}>
          <PenLine className="mr-1.5 h-4 w-4" />Request Correction
        </Button>
      }
    >
      <div className="space-y-6">
        <ParentChildBar childrenList={children} activeChild={activeChild} onSelect={setActiveChildId} />

        <div className="grid gap-4 lg:grid-cols-2">
          <Panel title="Enrollment & Classroom Details">
            <div className="grid gap-4 sm:grid-cols-2">
              <Field label="Full Name" value={activeChild.full_name} />
              <Field label="Date of Birth / Age" value={activeChild.date_of_birth ? `${activeChild.date_of_birth} (${formatChildAge(activeChild.date_of_birth)})` : "Not recorded"} />
              <Field label="School" value={activeChild.school_name} />
              <Field label="Classroom" value={activeChild.class_name} />
              <Field label="Age Group" value={activeChild.age_group_name || "—"} />
              <Field label="Enrollment Status" value={activeChild.status} />
              <Field label="Assigned Teacher(s)" value={activeChild.teacher_names.length ? activeChild.teacher_names.join(", ") : "Not assigned yet"} />
              <Field label="Admission No. / Roll" value={`${activeChild.admission_no || "—"} / Roll ${activeChild.roll_no}`} />
            </div>
          </Panel>

          <Panel title="Health, Allergies & Emergency Contacts" subtitle="Sensitive care fields require school approval to change">
            <div className="grid gap-4 sm:grid-cols-2">
              <Field label="Allergies" value={activeChild.allergies || "None recorded"} />
              <Field label="Medical Care Notes" value={activeChild.medical_notes || "None recorded"} />
              <Field label="Emergency Contact" value={activeChild.emergency_contact_name || "Not recorded"} />
              <Field label="Emergency Phone" value={activeChild.emergency_contact_phone || "Not recorded"} />
              <Field label="Primary Parent / Guardian" value={activeChild.parent_name || activeChild.guardian_name || "—"} />
              <Field label="Guardian Phone" value={activeChild.parent_phone || activeChild.guardian_phone || "—"} />
            </div>
          </Panel>
        </div>

        <Panel title="Authorized Pickup Persons" subtitle="Only listed individuals may pick up your child from school">
          {pickupsQuery.isPending ? (
            <p className="text-sm text-muted-foreground">Loading authorized pickups…</p>
          ) : (pickupsQuery.data?.length ?? 0) === 0 ? (
            <p className="py-6 text-center text-sm text-muted-foreground">No additional authorized pickup contacts recorded. Use &ldquo;Request Correction&rdquo; to add one.</p>
          ) : (
            <div className="divide-y divide-border">
              {pickupsQuery.data!.map((p) => (
                <div key={p.id} className="flex flex-wrap items-center justify-between gap-3 py-3 text-sm">
                  <div className="flex items-center gap-2.5">
                    <ShieldCheck className="h-4 w-4 text-primary" />
                    <div>
                      <p className="font-medium">{p.full_name} · <span className="text-xs font-normal text-muted-foreground">{p.relationship}</span></p>
                      <p className="text-xs text-muted-foreground">{p.phone || "No phone"}{p.id_type ? ` · ${p.id_type}${p.id_last4 ? ` ••••${p.id_last4}` : ""}` : ""}</p>
                    </div>
                  </div>
                  {p.is_emergency_contact && <Pill tone="navy">Emergency Contact</Pill>}
                </div>
              ))}
            </div>
          )}
        </Panel>
      </div>

      <Dialog open={showRequest} onOpenChange={setShowRequest}>
        <DialogContent>
          <DialogHeader><DialogTitle>Request profile or pickup update</DialogTitle></DialogHeader>
          <div className="grid gap-3">
            <div className="space-y-1">
              <Label>Subject</Label>
              <Input value={reqSubject} onChange={(e) => setReqSubject(e.target.value)} />
            </div>
            <div className="space-y-1">
              <Label>Details to update</Label>
              <Textarea rows={4} placeholder="e.g., Please update emergency phone or add grandmother as authorized pickup…" value={reqMessage} onChange={(e) => setReqMessage(e.target.value)} />
            </div>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setShowRequest(false)}>Cancel</Button>
            <Button disabled={submitCorrection.isPending || !reqSubject.trim() || !reqMessage.trim()} onClick={() => submitCorrection.mutate()}>
              {submitCorrection.isPending ? "Sending…" : "Submit Request"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </AppShell>
  );
}
