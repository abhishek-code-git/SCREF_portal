"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { AppShell } from "@/components/app-shell";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { useSessionUser } from "@/hooks/use-session";
import { supabase } from "@/integrations/supabase/client";
import { INDIAN_STATES_AND_UTS } from "@/lib/indian-states";

type School = { id: string; name: string; code: string; city: string; state: string; address: string; academic_year: string; status: string; franchise_id: string | null; created_at: string };
type Franchise = { id: string; name: string; master_franchise_id: string };
type Master = { id: string; name: string };
type Metric = { school_id: string; student_count: number; teacher_count: number; principal_count: number; class_count: number };
const years = () => { const start = new Date().getFullYear(); return `${start}-${String((start + 1) % 100).padStart(2, "0")}`; };

export function AdminSchoolsPage() {
  const { user } = useSessionUser();
  const queryClient = useQueryClient();
  const [schools, setSchools] = useState<School[]>([]); const [metrics, setMetrics] = useState<Metric[]>([]); const [franchises, setFranchises] = useState<Franchise[]>([]); const [masters, setMasters] = useState<Master[]>([]);
  const [loading, setLoading] = useState(true); const [busy, setBusy] = useState(false); const [error, setError] = useState<string | null>(null); const [editing, setEditing] = useState<School | null>(null);
  const [search, setSearch] = useState(""); const [statusFilter, setStatusFilter] = useState("all"); const [masterFilter, setMasterFilter] = useState("all"); const [franchiseFilter, setFranchiseFilter] = useState("all"); const [yearFilter, setYearFilter] = useState("all"); const [page, setPage] = useState(0);
  const [form, setForm] = useState({ name: "", city: "", state: "", address: "", academic_year: years(), status: "onboarding", franchise_id: "" });
  const load = useCallback(async () => {
    setLoading(true);
    const [schoolResult, metricResult, franchiseResult, masterResult, settingResult] = await Promise.all([
      supabase.from("schools").select("id,name,code,city,state,address,academic_year,status,franchise_id,created_at").order("created_at", { ascending: false }),
      supabase.rpc("franchise_network_dashboard"),
      supabase.from("franchises").select("id,name,master_franchise_id").order("name"),
      supabase.from("master_franchises").select("id,name").order("name"),
      supabase.from("network_settings").select("setting_value").eq("setting_key", "default_academic_year").maybeSingle(),
    ]);
    const problem = schoolResult.error ?? metricResult.error ?? franchiseResult.error ?? masterResult.error ?? settingResult.error;
    if (problem) setError(problem.message); else {
      setSchools(schoolResult.data ?? []); setMetrics((metricResult.data ?? []) as Metric[]); setFranchises(franchiseResult.data ?? []); setMasters(masterResult.data ?? []);
      if (typeof settingResult.data?.setting_value === "string") setForm((old) => ({ ...old, academic_year: settingResult.data!.setting_value as string }));
    }
    setLoading(false);
  }, []);
  useEffect(() => { void load(); }, [load]);
  const filtered = useMemo(() => schools.filter((school) => (statusFilter === "all" || school.status === statusFilter) && (franchiseFilter === "all" || school.franchise_id === franchiseFilter) && (masterFilter === "all" || franchises.find((franchise) => franchise.id === school.franchise_id)?.master_franchise_id === masterFilter) && (yearFilter === "all" || school.academic_year === yearFilter) && `${school.name} ${school.code} ${school.city}`.toLowerCase().includes(search.toLowerCase())), [schools, statusFilter, franchiseFilter, masterFilter, yearFilter, search, franchises]);
  const pageSize = 20; const rows = filtered.slice(page * pageSize, page * pageSize + pageSize); const pageCount = Math.max(1, Math.ceil(filtered.length / pageSize));
  const startEdit = (school?: School) => { setEditing(school ?? null); setForm(school ? { name: school.name, city: school.city, state: school.state, address: school.address, academic_year: school.academic_year, status: school.status, franchise_id: school.franchise_id ?? "" } : { name: "", city: "", state: "", address: "", academic_year: years(), status: "onboarding", franchise_id: "" }); };
  const save = async () => {
    if (!form.name.trim()) { setError("Enter the school name."); return; }
    setBusy(true); setError(null);
    const persistedStatus = form.status === "pending" ? "onboarding" : form.status === "inactive" ? "suspended" : form.status;
    const values = { name: form.name.trim(), city: form.city.trim(), state: form.state.trim(), address: form.address.trim(), academic_year: form.academic_year.trim(), status: persistedStatus, franchise_id: form.franchise_id || null };
    const result = editing ? await supabase.from("schools").update(values).eq("id", editing.id) : await supabase.from("schools").insert({ ...values, created_by: user?.id ?? null });
    setBusy(false); if (result.error) { setError(result.error.message); return; } startEdit(); toast.success(editing ? "School updated." : "School created."); await Promise.all([load(), queryClient.invalidateQueries({ queryKey: ["central-network-summary"] }), queryClient.invalidateQueries({ queryKey: ["central-network-setup"] })]);
  };
  const changeStatus = async (school: School, next: string) => {
    let declineReason = "";
    if (next === "rejected") {
      declineReason = window.prompt(`Reason for rejecting ${school.name} (optional):`) ?? "";
    } else if (!window.confirm(`Change ${school.name} to ${next}?`)) {
      return;
    }
    const result = next === "rejected" || school.status === "onboarding"
      ? await supabase.rpc("central_decide_school_onboarding", { _school_id: school.id, _status: next, _decline_reason: declineReason })
      : await supabase.from("schools").update({ status: next }).eq("id", school.id);
    if (result.error) setError(result.error.message);
    else {
      toast.success(`${school.name} marked ${next}.`);
      await Promise.all([load(), queryClient.invalidateQueries({ queryKey: ["central-network-summary"] }), queryClient.invalidateQueries({ queryKey: ["central-network-setup"] })]);
    }
  };
  return <AppShell title="Schools" subtitle="One authoritative directory for network and school operations"><div className="space-y-5">{error && <div role="alert" className="surface-panel p-4 text-sm text-destructive">{error}</div>}<section className="surface-panel space-y-4 p-5"><div className="flex items-center justify-between gap-3"><h2 className="font-display font-semibold">{editing ? "Edit school" : "Create school"}</h2>{editing && <Button size="sm" variant="outline" onClick={() => startEdit()}>Cancel</Button>}</div><div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3"><Input aria-label="School name" placeholder="School name" value={form.name} onChange={(event) => setForm({ ...form, name: event.target.value })} /><Input aria-label="City" placeholder="City" value={form.city} onChange={(event) => setForm({ ...form, city: event.target.value })} /><Input list="indian-states" aria-label="State" placeholder="State" value={form.state} onChange={(event) => setForm({ ...form, state: event.target.value })} /><datalist id="indian-states">{INDIAN_STATES_AND_UTS.map((item) => <option key={item} value={item} />)}</datalist><Input aria-label="Address" placeholder="Address" value={form.address} onChange={(event) => setForm({ ...form, address: event.target.value })} /><Input aria-label="Academic year" placeholder="Academic year" value={form.academic_year} onChange={(event) => setForm({ ...form, academic_year: event.target.value })} /><select aria-label="School status" className="h-10 rounded-md border bg-background px-3 text-sm" value={form.status} onChange={(event) => setForm({ ...form, status: event.target.value })}>{["onboarding", "active", "suspended", "rejected"].map((item) => <option key={item}>{item}</option>)}</select><select aria-label="Franchise" className="h-10 rounded-md border bg-background px-3 text-sm" value={form.franchise_id} onChange={(event) => setForm({ ...form, franchise_id: event.target.value })}><option value="">Unassigned</option>{masters.map((master) => <optgroup key={master.id} label={master.name}>{franchises.filter((franchise) => franchise.master_franchise_id === master.id).map((franchise) => <option key={franchise.id} value={franchise.id}>{franchise.name}</option>)}</optgroup>)}</select></div><Button disabled={busy} onClick={() => void save()}>{busy ? "Saving…" : editing ? "Save school" : "Create school"}</Button></section><section className="surface-panel overflow-hidden"><div className="flex flex-col gap-3 border-b p-5 lg:flex-row"><Input aria-label="Search schools" placeholder="Search school, code, or city" value={search} onChange={(event) => { setSearch(event.target.value); setPage(0); }} /><select aria-label="Status filter" className="h-10 rounded-md border bg-background px-3 text-sm" value={statusFilter} onChange={(event) => { setStatusFilter(event.target.value); setPage(0); }}><option value="all">All statuses</option>{["onboarding", "active", "suspended", "rejected"].map((item) => <option key={item}>{item}</option>)}</select><select aria-label="Master franchise filter" className="h-10 rounded-md border bg-background px-3 text-sm" value={masterFilter} onChange={(event) => { setMasterFilter(event.target.value); setFranchiseFilter("all"); setPage(0); }}><option value="all">All master franchises</option>{masters.map((item) => <option key={item.id} value={item.id}>{item.name}</option>)}</select><select aria-label="Franchise filter" className="h-10 rounded-md border bg-background px-3 text-sm" value={franchiseFilter} onChange={(event) => { setFranchiseFilter(event.target.value); setPage(0); }}><option value="all">All franchises</option>{franchises.filter((item) => masterFilter === "all" || item.master_franchise_id === masterFilter).map((item) => <option key={item.id} value={item.id}>{item.name}</option>)}</select><select aria-label="Academic year filter" className="h-10 rounded-md border bg-background px-3 text-sm" value={yearFilter} onChange={(event) => setYearFilter(event.target.value)}><option value="all">All academic years</option>{[...new Set(schools.map((item) => item.academic_year))].map((item) => <option key={item}>{item}</option>)}</select></div>{loading ? <p className="p-5 text-sm text-muted-foreground">Loading schools…</p> : <div className="divide-y">{rows.map((school) => { const metric = metrics.find((item) => item.school_id === school.id); const franchise = franchises.find((item) => item.id === school.franchise_id); return <article key={school.id} className="flex flex-col justify-between gap-4 p-5 lg:flex-row"><div><p className="font-medium">{school.name}</p><p className="text-xs text-muted-foreground">{school.code} · {[school.city, school.state].filter(Boolean).join(", ")} · {franchise?.name ?? "Unassigned"}</p><p className="mt-2 text-xs text-muted-foreground">{metric?.student_count ?? 0} students · {metric?.teacher_count ?? 0} teachers · {metric?.principal_count ?? 0} principals · {metric?.class_count ?? 0} classes</p></div><div className="flex flex-wrap gap-2"><span className="self-center text-sm capitalize">{school.status}</span><Button size="sm" variant="outline" onClick={() => startEdit(school)}>Edit</Button>{school.status !== "active" && <Button size="sm" variant="outline" onClick={() => void changeStatus(school, "active")}>Activate</Button>}{school.status !== "rejected" && <Button size="sm" variant="outline" onClick={() => void changeStatus(school, "rejected")}>Reject</Button>}</div></article>; })}{rows.length === 0 && <p className="p-8 text-center text-sm text-muted-foreground">No schools match these filters.</p>}</div>}<div className="flex items-center justify-between border-t p-4 text-sm"><span>Page {page + 1} of {pageCount}</span><div className="flex gap-2"><Button size="sm" variant="outline" disabled={page === 0} onClick={() => setPage((value) => value - 1)}>Previous</Button><Button size="sm" variant="outline" disabled={page + 1 >= pageCount} onClick={() => setPage((value) => value + 1)}>Next</Button></div></div></section></div></AppShell>;
}
