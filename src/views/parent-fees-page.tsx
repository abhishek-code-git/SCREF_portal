"use client";

import { useQuery } from "@tanstack/react-query";
import { IndianRupee } from "lucide-react";
import { AppShell } from "@/components/app-shell";
import { Panel, Pill, StatGrid } from "@/components/kit";
import { ParentChildBar } from "@/components/parent-child-bar";
import { useParentChildren } from "@/hooks/use-parent-children";
import { useSchoolContext } from "@/hooks/use-school";
import { supabase } from "@/integrations/supabase/client";

type FeeInvoice = {
  id: string;
  title: string;
  amount_inr: number;
  due_date: string;
  status: string;
  paid_at: string | null;
  payment_mode: string;
  receipt_no: string;
};

const inr = (v: number) => `₹${Number(v || 0).toLocaleString("en-IN")}`;

export function ParentFeesPage() {
  const { activeRole, ready, error } = useSchoolContext();
  const { children, activeChild, setActiveChildId, isLoading, error: childErr } = useParentChildren();

  const query = useQuery<FeeInvoice[], Error>({
    queryKey: ["parent-fee-invoices", activeChild?.id],
    enabled: !!activeChild,
    queryFn: async () => {
      const { data, error: e } = await supabase
        .from("fee_invoices")
        .select("id,title,amount_inr,due_date,status,paid_at,payment_mode,receipt_no")
        .eq("student_id", activeChild!.id)
        .order("due_date", { ascending: false })
        .limit(100);
      if (e) throw e;
      return (data ?? []) as FeeInvoice[];
    },
  });

  if (!ready || isLoading) return <AppShell title="Fees & Invoices"><div className="surface-panel h-40 animate-pulse" /></AppShell>;
  if (error || childErr) return <AppShell title="Fees & Invoices"><Panel title="Access unavailable">{error ?? childErr}</Panel></AppShell>;
  if (activeRole !== "parent") return <AppShell title="Fees & Invoices"><Panel title="Parent account required">Select your parent membership.</Panel></AppShell>;
  if (!activeChild) return <AppShell title="Fees & Invoices"><Panel title="No linked children">Ask your school administrator to link your child.</Panel></AppShell>;

  const invoices = query.data ?? [];
  const due = invoices.filter((i) => i.status === "pending" || i.status === "overdue");
  const paid = invoices.filter((i) => i.status === "paid");
  const dueSum = due.reduce((s, i) => s + Number(i.amount_inr || 0), 0);
  const paidSum = paid.reduce((s, i) => s + Number(i.amount_inr || 0), 0);

  return (
    <AppShell title="Fees & Invoices" subtitle="Verified school fee invoices and payment receipts (read-only)">
      <div className="space-y-6">
        <ParentChildBar childrenList={children} activeChild={activeChild} onSelect={setActiveChildId} />

        <div role="status" className="rounded-lg border border-border bg-surface px-4 py-3 text-xs text-muted-foreground">
          Online card/UPI checkout is not enabled in this portal yet. Payments made at the school office or via bank transfer are recorded and receipted by the school finance team.
        </div>

        <StatGrid items={[
          ["Outstanding Balance", inr(dueSum), `${due.length} invoice(s) due`],
          ["Total Paid", inr(paidSum), `${paid.length} receipt(s)`],
          ["Total Invoices", String(invoices.length), activeChild.full_name],
        ]} />

        <Panel title="Fee Invoices & Receipts">
          {query.isPending ? (
            <p className="text-sm text-muted-foreground">Loading invoices…</p>
          ) : invoices.length === 0 ? (
            <div className="py-10 text-center text-sm text-muted-foreground">
              <IndianRupee className="mx-auto mb-2 h-7 w-7 opacity-50" />
              No fee invoices have been issued for {activeChild.full_name}.
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full min-w-[560px] text-sm">
                <thead className="border-b border-border text-left text-xs uppercase tracking-wider text-muted-foreground">
                  <tr>
                    <th className="px-3 py-2 font-medium">Invoice</th>
                    <th className="px-3 py-2 font-medium">Amount</th>
                    <th className="px-3 py-2 font-medium">Due Date</th>
                    <th className="px-3 py-2 font-medium">Status</th>
                    <th className="px-3 py-2 font-medium">Receipt / Mode</th>
                  </tr>
                </thead>
                <tbody>
                  {invoices.map((inv) => (
                    <tr key={inv.id} className="border-b border-border last:border-0">
                      <td className="px-3 py-2.5 font-medium">{inv.title}</td>
                      <td className="px-3 py-2.5 tabular-nums">{inr(inv.amount_inr)}</td>
                      <td className="px-3 py-2.5 text-muted-foreground">{inv.due_date}</td>
                      <td className="px-3 py-2.5">
                        <Pill tone={inv.status === "paid" ? "navy" : inv.status === "overdue" ? "red" : "muted"}>{inv.status}</Pill>
                      </td>
                      <td className="px-3 py-2.5 text-xs text-muted-foreground">
                        {inv.status === "paid"
                          ? `${inv.receipt_no || "Receipt recorded"}${inv.payment_mode ? ` · ${inv.payment_mode}` : ""}`
                          : "Payable at school office"}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </Panel>
      </div>
    </AppShell>
  );
}
