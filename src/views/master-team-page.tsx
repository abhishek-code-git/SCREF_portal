"use client";

import { useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { AppShell } from "@/components/app-shell";
import { ConfirmDialog } from "@/components/kit";
import { Button } from "@/components/ui/button";
import { useMasterScope } from "@/hooks/use-master";
import { supabase } from "@/integrations/supabase/client";

type TeamPerson = {
  membership_id: string;
  user_id: string;
  role: "franchise_owner" | "school_principal";
  franchise_id: string;
  school_id: string | null;
  organization_name: string;
  organization_active: boolean;
  full_name: string;
  phone: string;
};

export function MasterTeamPage() {
  const scope = useMasterScope();
  const queryClient = useQueryClient();
  const [removing, setRemoving] = useState<TeamPerson | null>(null);
  const [busy, setBusy] = useState(false);

  const teamQuery = useQuery<TeamPerson[], Error>({
    queryKey: ["master-team", scope.masterId],
    enabled: !!scope.masterId && !scope.loading,
    queryFn: async () => {
      const { data, error } = await supabase.rpc("master_team_directory", { _master_franchise_id: scope.masterId });
      if (error) throw error;
      return (data ?? []) as TeamPerson[];
    },
  });

  const confirmRemove = async () => {
    if (!removing) return;
    setBusy(true);
    const { error } = await supabase.from("memberships").delete().eq("id", removing.membership_id);
    setBusy(false);
    if (error) {
      toast.error(error.message);
      return;
    }
    setRemoving(null);
    toast.success("Access removed.");
    await Promise.all([
      queryClient.invalidateQueries({ queryKey: ["master-team", scope.masterId] }),
      queryClient.invalidateQueries({ queryKey: ["master-overview", scope.masterId] }),
      queryClient.invalidateQueries({ queryKey: ["master-franchise-stats", scope.masterId] }),
      queryClient.invalidateQueries({ queryKey: ["master-schools", scope.masterId] }),
    ]);
  };

  const people = teamQuery.data ?? [];

  return (
    <AppShell title="Team" subtitle="Franchise owners and principals assigned to your network">
      <div className="space-y-5">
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
        {teamQuery.error && (
          <div role="alert" className="surface-panel p-4 text-sm text-destructive">
            Team records could not be loaded: {teamQuery.error.message}
          </div>
        )}
        {scope.loading || teamQuery.isPending ? (
          <section className="surface-panel p-5 text-sm text-muted-foreground">Loading network team…</section>
        ) : !scope.masterId || !scope.master ? (
          <section className="surface-panel p-5 text-sm text-muted-foreground">No authorized master network is selected.</section>
        ) : (
          <>
            {(["franchise_owner", "school_principal"] as const).map((role) => {
              const rows = people.filter((person) => person.role === role);
              return (
                <section className="surface-panel overflow-hidden" key={role}>
                  <div className="border-b p-5">
                    <h2 className="font-display font-semibold">{role === "franchise_owner" ? "Franchise owners" : "Principals"}</h2>
                  </div>
                  {rows.length ? (
                    <div className="divide-y">
                      {rows.map((person) => (
                        <article key={person.membership_id} className="flex flex-col justify-between gap-3 p-5 sm:flex-row sm:items-center">
                          <div>
                            <p className="font-medium">{person.full_name}</p>
                            <p className="text-xs text-muted-foreground">{person.organization_name} · {person.phone}</p>
                          </div>
                          {!scope.readOnly && person.organization_active && (
                            <Button size="sm" variant="outline" onClick={() => setRemoving(person)}>Remove access</Button>
                          )}
                        </article>
                      ))}
                    </div>
                  ) : (
                    <p className="p-8 text-center text-sm text-muted-foreground">
                      No {role === "franchise_owner" ? "franchise owners" : "principals"} assigned in this network.
                    </p>
                  )}
                </section>
              );
            })}
          </>
        )}
      </div>

      <ConfirmDialog
        open={!!removing}
        onOpenChange={(open) => { if (!open) setRemoving(null); }}
        title="Remove access"
        description={`Remove ${removing?.full_name ?? "this user"}'s ${removing?.role === "school_principal" ? "principal" : "franchise owner"} access?`}
        confirmLabel="Remove access"
        destructive
        busy={busy}
        onConfirm={confirmRemove}
      />
    </AppShell>
  );
}
