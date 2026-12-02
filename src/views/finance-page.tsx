"use client";

import { useMemo, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { CheckCircle2, Download, IndianRupee, Plus } from "lucide-react";
import { toast } from "sonner";
import { AppShell } from "@/components/app-shell";
import { Panel, Pill, ReadOnlyBanner, StatGrid } from "@/components/kit";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { useSchoolContext, useSchoolWritable } from "@/hooks/use-school";
import { supabase } from "@/integrations/supabase/client";
import { downloadCsv } from "@/lib/csv";

type FeeStructure = { id: string; name: string; category: string; amount_inr: number; frequency: string; academic_year: string };
type FeeInvoice = { id: string; student_id: string; title: string; amount_inr: number; due_date: string; status: string; paid_at: string | null; payment_mode: string; receipt_no: string };
type StudentMin = { id: string; full_name: string; admission_no: string | null };

const inr = (v: number) => `₹${Number(v).toLocaleString("en-IN")}`;

export function FinancePage() {
  const { activeSchool, activeRole, ready, error } = useSchoolContext();
  const { isWritable } = useSchoolWritable(activeSchool?.id);
  const queryClient = useQueryClient();
  const canWrite = isWritable && ["central_super_admin", "central_ops_admin", "franchise_owner", "school_principal", "accountant"].includes(activeRole ?? "");

  const [tab, setTab] = useState<"invoices" | "structures">("invoices");
  const [statusFilter, setStatusFilter] = useState("all");
  const [search, setSearch] = useState("");
  const [showNewInv, setShowNewInv] = useState(false);
  const [showNewStruct, setShowNewStruct] = useState(false);
  const [invForm, setInvForm] = useState({ student_id: "", title: "", amount_inr: "", due_date: new Date().toISOString().slice(0, 10) });
  const [structForm, setStructForm] = useState({ name: "", category: "Tuition", amount_inr: "", frequency: "quarterly" });

  const structuresQuery = useQuery<FeeStructure[], Error>({
    queryKey: ["fee-structures", activeSchool?.id],
    enabled: !!activeSchool,
    queryFn: async () => {
      const { data, error: e } = await supabase.from("fee_structures").select("id,name,category,amount_inr,frequency,academic_year").eq("school_id", activeSchool!.id).order("created_at", { ascending: false });
      if (e) throw e;
      return (data ?? []) as FeeStructure[];
    },
  });

  const invoicesQuery = useQuery<FeeInvoice[], Error>({
    queryKey: ["fee-invoices", activeSchool?.id],
    enabled: !!activeSchool,
    queryFn: async () => {
      const { data, error: e } = await supabase.from("fee_invoices").select("id,student_id,title,amount_inr,due_date,status,paid_at,payment_mode,receipt_no").eq("school_id", activeSchool!.id).order("due_date", { ascending: false }).limit(200);
      if (e) throw e;
      return (data ?? []) as FeeInvoice[];
    },
  });

  const studentsQuery = useQuery<StudentMin[], Error>({
    queryKey: ["finance-students", activeSchool?.id],
    enabled: !!activeSchool,
    queryFn: async () => {
      const { data, error: e } = await supabase.from("students").select("id,full_name,admission_no").eq("school_id", activeSchool!.id).eq("status", "active").order("full_name").limit(500);
      if (e) throw e;
      return (data ?? []) as StudentMin[];
    },
  });

  const studentMap = useMemo(() => new Map((studentsQuery.data ?? []).map((s) => [s.id, s])), [studentsQuery.data]);
  const invoices = useMemo(() => invoicesQuery.data ?? [], [invoicesQuery.data]);
  const structures = useMemo(() => structuresQuery.data ?? [], [structuresQuery.data]);

  const totals = useMemo(() => {
    const collected = invoices.filter((i) => i.status === "paid").reduce((s, i) => s + Number(i.amount_inr), 0);
    const pending = invoices.filter((i) => i.status === "pending").reduce((s, i) => s + Number(i.amount_inr), 0);
    const overdue = invoices.filter((i) => i.status === "overdue").reduce((s, i) => s + Number(i.amount_inr), 0);
    return { collected, pending, overdue, count: invoices.length };
  }, [invoices]);

  const filteredInvoices = useMemo(() => invoices.filter((inv) => {
    if (statusFilter !== "all" && inv.status !== statusFilter) return false;
    const stu = studentMap.get(inv.student_id);
    return !search || `${inv.title} ${inv.receipt_no} ${stu?.full_name ?? ""} ${stu?.admission_no ?? ""}`.toLowerCase().includes(search.toLowerCase());
  }), [invoices, statusFilter, search, studentMap]);

  const createInvMut = useMutation({
    mutationFn: async () => {
      const { error: e } = await supabase.from("fee_invoices").insert({
        school_id: activeSchool!.id,
        student_id: invForm.student_id,
        title: invForm.title.trim(),
        amount_inr: Number(invForm.amount_inr),
        due_date: invForm.due_date,
      });
      if (e) throw e;
    },
    onSuccess: async () => {
      toast.success("Fee invoice created.");
      setShowNewInv(false);
      setInvForm({ student_id: "", title: "", amount_inr: "", due_date: new Date().toISOString().slice(0, 10) });
      await queryClient.invalidateQueries({ queryKey: ["fee-invoices", activeSchool?.id] });
    },
    onError: (e: Error) => toast.error(e.message),
  });

  const createStructMut = useMutation({
    mutationFn: async () => {
      const { error: e } = await supabase.from("fee_structures").insert({
        school_id: activeSchool!.id,
        name: structForm.name.trim(),
        category: structForm.category.trim() || "Tuition",
        amount_inr: Number(structForm.amount_inr),
        frequency: structForm.frequency,
        academic_year: activeSchool!.academic_year,
      });
      if (e) throw e;
    },
    onSuccess: async () => {
      toast.success("Fee structure saved.");
      setShowNewStruct(false);
      setStructForm({ name: "", category: "Tuition", amount_inr: "", frequency: "quarterly" });
      await queryClient.invalidateQueries({ queryKey: ["fee-structures", activeSchool?.id] });
    },
    onError: (e: Error) => toast.error(e.message),
  });

  const markPaidMut = useMutation({
    mutationFn: async (invoiceId: string) => {
      const { error: e } = await supabase.rpc("mark_fee_invoice_paid", { _invoice_id: invoiceId, _payment_mode: "UPI / Bank" });
      if (e) throw e;
    },
    onSuccess: async () => {
      toast.success("Payment recorded and receipt generated.");
      await queryClient.invalidateQueries({ queryKey: ["fee-invoices", activeSchool?.id] });
    },
    onError: (e: Error) => toast.error(e.message),
  });

  if (!ready) return <AppShell title="Finance"><div className="surface-panel h-40 animate-pulse" /></AppShell>;
  if (error) return <AppShell title="Finance"><Panel title="Access unavailable">{error}</Panel></AppShell>;
  if (!activeSchool) return <AppShell title="Finance"><Panel title="No school selected">Select a school workspace to manage fees and invoices.</Panel></AppShell>;

  const loading = invoicesQuery.isPending || structuresQuery.isPending;

  return (
    <AppShell
      title="Fees & Finance"
      subtitle={`${activeSchool.name} · Fee structures, invoices & receipts`}
      actions={canWrite ? (
        <div className="flex flex-wrap gap-2">
          <Button size="sm" variant="outline" onClick={() => setShowNewStruct(true)}><Plus className="mr-1 h-4 w-4" />Fee structure</Button>
          <Button size="sm" onClick={() => setShowNewInv(true)}><Plus className="mr-1 h-4 w-4" />New invoice</Button>
        </div>
      ) : undefined}
    >
      <div className="space-y-6">
        {!isWritable && <ReadOnlyBanner visible />}
        {(invoicesQuery.error || structuresQuery.error) && (
          <div role="alert" className="surface-panel p-4 text-sm text-destructive">
            {invoicesQuery.error?.message ?? structuresQuery.error?.message}
          </div>
        )}

        <StatGrid items={[
          ["Total Collected", loading ? "—" : inr(totals.collected)],
          ["Pending Fees", loading ? "—" : inr(totals.pending)],
          ["Overdue", loading ? "—" : inr(totals.overdue)],
          ["Invoices", loading ? "—" : String(totals.count)],
        ]} />

        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex gap-2">
            <Button size="sm" variant={tab === "invoices" ? "default" : "outline"} onClick={() => setTab("invoices")}>Invoices</Button>
            <Button size="sm" variant={tab === "structures" ? "default" : "outline"} onClick={() => setTab("structures")}>Fee Structures</Button>
          </div>
          {tab === "invoices" && (
            <Button
              size="sm"
              variant="outline"
              disabled={filteredInvoices.length === 0}
              onClick={() => downloadCsv(
                "fee-invoices.csv",
                ["Student", "Title", "Amount (INR)", "Due Date", "Status", "Receipt No"],
                filteredInvoices.map((i) => [studentMap.get(i.student_id)?.full_name ?? i.student_id, i.title, i.amount_inr, i.due_date, i.status, i.receipt_no]),
              )}
            >
              <Download className="mr-1 h-4 w-4" />Export CSV
            </Button>
          )}
        </div>

        {tab === "invoices" ? (
          <Panel>
            <div className="mb-4 flex flex-wrap gap-3">
              <Input placeholder="Search student, receipt, or fee title…" value={search} onChange={(e) => setSearch(e.target.value)} className="sm:max-w-sm" />
              <select value={statusFilter} onChange={(e) => setStatusFilter(e.target.value)} className="h-9 rounded-md border border-input bg-background px-3 text-sm">
                <option value="all">All statuses</option>
                <option value="pending">Pending</option>
                <option value="paid">Paid</option>
                <option value="overdue">Overdue</option>
                <option value="waived">Waived</option>
              </select>
            </div>
            {loading ? <p className="text-sm text-muted-foreground">Loading invoices…</p> : filteredInvoices.length === 0 ? (
              <div className="py-10 text-center text-sm text-muted-foreground">
                <IndianRupee className="mx-auto mb-2 h-7 w-7 opacity-50" />
                No fee invoices found.
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full min-w-[680px] text-sm">
                  <thead className="bg-surface text-left text-xs uppercase tracking-wider text-muted-foreground">
                    <tr><th className="px-4 py-3">Student</th><th className="px-4 py-3">Fee</th><th className="px-4 py-3">Amount</th><th className="px-4 py-3">Due</th><th className="px-4 py-3">Status</th><th className="px-4 py-3">Receipt</th><th className="px-4 py-3" /></tr>
                  </thead>
                  <tbody>
                    {filteredInvoices.map((inv) => {
                      const stu = studentMap.get(inv.student_id);
                      return (
                        <tr key={inv.id} className="border-t border-border">
                          <td className="px-4 py-3 font-medium">{stu?.full_name ?? "Student"}</td>
                          <td className="px-4 py-3">{inv.title}</td>
                          <td className="px-4 py-3 tabular-nums">{inr(inv.amount_inr)}</td>
                          <td className="px-4 py-3">{inv.due_date}</td>
                          <td className="px-4 py-3"><Pill tone={inv.status === "paid" ? "navy" : inv.status === "overdue" ? "red" : "muted"}>{inv.status}</Pill></td>
                          <td className="px-4 py-3 text-xs text-muted-foreground">{inv.receipt_no || "—"}</td>
                          <td className="px-4 py-3">
                            {canWrite && inv.status !== "paid" && inv.status !== "waived" && (
                              <Button size="sm" variant="outline" disabled={markPaidMut.isPending} onClick={() => markPaidMut.mutate(inv.id)}>
                                <CheckCircle2 className="mr-1 h-3.5 w-3.5" />Mark paid
                              </Button>
                            )}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </Panel>
        ) : (
          <Panel title="Fee structures">
            {loading ? <p className="text-sm text-muted-foreground">Loading structures…</p> : structures.length === 0 ? (
              <p className="py-8 text-center text-sm text-muted-foreground">No fee structures configured yet.</p>
            ) : (
              <div className="divide-y divide-border">
                {structures.map((s) => (
                  <div key={s.id} className="flex flex-wrap items-center justify-between gap-3 py-3 text-sm">
                    <div>
                      <p className="font-medium">{s.name}</p>
                      <p className="text-xs text-muted-foreground">{s.category} · {s.frequency} · {s.academic_year}</p>
                    </div>
                    <span className="font-semibold tabular-nums">{inr(s.amount_inr)}</span>
                  </div>
                ))}
              </div>
            )}
          </Panel>
        )}
      </div>

      <Dialog open={showNewInv} onOpenChange={setShowNewInv}>
        <DialogContent>
          <DialogHeader><DialogTitle>Create fee invoice</DialogTitle></DialogHeader>
          <div className="grid gap-3">
            <div className="space-y-1"><Label>Student</Label>
              <select value={invForm.student_id} onChange={(e) => setInvForm({ ...invForm, student_id: e.target.value })} className="h-10 w-full rounded-md border border-input bg-background px-3 text-sm">
                <option value="">Select student</option>
                {(studentsQuery.data ?? []).map((s) => <option key={s.id} value={s.id}>{s.full_name} {s.admission_no ? `(${s.admission_no})` : ""}</option>)}
              </select>
            </div>
            <div className="space-y-1"><Label>Title</Label><Input value={invForm.title} onChange={(e) => setInvForm({ ...invForm, title: e.target.value })} placeholder="e.g. Tuition Fee Q1" /></div>
            <div className="space-y-1"><Label>Amount (INR)</Label><Input type="number" min="0" value={invForm.amount_inr} onChange={(e) => setInvForm({ ...invForm, amount_inr: e.target.value })} /></div>
            <div className="space-y-1"><Label>Due date</Label><Input type="date" value={invForm.due_date} onChange={(e) => setInvForm({ ...invForm, due_date: e.target.value })} /></div>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setShowNewInv(false)}>Cancel</Button>
            <Button disabled={createInvMut.isPending || !invForm.student_id || !invForm.title.trim() || !invForm.amount_inr} onClick={() => createInvMut.mutate()}>Create</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <Dialog open={showNewStruct} onOpenChange={setShowNewStruct}>
        <DialogContent>
          <DialogHeader><DialogTitle>Add fee structure</DialogTitle></DialogHeader>
          <div className="grid gap-3">
            <div className="space-y-1"><Label>Name</Label><Input value={structForm.name} onChange={(e) => setStructForm({ ...structForm, name: e.target.value })} placeholder="e.g. Annual Tuition" /></div>
            <div className="space-y-1"><Label>Category</Label><Input value={structForm.category} onChange={(e) => setStructForm({ ...structForm, category: e.target.value })} /></div>
            <div className="space-y-1"><Label>Amount (INR)</Label><Input type="number" min="0" value={structForm.amount_inr} onChange={(e) => setStructForm({ ...structForm, amount_inr: e.target.value })} /></div>
            <div className="space-y-1"><Label>Frequency</Label>
              <select value={structForm.frequency} onChange={(e) => setStructForm({ ...structForm, frequency: e.target.value })} className="h-10 w-full rounded-md border border-input bg-background px-3 text-sm">
                <option value="monthly">Monthly</option>
                <option value="quarterly">Quarterly</option>
                <option value="annual">Annual</option>
                <option value="one_time">One time</option>
              </select>
            </div>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setShowNewStruct(false)}>Cancel</Button>
            <Button disabled={createStructMut.isPending || !structForm.name.trim() || !structForm.amount_inr} onClick={() => createStructMut.mutate()}>Save</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </AppShell>
  );
}
