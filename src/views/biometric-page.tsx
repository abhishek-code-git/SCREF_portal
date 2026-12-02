"use client";

import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Fingerprint, Plus } from "lucide-react";
import { toast } from "sonner";
import { AppShell } from "@/components/app-shell";
import { Panel, Pill, ReadOnlyBanner, StatGrid } from "@/components/kit";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { useSchoolContext, useSchoolWritable } from "@/hooks/use-school";
import { supabase } from "@/integrations/supabase/client";

type DeviceRow = { id: string; device_name: string; serial_no: string; location: string; status: string; last_sync_at: string | null };
type LogRow = { id: string; external_user_code: string; direction: string; punched_at: string; sync_status: string };

export function BiometricPage() {
  const { activeSchool, ready, error } = useSchoolContext();
  const { isWritable } = useSchoolWritable(activeSchool?.id);
  const queryClient = useQueryClient();
  const [showNew, setShowNew] = useState(false);
  const [form, setForm] = useState({ device_name: "", serial_no: "", location: "" });

  const devicesQuery = useQuery<DeviceRow[], Error>({
    queryKey: ["biometric-devices", activeSchool?.id],
    enabled: !!activeSchool,
    queryFn: async () => {
      const { data, error: e } = await supabase.from("biometric_devices").select("id,device_name,serial_no,location,status,last_sync_at").eq("school_id", activeSchool!.id).order("device_name");
      if (e) throw e;
      return (data ?? []) as DeviceRow[];
    },
  });

  const logsQuery = useQuery<LogRow[], Error>({
    queryKey: ["biometric-logs", activeSchool?.id],
    enabled: !!activeSchool,
    queryFn: async () => {
      const { data, error: e } = await supabase.from("biometric_logs").select("id,external_user_code,direction,punched_at,sync_status").eq("school_id", activeSchool!.id).order("punched_at", { ascending: false }).limit(50);
      if (e) throw e;
      return (data ?? []) as LogRow[];
    },
  });

  const addDeviceMut = useMutation({
    mutationFn: async () => {
      const { error: e } = await supabase.from("biometric_devices").insert({
        school_id: activeSchool!.id,
        device_name: form.device_name.trim(),
        serial_no: form.serial_no.trim(),
        location: form.location.trim(),
      });
      if (e) throw e;
    },
    onSuccess: async () => {
      toast.success("Biometric device registered.");
      setShowNew(false);
      setForm({ device_name: "", serial_no: "", location: "" });
      await queryClient.invalidateQueries({ queryKey: ["biometric-devices", activeSchool?.id] });
    },
    onError: (e: Error) => toast.error(e.message),
  });

  if (!ready) return <AppShell title="Biometric Attendance"><div className="surface-panel h-40 animate-pulse" /></AppShell>;
  if (error) return <AppShell title="Biometric Attendance"><Panel title="Access unavailable">{error}</Panel></AppShell>;
  if (!activeSchool) return <AppShell title="Biometric Attendance"><Panel title="No school selected">Select a school workspace.</Panel></AppShell>;

  const devices = devicesQuery.data ?? [];
  const logs = logsQuery.data ?? [];

  return (
    <AppShell
      title="Biometric Attendance"
      subtitle={`${activeSchool.name} · Registered devices & punch logs`}
      actions={isWritable ? <Button size="sm" onClick={() => setShowNew(true)}><Plus className="mr-1 h-4 w-4" />Register device</Button> : undefined}
    >
      <div className="space-y-6">
        {!isWritable && <ReadOnlyBanner visible />}
        <StatGrid items={[
          ["Devices", String(devices.length)],
          ["Active", String(devices.filter((d) => d.status === "active").length)],
          ["Recent Punches", String(logs.length)],
          ["Hardware Sync", "Webhook ready", "Requires local ZKTeco/eSSL agent to push punches"],
        ]} />

        <div className="grid gap-4 lg:grid-cols-2">
          <Panel title="Registered devices">
            {devicesQuery.isPending ? <p className="text-sm text-muted-foreground">Loading…</p> : devices.length === 0 ? (
              <div className="py-10 text-center text-sm text-muted-foreground">
                <Fingerprint className="mx-auto mb-2 h-7 w-7 opacity-50" />
                No biometric devices registered yet.
              </div>
            ) : (
              <div className="divide-y divide-border">
                {devices.map((d) => (
                  <div key={d.id} className="flex items-center justify-between gap-3 py-3 text-sm">
                    <div>
                      <p className="font-medium">{d.device_name}</p>
                      <p className="text-xs text-muted-foreground">SN: {d.serial_no}{d.location ? ` · ${d.location}` : ""}</p>
                    </div>
                    <Pill tone={d.status === "active" ? "navy" : "muted"}>{d.status}</Pill>
                  </div>
                ))}
              </div>
            )}
          </Panel>

          <Panel title="Recent punch logs">
            {logsQuery.isPending ? <p className="text-sm text-muted-foreground">Loading…</p> : logs.length === 0 ? (
              <p className="py-8 text-center text-sm text-muted-foreground">No biometric punches recorded yet.</p>
            ) : (
              <div className="divide-y divide-border">
                {logs.map((l) => (
                  <div key={l.id} className="flex items-center justify-between gap-3 py-3 text-sm">
                    <div>
                      <p className="font-medium">Code {l.external_user_code} ({l.direction.toUpperCase()})</p>
                      <p className="text-xs text-muted-foreground">{new Date(l.punched_at).toLocaleString("en-IN")}</p>
                    </div>
                    <Pill tone={l.sync_status === "synced_to_attendance" ? "navy" : l.sync_status === "unmatched" ? "red" : "muted"}>{l.sync_status}</Pill>
                  </div>
                ))}
              </div>
            )}
          </Panel>
        </div>
      </div>

      <Dialog open={showNew} onOpenChange={setShowNew}>
        <DialogContent>
          <DialogHeader><DialogTitle>Register biometric device</DialogTitle></DialogHeader>
          <div className="grid gap-3">
            <div className="space-y-1"><Label>Device name</Label><Input value={form.device_name} onChange={(e) => setForm({ ...form, device_name: e.target.value })} placeholder="e.g. Main Gate Terminal" /></div>
            <div className="space-y-1"><Label>Serial number</Label><Input value={form.serial_no} onChange={(e) => setForm({ ...form, serial_no: e.target.value })} /></div>
            <div className="space-y-1"><Label>Location</Label><Input value={form.location} onChange={(e) => setForm({ ...form, location: e.target.value })} /></div>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setShowNew(false)}>Cancel</Button>
            <Button disabled={addDeviceMut.isPending || !form.device_name.trim() || !form.serial_no.trim()} onClick={() => addDeviceMut.mutate()}>Register</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </AppShell>
  );
}
