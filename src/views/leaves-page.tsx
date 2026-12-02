"use client";

import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { CalendarOff, Plus } from "lucide-react";
import { toast } from "sonner";
import { AppShell } from "@/components/app-shell";
import { Panel, Pill, ReadOnlyBanner, StatGrid } from "@/components/kit";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { LEADERSHIP, useSchoolContext, useSchoolWritable } from "@/hooks/use-school";
import { supabase } from "@/integrations/supabase/client";

type LeaveRow = {
  id: string;
  applicant_user_id: string;
  applicant_type: string;
  leave_type: string;
  start_date: string;
  end_date: string;
  reason: string;
  status: string;
  review_note: string;
  created_at: string;
};

export function LeavesPage() {
  const { user, activeSchool, activeRole, ready, error } = useSchoolContext();
  const { isWritable } = useSchoolWritable(activeSchool?.id);
  const queryClient = useQueryClient();
  const isLeader = !!activeRole && LEADERSHIP.includes(activeRole);
  const [showNew, setShowNew] = useState(false);
  const [form, setForm] = useState({ leave_type: "Casual", start_date: new Date().toISOString().slice(0, 10), end_date: new Date().toISOString().slice(0, 10), reason: "" });

  const leavesQuery = useQuery<LeaveRow[], Error>({
    queryKey: ["leave-requests", activeSchool?.id, user?.id],
    enabled: !!activeSchool && !!user,
    queryFn: async () => {
      const { data, error: e } = await supabase
        .from("leave_requests")
        .select("id,applicant_user_id,applicant_type,leave_type,start_date,end_date,reason,status,review_note,created_at")
        .eq("school_id", activeSchool!.id)
        .order("created_at", { ascending: false })
        .limit(100);
      if (e) throw e;
      return (data ?? []) as LeaveRow[];
    },
  });

  const submitMut = useMutation({
    mutationFn: async () => {
      const applicantType = activeRole === "student" || activeRole === "parent" ? "student" : "staff";
      const { error: e } = await supabase.from("leave_requests").insert({
        school_id: activeSchool!.id,
        applicant_type: applicantType,
        leave_type: form.leave_type,
        start_date: form.start_date,
        end_date: form.end_date,
        reason: form.reason.trim(),
      });
      if (e) throw e;
    },
    onSuccess: async () => {
      toast.success("Leave request submitted.");
      setShowNew(false);
      setForm({ leave_type: "Casual", start_date: new Date().toISOString().slice(0, 10), end_date: new Date().toISOString().slice(0, 10), reason: "" });
      await queryClient.invalidateQueries({ queryKey: ["leave-requests", activeSchool?.id, user?.id] });
    },
    onError: (e: Error) => toast.error(e.message),
  });

  const decideMut = useMutation({
    mutationFn: async ({ id, status }: { id: string; status: "approved" | "rejected" | "cancelled" }) => {
      const { error: e } = await supabase
        .from("leave_requests")
        .update({ status, reviewed_by: user?.id ?? null, reviewed_at: new Date().toISOString() })
        .eq("id", id);
      if (e) throw e;
    },
    onSuccess: async (_d, vars) => {
      toast.success(`Leave ${vars.status}.`);
      await queryClient.invalidateQueries({ queryKey: ["leave-requests", activeSchool?.id, user?.id] });
    },
    onError: (e: Error) => toast.error(e.message),
  });

  if (!ready) return <AppShell title="Leave Management"><div className="surface-panel h-40 animate-pulse" /></AppShell>;
  if (error) return <AppShell title="Leave Management"><Panel title="Access unavailable">{error}</Panel></AppShell>;
  if (!activeSchool) return <AppShell title="Leave Management"><Panel title="No school selected">Select a school workspace.</Panel></AppShell>;

  const leaves = leavesQuery.data ?? [];
  const pending = leaves.filter((l) => l.status === "pending").length;
  const approved = leaves.filter((l) => l.status === "approved").length;

  return (
    <AppShell
      title="Leave Management"
      subtitle={`${activeSchool.name} · Staff & student leave requests`}
      actions={isWritable ? <Button size="sm" onClick={() => setShowNew(true)}><Plus className="mr-1 h-4 w-4" />Apply for leave</Button> : undefined}
    >
      <div className="space-y-6">
        {!isWritable && <ReadOnlyBanner visible />}
        <StatGrid items={[
          ["Total Requests", String(leaves.length)],
          ["Pending Review", String(pending)],
          ["Approved", String(approved)],
          ["Rejected / Cancelled", String(leaves.filter((l) => l.status === "rejected" || l.status === "cancelled").length)],
        ]} />

        <Panel title="Leave applications">
          {leavesQuery.isPending ? <p className="text-sm text-muted-foreground">Loading leave requests…</p> : leaves.length === 0 ? (
            <div className="py-10 text-center text-sm text-muted-foreground">
              <CalendarOff className="mx-auto mb-2 h-7 w-7 opacity-50" />
              No leave applications yet.
            </div>
          ) : (
            <div className="divide-y divide-border">
              {leaves.map((l) => (
                <div key={l.id} className="flex flex-wrap items-center justify-between gap-3 py-3 text-sm">
                  <div>
                    <p className="font-medium capitalize">{l.leave_type} · {l.applicant_type}</p>
                    <p className="text-xs text-muted-foreground">{l.start_date} to {l.end_date} · {l.reason}</p>
                  </div>
                  <div className="flex flex-wrap items-center gap-2">
                    <Pill tone={l.status === "approved" ? "navy" : l.status === "rejected" ? "red" : "muted"}>{l.status}</Pill>
                    {isWritable && l.status === "pending" && isLeader && (
                      <>
                        <Button size="sm" variant="outline" disabled={decideMut.isPending} onClick={() => decideMut.mutate({ id: l.id, status: "approved" })}>Approve</Button>
                        <Button size="sm" variant="outline" disabled={decideMut.isPending} onClick={() => decideMut.mutate({ id: l.id, status: "rejected" })}>Reject</Button>
                      </>
                    )}
                    {isWritable && l.status === "pending" && l.applicant_user_id === user?.id && !isLeader && (
                      <Button size="sm" variant="ghost" disabled={decideMut.isPending} onClick={() => decideMut.mutate({ id: l.id, status: "cancelled" })}>Cancel</Button>
                    )}
                  </div>
                </div>
              ))}
            </div>
          )}
        </Panel>
      </div>

      <Dialog open={showNew} onOpenChange={setShowNew}>
        <DialogContent>
          <DialogHeader><DialogTitle>Apply for leave</DialogTitle></DialogHeader>
          <div className="grid gap-3">
            <div className="space-y-1"><Label>Leave type</Label>
              <select value={form.leave_type} onChange={(e) => setForm({ ...form, leave_type: e.target.value })} className="h-10 w-full rounded-md border border-input bg-background px-3 text-sm">
                <option>Casual</option><option>Sick</option><option>Earned</option><option>Other</option>
              </select>
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-1"><Label>Start date</Label><Input type="date" value={form.start_date} onChange={(e) => setForm({ ...form, start_date: e.target.value })} /></div>
              <div className="space-y-1"><Label>End date</Label><Input type="date" value={form.end_date} onChange={(e) => setForm({ ...form, end_date: e.target.value })} /></div>
            </div>
            <div className="space-y-1"><Label>Reason</Label><Textarea rows={3} value={form.reason} onChange={(e) => setForm({ ...form, reason: e.target.value })} /></div>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setShowNew(false)}>Cancel</Button>
            <Button disabled={submitMut.isPending || !form.reason.trim() || form.end_date < form.start_date} onClick={() => submitMut.mutate()}>Submit</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </AppShell>
  );
}
