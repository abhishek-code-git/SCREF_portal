"use client";

import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Bus, Plus } from "lucide-react";
import { toast } from "sonner";
import { AppShell } from "@/components/app-shell";
import { Panel, Pill, ReadOnlyBanner, StatGrid } from "@/components/kit";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { useSchoolContext, useSchoolWritable } from "@/hooks/use-school";
import { supabase } from "@/integrations/supabase/client";

type RouteRow = { id: string; route_name: string; vehicle_no: string; driver_name: string; driver_phone: string; capacity: number; status: string };
type StopRow = { id: string; route_id: string; stop_name: string; pickup_time: string; drop_time: string; stop_order: number };
type AssignRow = { id: string; student_id: string; route_id: string; status: string };

export function TransportPage() {
  const { activeSchool, activeRole, ready, error } = useSchoolContext();
  const { isWritable } = useSchoolWritable(activeSchool?.id);
  const queryClient = useQueryClient();
  const canManage = isWritable && ["central_super_admin", "central_ops_admin", "franchise_owner", "school_principal", "transport_manager"].includes(activeRole ?? "");

  const [showNewRoute, setShowNewRoute] = useState(false);
  const [routeForm, setRouteForm] = useState({ route_name: "", vehicle_no: "", driver_name: "", driver_phone: "", capacity: "40" });
  const [stopRouteId, setStopRouteId] = useState<string | null>(null);
  const [stopForm, setStopForm] = useState({ stop_name: "", pickup_time: "07:45", drop_time: "14:30" });

  const routesQuery = useQuery<RouteRow[], Error>({
    queryKey: ["transport-routes", activeSchool?.id],
    enabled: !!activeSchool,
    queryFn: async () => {
      const { data, error: e } = await supabase.from("transport_routes").select("id,route_name,vehicle_no,driver_name,driver_phone,capacity,status").eq("school_id", activeSchool!.id).order("route_name");
      if (e) throw e;
      return (data ?? []) as RouteRow[];
    },
  });

  const stopsQuery = useQuery<StopRow[], Error>({
    queryKey: ["transport-stops", activeSchool?.id],
    enabled: !!activeSchool,
    queryFn: async () => {
      const { data, error: e } = await supabase.from("transport_stops").select("id,route_id,stop_name,pickup_time,drop_time,stop_order").eq("school_id", activeSchool!.id).order("stop_order");
      if (e) throw e;
      return (data ?? []) as StopRow[];
    },
  });

  const assignQuery = useQuery<AssignRow[], Error>({
    queryKey: ["transport-assignments", activeSchool?.id],
    enabled: !!activeSchool,
    queryFn: async () => {
      const { data, error: e } = await supabase.from("student_transport_assignments").select("id,student_id,route_id,status").eq("school_id", activeSchool!.id);
      if (e) throw e;
      return (data ?? []) as AssignRow[];
    },
  });

  const createRouteMut = useMutation({
    mutationFn: async () => {
      const { error: e } = await supabase.from("transport_routes").insert({
        school_id: activeSchool!.id,
        route_name: routeForm.route_name.trim(),
        vehicle_no: routeForm.vehicle_no.trim(),
        driver_name: routeForm.driver_name.trim(),
        driver_phone: routeForm.driver_phone.trim(),
        capacity: Number(routeForm.capacity) || 40,
      });
      if (e) throw e;
    },
    onSuccess: async () => {
      toast.success("Transport route created.");
      setShowNewRoute(false);
      setRouteForm({ route_name: "", vehicle_no: "", driver_name: "", driver_phone: "", capacity: "40" });
      await queryClient.invalidateQueries({ queryKey: ["transport-routes", activeSchool?.id] });
    },
    onError: (e: Error) => toast.error(e.message),
  });

  const createStopMut = useMutation({
    mutationFn: async () => {
      if (!stopRouteId) return;
      const existingCount = (stopsQuery.data ?? []).filter((s) => s.route_id === stopRouteId).length;
      const { error: e } = await supabase.from("transport_stops").insert({
        school_id: activeSchool!.id,
        route_id: stopRouteId,
        stop_name: stopForm.stop_name.trim(),
        pickup_time: stopForm.pickup_time.trim(),
        drop_time: stopForm.drop_time.trim(),
        stop_order: existingCount + 1,
      });
      if (e) throw e;
    },
    onSuccess: async () => {
      toast.success("Stop added.");
      setStopRouteId(null);
      setStopForm({ stop_name: "", pickup_time: "07:45", drop_time: "14:30" });
      await queryClient.invalidateQueries({ queryKey: ["transport-stops", activeSchool?.id] });
    },
    onError: (e: Error) => toast.error(e.message),
  });

  if (!ready) return <AppShell title="Transport"><div className="surface-panel h-40 animate-pulse" /></AppShell>;
  if (error) return <AppShell title="Transport"><Panel title="Access unavailable">{error}</Panel></AppShell>;
  if (!activeSchool) return <AppShell title="Transport"><Panel title="No school selected">Select a school workspace.</Panel></AppShell>;

  const routes = routesQuery.data ?? [];
  const stops = stopsQuery.data ?? [];
  const assignments = assignQuery.data ?? [];

  return (
    <AppShell
      title="Transport"
      subtitle={`${activeSchool.name} · Routes, stops & vehicles`}
      actions={canManage ? <Button size="sm" onClick={() => setShowNewRoute(true)}><Plus className="mr-1 h-4 w-4" />Add route</Button> : undefined}
    >
      <div className="space-y-6">
        {!isWritable && <ReadOnlyBanner visible />}
        <StatGrid items={[
          ["Routes", String(routes.length)],
          ["Stops", String(stops.length)],
          ["Assigned Students", String(assignments.filter((a) => a.status === "active").length)],
          ["GPS Feed", "Not paired", "Configure GPS hardware webhook for live coordinates"],
        ]} />

        <Panel title="Bus routes & stops">
          {routesQuery.isPending ? <p className="text-sm text-muted-foreground">Loading routes…</p> : routes.length === 0 ? (
            <div className="py-10 text-center text-sm text-muted-foreground">
              <Bus className="mx-auto mb-2 h-7 w-7 opacity-50" />
              No transport routes configured yet.
            </div>
          ) : (
            <div className="divide-y divide-border">
              {routes.map((route) => {
                const routeStops = stops.filter((s) => s.route_id === route.id);
                const riderCount = assignments.filter((a) => a.route_id === route.id && a.status === "active").length;
                return (
                  <div key={route.id} className="space-y-2 py-4">
                    <div className="flex flex-wrap items-center justify-between gap-3">
                      <div>
                        <p className="font-medium">{route.route_name} <span className="text-xs text-muted-foreground">· {route.vehicle_no || "No vehicle"}</span></p>
                        <p className="text-xs text-muted-foreground">Driver: {route.driver_name || "Unassigned"} {route.driver_phone ? `(${route.driver_phone})` : ""} · {riderCount}/{route.capacity} seats</p>
                      </div>
                      <div className="flex items-center gap-2">
                        <Pill tone={route.status === "active" ? "navy" : "muted"}>{route.status}</Pill>
                        {canManage && <Button size="sm" variant="outline" onClick={() => setStopRouteId(route.id)}>Add stop</Button>}
                      </div>
                    </div>
                    {routeStops.length > 0 && (
                      <div className="flex flex-wrap gap-2 pt-1">
                        {routeStops.map((s) => (
                          <span key={s.id} className="rounded-md bg-surface px-2.5 py-1 text-xs">
                            {s.stop_order}. {s.stop_name} ({s.pickup_time} / {s.drop_time})
                          </span>
                        ))}
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          )}
        </Panel>
      </div>

      <Dialog open={showNewRoute} onOpenChange={setShowNewRoute}>
        <DialogContent>
          <DialogHeader><DialogTitle>Add transport route</DialogTitle></DialogHeader>
          <div className="grid gap-3">
            <div className="space-y-1"><Label>Route name</Label><Input value={routeForm.route_name} onChange={(e) => setRouteForm({ ...routeForm, route_name: e.target.value })} placeholder="e.g. Route 1 — North Sector" /></div>
            <div className="space-y-1"><Label>Vehicle number</Label><Input value={routeForm.vehicle_no} onChange={(e) => setRouteForm({ ...routeForm, vehicle_no: e.target.value })} /></div>
            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-1"><Label>Driver name</Label><Input value={routeForm.driver_name} onChange={(e) => setRouteForm({ ...routeForm, driver_name: e.target.value })} /></div>
              <div className="space-y-1"><Label>Driver phone</Label><Input value={routeForm.driver_phone} onChange={(e) => setRouteForm({ ...routeForm, driver_phone: e.target.value })} /></div>
            </div>
            <div className="space-y-1"><Label>Capacity</Label><Input type="number" min="1" value={routeForm.capacity} onChange={(e) => setRouteForm({ ...routeForm, capacity: e.target.value })} /></div>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setShowNewRoute(false)}>Cancel</Button>
            <Button disabled={createRouteMut.isPending || !routeForm.route_name.trim()} onClick={() => createRouteMut.mutate()}>Save route</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <Dialog open={!!stopRouteId} onOpenChange={(open) => { if (!open) setStopRouteId(null); }}>
        <DialogContent>
          <DialogHeader><DialogTitle>Add route stop</DialogTitle></DialogHeader>
          <div className="grid gap-3">
            <div className="space-y-1"><Label>Stop name</Label><Input value={stopForm.stop_name} onChange={(e) => setStopForm({ ...stopForm, stop_name: e.target.value })} /></div>
            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-1"><Label>Pickup time</Label><Input value={stopForm.pickup_time} onChange={(e) => setStopForm({ ...stopForm, pickup_time: e.target.value })} /></div>
              <div className="space-y-1"><Label>Drop time</Label><Input value={stopForm.drop_time} onChange={(e) => setStopForm({ ...stopForm, drop_time: e.target.value })} /></div>
            </div>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setStopRouteId(null)}>Cancel</Button>
            <Button disabled={createStopMut.isPending || !stopForm.stop_name.trim()} onClick={() => createStopMut.mutate()}>Add stop</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </AppShell>
  );
}
