"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { AppShell } from "@/components/app-shell";
import { ConfirmDialog } from "@/components/kit";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { useMasterScope } from "@/hooks/use-master";
import { useSessionUser } from "@/hooks/use-session";
import { supabase } from "@/integrations/supabase/client";
import { inviteUser } from "@/lib/admin-api";
import { INDIAN_STATES_AND_UTS } from "@/lib/indian-states";

type MasterSchool = {
  school_id: string;
  school_code: string;
  school_name: string;
  city: string;
  state: string;
  academic_year: string;
  school_status: string;
  approval_stage?: string;
  decline_reason: string;
  franchise_id: string;
  franchise_name: string;
  franchise_status: string;
  student_count: number;
  teacher_count: number;
  principal_count: number;
  principal_names: string | null;
  attendance_today_count: number;
  attendance_today_present: number;
};

type OwnerRow = {
  membership_id: string;
  user_id: string;
  role: string;
  franchise_id: string;
  full_name: string;
  phone: string;
};

const academicYear = () => {
  const year = new Date().getFullYear();
  return `${year}-${String((year + 1) % 100).padStart(2, "0")}`;
};

export function MasterFranchiseDetailPage({ id }: { id: string }) {
  const scope = useMasterScope();
  const { user } = useSessionUser();
  const queryClient = useQueryClient();
  const franchise = scope.franchiseStats.find((item) => item.franchise_id === id) ?? null;
  const authorized = !!franchise && scope.masterId.length > 0;
  const q = scope.isCentralPreview ? `?masterFranchiseId=${encodeURIComponent(scope.masterId)}` : "";

  const [ownerName, setOwnerName] = useState("");
  const [ownerEmail, setOwnerEmail] = useState("");
  const [ownerPhone, setOwnerPhone] = useState("");
  const [schoolForm, setSchoolForm] = useState({ name: "", city: "", state: "", address: "", academic_year: "" });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [removingOwner, setRemovingOwner] = useState<OwnerRow | null>(null);
  const [removeBusy, setRemoveBusy] = useState(false);

  const schoolQuery = useQuery<MasterSchool[], Error>({
    queryKey: ["master-franchise-schools", scope.masterId, id],
    enabled: authorized,
    queryFn: async () => {
      const { data, error: rpcError } = await supabase.rpc("master_schools_list", { _master_franchise_id: scope.masterId });
      if (rpcError) throw rpcError;
      return ((data ?? []) as MasterSchool[]).filter((item) => item.franchise_id === id);
    },
  });

  const ownersQuery = useQuery<OwnerRow[], Error>({
    queryKey: ["master-franchise-owners", scope.masterId, id],
    enabled: authorized,
    queryFn: async () => {
      const { data, error: rpcError } = await supabase.rpc("master_team_directory", { _master_franchise_id: scope.masterId });
      if (rpcError) throw rpcError;
      return ((data ?? []) as OwnerRow[]).filter((item) => item.role === "franchise_owner" && item.franchise_id === id);
    },
  });

  const settingQuery = useQuery<string | null, Error>({
    queryKey: ["master-default-academic-year", scope.masterId],
    enabled: !!scope.masterId,
    queryFn: async () => {
      const { data, error: settingError } = await supabase
        .from("network_settings")
        .select("setting_value")
        .eq("setting_key", "default_academic_year")
        .maybeSingle();
      if (settingError) return null;
      return typeof data?.setting_value === "string" ? data.setting_value : null;
    },
  });

  const schools = useMemo(() => schoolQuery.data ?? [], [schoolQuery.data]);
  const totalCounts = useMemo(
    () => ({
      students: schools.reduce((sum, item) => sum + item.student_count, 0),
      teachers: schools.reduce((sum, item) => sum + item.teacher_count, 0),
    }),
    [schools],
  );

  const inviteOwner = async () => {
    if (!ownerName.trim() || !ownerEmail.trim()) {
      setError("Enter the owner's name and email address.");
      return;
    }
    setBusy(true);
    setError(null);
    try {
      const result = await inviteUser({
        email: ownerEmail.trim(),
        full_name: ownerName.trim(),
        phone: ownerPhone.trim() || undefined,
        role: "franchise_owner",
        scope_kind: "franchise",
        scope_id: id,
      });
      setOwnerName("");
      setOwnerEmail("");
      setOwnerPhone("");
      toast.success(
        result.invited
          ? "Invitation sent. The franchise owner can set a password from the email."
          : "Franchise owner access assigned to the existing account.",
      );
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ["master-franchise-owners", scope.masterId, id] }),
        queryClient.invalidateQueries({ queryKey: ["master-franchise-stats", scope.masterId] }),
        queryClient.invalidateQueries({ queryKey: ["master-overview", scope.masterId] }),
        queryClient.invalidateQueries({ queryKey: ["master-team", scope.masterId] }),
      ]);
    } catch (cause) {
      const msg = cause instanceof Error ? cause.message : "Unable to invite this franchise owner.";
      setError(msg);
      toast.error(msg);
    } finally {
      setBusy(false);
    }
  };

  const confirmRemoveOwner = async () => {
    if (!removingOwner) return;
    setRemoveBusy(true);
    const { error: deleteError } = await supabase.from("memberships").delete().eq("id", removingOwner.membership_id);
    setRemoveBusy(false);
    if (deleteError) {
      setError(deleteError.message);
      toast.error(deleteError.message);
      return;
    }
    setRemovingOwner(null);
    toast.success("Franchise owner access removed.");
    await Promise.all([
      queryClient.invalidateQueries({ queryKey: ["master-franchise-owners", scope.masterId, id] }),
      queryClient.invalidateQueries({ queryKey: ["master-franchise-stats", scope.masterId] }),
      queryClient.invalidateQueries({ queryKey: ["master-overview", scope.masterId] }),
      queryClient.invalidateQueries({ queryKey: ["master-team", scope.masterId] }),
    ]);
  };

  const requestSchool = async () => {
    if (!user || !scope.masterId || !schoolForm.name.trim()) {
      setError("Enter a school name and sign in again if your session expired.");
      return;
    }
    setBusy(true);
    setError(null);
    const { error: insertError } = await supabase.from("schools").insert({
      name: schoolForm.name.trim(),
      city: schoolForm.city.trim(),
      state: schoolForm.state.trim(),
      address: schoolForm.address.trim(),
      academic_year: schoolForm.academic_year || settingQuery.data || academicYear(),
      status: "onboarding",
      franchise_id: id,
      created_by: user.id,
    });
    setBusy(false);
    if (insertError) {
      setError(insertError.message);
      toast.error(insertError.message);
    } else {
      setSchoolForm({ name: "", city: "", state: "", address: "", academic_year: "" });
      toast.success("School request sent to Central Admin for approval.");
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ["master-franchise-schools", scope.masterId, id] }),
        queryClient.invalidateQueries({ queryKey: ["master-schools", scope.masterId] }),
        queryClient.invalidateQueries({ queryKey: ["master-franchise-stats", scope.masterId] }),
        queryClient.invalidateQueries({ queryKey: ["master-overview", scope.masterId] }),
      ]);
    }
  };

  const decideSchool = async (school: MasterSchool, nextStatus: "active" | "rejected") => {
    let reason = "";
    if (nextStatus === "rejected") {
      const promptResult = window.prompt(`Reason for declining ${school.school_name} (visible to the franchise owner):`);
      if (promptResult === null) return;
      reason = promptResult.trim();
    }
    setBusy(true);
    setError(null);
    const { error: rpcError } = await supabase.rpc("master_decide_school_onboarding", {
      _school_id: school.school_id,
      _status: nextStatus,
      _decline_reason: reason,
    });
    setBusy(false);
    if (rpcError) {
      setError(rpcError.message);
      toast.error(rpcError.message);
      return;
    }
    toast.success(nextStatus === "active" ? `${school.school_name} approved and activated.` : `${school.school_name} declined.`);
    await Promise.all([
      queryClient.invalidateQueries({ queryKey: ["master-franchise-schools", scope.masterId, id] }),
      queryClient.invalidateQueries({ queryKey: ["master-schools", scope.masterId] }),
      queryClient.invalidateQueries({ queryKey: ["master-franchise-stats", scope.masterId] }),
      queryClient.invalidateQueries({ queryKey: ["master-overview", scope.masterId] }),
    ]);
  };

  return (
    <AppShell title={franchise?.franchise_name ?? "Franchise details"} subtitle="Manage this franchise within your master network">
      <div className="space-y-5">
        <div className="flex flex-wrap gap-2">
          <Button asChild variant="outline"><Link href={`/master/franchises${q}`}>Back to franchises</Link></Button>
          <Button asChild variant="outline"><Link href={`/master/schools${q}`}>All network schools</Link></Button>
        </div>
        {scope.isCentralPreview && (
          <div role="status" className="rounded-lg border border-sky-500/40 bg-sky-500/10 px-4 py-3 text-sm">
            Previewing {scope.master?.name ?? "master franchise"} as Central Admin. This view is read-only.
          </div>
        )}
        {!scope.isCentralPreview && scope.master && scope.master.status !== "active" && (
          <div role="status" className="rounded-lg border border-amber-500/40 bg-amber-500/10 px-4 py-3 text-sm">
            Read only: your master franchise is {scope.master.status}.
          </div>
        )}
        {scope.error && <div role="alert" className="surface-panel p-4 text-sm text-destructive">{scope.error}</div>}
        {error && <div role="alert" className="surface-panel p-4 text-sm text-destructive">{error}</div>}

        {scope.loading || (authorized && (schoolQuery.isPending || ownersQuery.isPending)) ? (
          <section className="surface-panel p-5 text-sm text-muted-foreground">Loading franchise details…</section>
        ) : !authorized || !franchise ? (
          <section className="surface-panel p-5 text-sm text-muted-foreground">This franchise is not part of your authorized master network.</section>
        ) : (
          <>
            <section className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
              <article className="surface-panel p-5"><p className="text-xs uppercase text-muted-foreground">Status</p><p className="mt-2 font-semibold capitalize">{franchise.franchise_status}</p></article>
              <article className="surface-panel p-5"><p className="text-xs uppercase text-muted-foreground">Territory</p><p className="mt-2 font-semibold">{franchise.territory ?? "Not assigned"}</p></article>
              <article className="surface-panel p-5"><p className="text-xs uppercase text-muted-foreground">Schools</p><p className="mt-2 font-semibold">{franchise.active_school_count} active · {franchise.school_count} total</p></article>
              <article className="surface-panel p-5"><p className="text-xs uppercase text-muted-foreground">Students · teachers</p><p className="mt-2 font-semibold">{totalCounts.students} · {totalCounts.teachers}</p></article>
            </section>

            {franchise.franchise_status === "active" && !scope.readOnly && (
              <section className="surface-panel space-y-4 p-5">
                <h2 className="font-display font-semibold">Invite franchise owner</h2>
                <div className="grid gap-3 sm:grid-cols-3">
                  <Input aria-label="Owner name" placeholder="Full name" value={ownerName} onChange={(event) => setOwnerName(event.target.value)} />
                  <Input aria-label="Owner email" type="email" placeholder="Email address" value={ownerEmail} onChange={(event) => setOwnerEmail(event.target.value)} />
                  <Input aria-label="Owner phone" placeholder="Phone (optional)" value={ownerPhone} onChange={(event) => setOwnerPhone(event.target.value)} />
                </div>
                <Button disabled={busy} onClick={() => void inviteOwner()}>{busy ? "Sending…" : "Invite franchise owner"}</Button>
              </section>
            )}

            <section className="surface-panel p-5">
              <h2 className="font-display font-semibold">Franchise owners</h2>
              {ownersQuery.error && <p role="alert" className="mt-2 text-sm text-destructive">{ownersQuery.error.message}</p>}
              {ownersQuery.data?.length ? (
                <div className="mt-3 divide-y">
                  {ownersQuery.data.map((owner) => (
                    <div key={owner.membership_id} className="flex flex-wrap items-center justify-between gap-3 py-3">
                      <div>
                        <p className="font-medium">{owner.full_name}</p>
                        <p className="text-xs text-muted-foreground">{owner.phone}</p>
                      </div>
                      {!scope.readOnly && franchise.franchise_status === "active" && (
                        <Button size="sm" variant="outline" onClick={() => setRemovingOwner(owner)}>Remove</Button>
                      )}
                    </div>
                  ))}
                </div>
              ) : (
                <p className="mt-2 text-sm text-muted-foreground">No franchise owner has been assigned.</p>
              )}
            </section>

            {franchise.franchise_status === "active" && !scope.readOnly && (
              <section className="surface-panel space-y-4 p-5">
                <div>
                  <h2 className="font-display font-semibold">Request a school</h2>
                  <p className="mt-1 text-sm text-muted-foreground">
                    The request starts in onboarding and waits for Central Admin approval. Its school code is generated by the database.
                  </p>
                </div>
                <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
                  <Input aria-label="School name" placeholder="School name" value={schoolForm.name} onChange={(event) => setSchoolForm({ ...schoolForm, name: event.target.value })} />
                  <Input aria-label="City" placeholder="City" value={schoolForm.city} onChange={(event) => setSchoolForm({ ...schoolForm, city: event.target.value })} />
                  <Input list="master-indian-states" aria-label="State" placeholder="State" value={schoolForm.state} onChange={(event) => setSchoolForm({ ...schoolForm, state: event.target.value })} />
                  <datalist id="master-indian-states">{INDIAN_STATES_AND_UTS.map((state) => <option key={state} value={state} />)}</datalist>
                  <Input aria-label="Address" placeholder="Address" value={schoolForm.address} onChange={(event) => setSchoolForm({ ...schoolForm, address: event.target.value })} />
                  <Input aria-label="Academic year" placeholder="Academic year" value={schoolForm.academic_year || settingQuery.data || academicYear()} onChange={(event) => setSchoolForm({ ...schoolForm, academic_year: event.target.value })} />
                </div>
                <Button disabled={busy} onClick={() => void requestSchool()}>{busy ? "Sending…" : "Request school"}</Button>
              </section>
            )}

            <section className="surface-panel overflow-hidden">
              <div className="border-b p-5"><h2 className="font-display font-semibold">Schools</h2></div>
              {schoolQuery.error && <p role="alert" className="p-5 text-sm text-destructive">{schoolQuery.error.message}</p>}
              {schools.length ? (
                <div className="divide-y">
                  {schools.map((school) => (
                    <article key={school.school_id} className="flex flex-col justify-between gap-3 p-5 md:flex-row md:items-center">
                      <div>
                        <p className="font-medium">{school.school_name} <span className="text-xs text-muted-foreground">{school.school_code}</span></p>
                        <p className="mt-1 text-xs text-muted-foreground">
                          {[school.city, school.state].filter(Boolean).join(", ")} · {school.student_count} students · {school.teacher_count} teachers · {school.principal_names ?? "No principal"}
                        </p>
                      </div>
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="rounded-full border px-2 py-1 text-xs capitalize">
                          {school.school_status === "onboarding"
                            ? school.approval_stage === "master"
                              ? "Awaiting your approval"
                              : "Awaiting Central approval"
                            : school.school_status}
                        </span>
                        {school.school_status === "onboarding" && school.approval_stage === "master" && franchise.franchise_status === "active" && !scope.readOnly && (
                          <>
                            <Button size="sm" disabled={busy} onClick={() => void decideSchool(school, "active")}>Approve</Button>
                            <Button size="sm" variant="outline" disabled={busy} onClick={() => void decideSchool(school, "rejected")}>Decline</Button>
                          </>
                        )}
                      </div>
                    </article>
                  ))}
                </div>
              ) : (
                <p className="p-8 text-center text-sm text-muted-foreground">No schools are linked to this franchise yet.</p>
              )}
            </section>
          </>
        )}
      </div>

      <ConfirmDialog
        open={!!removingOwner}
        onOpenChange={(open) => { if (!open) setRemovingOwner(null); }}
        title="Remove franchise owner"
        description={`Remove ${removingOwner?.full_name ?? "this user"}'s franchise owner access?`}
        confirmLabel="Remove"
        destructive
        busy={removeBusy}
        onConfirm={confirmRemoveOwner}
      />
    </AppShell>
  );
}
