"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { AppShell } from "@/components/app-shell";
import { Button } from "@/components/ui/button";
import { attendanceSummary, useMasterScope } from "@/hooks/use-master";

function MasterSelect({ scope }: { scope: ReturnType<typeof useMasterScope> }) {
  const router = useRouter();
  if (!scope.central || scope.masterId) return null;
  return (
    <section className="surface-panel p-5">
      <h2 className="font-display font-semibold">Preview a master franchise</h2>
      <p className="mt-1 text-sm text-muted-foreground">Select a network to inspect its owner dashboard in read-only mode.</p>
      <select
        aria-label="Master franchise preview"
        className="mt-4 h-10 w-full max-w-md rounded-md border bg-background px-3 text-sm"
        defaultValue=""
        onChange={(event) => { router.push(`/master/dashboard?masterFranchiseId=${event.target.value}`); }}
      >
        <option value="" disabled>Select a master franchise</option>
        {scope.availableMasters.map((master) => <option key={master.id} value={master.id}>{master.name}</option>)}
      </select>
    </section>
  );
}

function Stat({ label, value }: { label: string; value: string | number }) {
  return (
    <article className="surface-panel p-5">
      <p className="text-[11px] font-semibold uppercase tracking-[0.12em] text-muted-foreground">{label}</p>
      <p className="mt-3 font-display text-2xl font-semibold tabular-nums">{value}</p>
    </article>
  );
}

export function MasterDashboardPage() {
  const scope = useMasterScope();
  const overview = scope.overview;
  const noFranchises = !!overview && overview.franchise_count === 0;
  const q = scope.isCentralPreview ? `?masterFranchiseId=${encodeURIComponent(scope.masterId)}` : "";

  return (
    <AppShell title={scope.master?.name ?? "Master Franchise Dashboard"} subtitle="Your authorized network overview">
      <div className="space-y-5">
        {scope.isCentralPreview && (
          <div role="status" className="rounded-lg border border-sky-500/40 bg-sky-500/10 px-4 py-3 text-sm">
            Previewing {scope.master?.name ?? "master franchise"} as Central Admin. This view is read-only.
          </div>
        )}
        {!scope.isCentralPreview && scope.master && scope.master.status !== "active" && (
          <div role="status" className="rounded-lg border border-amber-500/40 bg-amber-500/10 px-4 py-3 text-sm">
            Read only: your master franchise is {scope.master.status}. Contact Central Admin to restore access.
          </div>
        )}
        {scope.error && (
          <div role="alert" className="surface-panel p-4 text-sm text-destructive">
            Master network data could not be loaded: {scope.error}
          </div>
        )}
        {scope.loading ? (
          <section className="surface-panel p-5 text-sm text-muted-foreground">Loading your authorized network…</section>
        ) : !scope.masterId ? (
          <MasterSelect scope={scope} />
        ) : !scope.master ? (
          <section className="surface-panel p-5 text-sm text-muted-foreground">
            This master franchise is unavailable to your account. Ask Central Admin to verify your access.
          </section>
        ) : (
          <>
            <section className="flex flex-wrap items-center gap-2">
              <span className="rounded-full border px-3 py-1 text-sm capitalize">{scope.master.status}</span>
              {scope.territories.map((territory) => (
                <span key={territory.id} className="rounded-full bg-secondary px-3 py-1 text-sm">{territory.territory}</span>
              ))}
            </section>
            {overview && (
              <section className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
                <Stat label="Franchises · active / pending" value={`${overview.active_franchise_count} / ${overview.pending_franchise_count}`} />
                <Stat label="Schools · active / onboarding" value={`${overview.active_school_count} / ${overview.pending_school_count}`} />
                <Stat label="Students" value={overview.student_count.toLocaleString("en-IN")} />
                <Stat label="Teachers" value={overview.teacher_count.toLocaleString("en-IN")} />
                <Stat label="Principals" value={overview.principal_count.toLocaleString("en-IN")} />
                <Stat label="Attendance today" value={attendanceSummary(overview.attendance_today_present, overview.attendance_today_count)} />
                <Stat label="Territories" value={overview.territory_count.toLocaleString("en-IN")} />
                <Stat label="Total schools" value={overview.school_count.toLocaleString("en-IN")} />
              </section>
            )}
            {overview && noFranchises && (
              <section className="surface-panel space-y-3 p-5">
                <h2 className="font-display font-semibold">Getting started</h2>
                <ol className="space-y-2 text-sm text-muted-foreground">
                  <li>1. Request your first franchise.</li>
                  <li>2. Wait for Central Admin approval.</li>
                  <li>3. Invite its franchise owner.</li>
                  <li>4. Request schools under the active franchise.</li>
                  <li>5. Invite principals after school approval.</li>
                </ol>
                {!scope.readOnly && <Button asChild><Link href="/master/franchises">Request a franchise</Link></Button>}
              </section>
            )}
            {overview && (
              <section className="surface-panel p-5">
                <h2 className="font-display font-semibold">Needs attention</h2>
                <div className="mt-3 space-y-2 text-sm">
                  {[
                    ...(overview.pending_franchise_count ? [[overview.pending_franchise_count, "franchise request(s) waiting for Central approval", `/master/franchises${q}`]] : []),
                    ...(overview.pending_school_count ? [[overview.pending_school_count, "school request(s) waiting for Central approval", `/master/schools${q}`]] : []),
                    ...(overview.franchises_without_owner ? [[overview.franchises_without_owner, "active franchise(s) without an owner", `/master/franchises${q}`]] : []),
                    ...(overview.schools_without_principal ? [[overview.schools_without_principal, "active school(s) without a principal", `/master/schools${q}`]] : []),
                  ].map(([count, label, href]) => (
                    <p key={String(label)}>
                      <Link className="text-primary hover:underline" href={String(href)}>{count} {String(label)}</Link>
                    </p>
                  ))}
                  {!overview.pending_franchise_count && !overview.pending_school_count && !overview.franchises_without_owner && !overview.schools_without_principal && (
                    <p className="text-muted-foreground">No open network tasks.</p>
                  )}
                </div>
              </section>
            )}
            <section className="surface-panel overflow-hidden">
              <div className="border-b p-5"><h2 className="font-display font-semibold">Franchise performance</h2></div>
              {scope.franchiseStats.length ? (
                <div className="overflow-x-auto">
                  <table className="w-full min-w-[760px] text-left text-sm">
                    <thead className="bg-muted/40 text-xs uppercase text-muted-foreground">
                      <tr>
                        {["Franchise", "Status", "Territory", "Schools", "Students", "Teachers", "Attendance today"].map((heading) => (
                          <th className="px-4 py-3" key={heading}>{heading}</th>
                        ))}
                      </tr>
                    </thead>
                    <tbody className="divide-y">
                      {scope.franchiseStats.map((franchise) => (
                        <tr key={franchise.franchise_id}>
                          <td className="px-4 py-3">
                            <Link className="font-medium text-primary hover:underline" href={`/master/franchises/${franchise.franchise_id}${q}`}>
                              {franchise.franchise_name}
                            </Link>
                          </td>
                          <td className="px-4 py-3 capitalize">{franchise.franchise_status}</td>
                          <td className="px-4 py-3">{franchise.territory ?? "—"}</td>
                          <td className="px-4 py-3">{franchise.active_school_count} / {franchise.school_count}</td>
                          <td className="px-4 py-3">{franchise.student_count}</td>
                          <td className="px-4 py-3">{franchise.teacher_count}</td>
                          <td className="px-4 py-3">{attendanceSummary(franchise.attendance_today_present, franchise.attendance_today_count)}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              ) : (
                <p className="p-8 text-center text-sm text-muted-foreground">No franchises are assigned yet.</p>
              )}
            </section>
          </>
        )}
      </div>
    </AppShell>
  );
}
