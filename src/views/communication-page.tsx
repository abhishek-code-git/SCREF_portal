"use client";

import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Save, Send } from "lucide-react";
import { toast } from "sonner";
import { AppShell } from "@/components/app-shell";
import { Panel, Pill, ReadOnlyBanner } from "@/components/kit";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { useSchoolContext, useSchoolWritable } from "@/hooks/use-school";
import { supabase } from "@/integrations/supabase/client";

type LogRow = { id: string; channel: string; audience: string; subject: string; message: string; status: string; provider_note: string; created_at: string };

export function CommunicationPage() {
  const { activeSchool, ready, error } = useSchoolContext();
  const { isWritable } = useSchoolWritable(activeSchool?.id);
  const queryClient = useQueryClient();

  const [channel, setChannel] = useState<"in_app" | "sms" | "whatsapp" | "email">("in_app");
  const [audience, setAudience] = useState("parents");
  const [subject, setSubject] = useState("");
  const [message, setMessage] = useState("");

  const logsQuery = useQuery<LogRow[], Error>({
    queryKey: ["communication-logs", activeSchool?.id],
    enabled: !!activeSchool,
    queryFn: async () => {
      const { data, error: e } = await supabase.from("communication_logs").select("id,channel,audience,subject,message,status,provider_note,created_at").eq("school_id", activeSchool!.id).order("created_at", { ascending: false }).limit(50);
      if (e) throw e;
      return (data ?? []) as LogRow[];
    },
  });

  const dispatchMut = useMutation({
    mutationFn: async (mode: "draft" | "send") => {
      const { data: session } = await supabase.auth.getSession();
      const token = session.session?.access_token;
      if (!token) throw new Error("Session expired.");
      const res = await fetch("/api/communication/send", {
        method: "POST",
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` },
        body: JSON.stringify({ school_id: activeSchool!.id, channel, audience, subject, message, mode }),
      });
      const json = await res.json().catch(() => ({})) as { error?: string; log?: LogRow };
      if (!res.ok) throw new Error(json.error ?? "Unable to save message.");
      return json.log;
    },
    onSuccess: async (log) => {
      setSubject("");
      setMessage("");
      toast.success(log?.status === "queued" ? "Saved as queued (external provider credentials not configured)." : log?.status === "draft" ? "Draft saved." : "Message dispatched.");
      await queryClient.invalidateQueries({ queryKey: ["communication-logs", activeSchool?.id] });
    },
    onError: (e: Error) => toast.error(e.message),
  });

  if (!ready) return <AppShell title="Communication"><div className="surface-panel h-40 animate-pulse" /></AppShell>;
  if (error) return <AppShell title="Communication"><Panel title="Access unavailable">{error}</Panel></AppShell>;
  if (!activeSchool) return <AppShell title="Communication"><Panel title="No school selected">Select a school workspace.</Panel></AppShell>;

  return (
    <AppShell title="Communication Centre" subtitle={`${activeSchool.name} · In-app, SMS, WhatsApp & Email`}>
      <div className="space-y-6">
        {!isWritable && <ReadOnlyBanner visible />}
        <div className="grid gap-4 lg:grid-cols-2">
          <Panel title="Compose message" subtitle="External SMS/WhatsApp/Email channels queue cleanly until provider keys are set in environment.">
            <div className="space-y-4">
              <div className="grid gap-3 sm:grid-cols-2">
                <div className="space-y-1"><Label>Channel</Label>
                  <select value={channel} onChange={(e) => setChannel(e.target.value as typeof channel)} className="h-10 w-full rounded-md border border-input bg-background px-3 text-sm" disabled={!isWritable}>
                    <option value="in_app">In-App</option>
                    <option value="sms">SMS</option>
                    <option value="whatsapp">WhatsApp</option>
                    <option value="email">Email</option>
                  </select>
                </div>
                <div className="space-y-1"><Label>Audience</Label>
                  <select value={audience} onChange={(e) => setAudience(e.target.value)} className="h-10 w-full rounded-md border border-input bg-background px-3 text-sm" disabled={!isWritable}>
                    <option value="parents">Parents</option>
                    <option value="students">Students</option>
                    <option value="teachers">Teachers</option>
                    <option value="all_staff">All staff</option>
                  </select>
                </div>
              </div>
              <div className="space-y-1"><Label>Subject (optional)</Label><Input value={subject} onChange={(e) => setSubject(e.target.value)} disabled={!isWritable} /></div>
              <div className="space-y-1"><Label>Message</Label><Textarea rows={5} value={message} onChange={(e) => setMessage(e.target.value)} disabled={!isWritable} /></div>
              {isWritable && (
                <div className="flex flex-wrap gap-2">
                  <Button variant="outline" disabled={dispatchMut.isPending || !message.trim()} onClick={() => dispatchMut.mutate("draft")}><Save className="mr-1 h-4 w-4" />Save draft</Button>
                  <Button disabled={dispatchMut.isPending || !message.trim()} onClick={() => dispatchMut.mutate("send")}><Send className="mr-1 h-4 w-4" />Send</Button>
                </div>
              )}
            </div>
          </Panel>

          <Panel title="Communication log">
            {logsQuery.isPending ? <p className="text-sm text-muted-foreground">Loading logs…</p> : (logsQuery.data?.length ?? 0) === 0 ? (
              <p className="py-8 text-center text-sm text-muted-foreground">No messages logged yet.</p>
            ) : (
              <ul className="divide-y divide-border">
                {logsQuery.data!.map((log) => (
                  <li key={log.id} className="space-y-1 py-3 text-sm">
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-medium">{log.subject || log.channel.toUpperCase()} · {log.audience}</span>
                      <Pill tone={log.status === "sent" ? "navy" : log.status === "failed" ? "red" : "muted"}>{log.status}</Pill>
                    </div>
                    <p className="text-xs text-muted-foreground">{log.message}</p>
                    {log.provider_note && <p className="text-[11px] text-muted-foreground">{log.provider_note}</p>}
                  </li>
                ))}
              </ul>
            )}
          </Panel>
        </div>
      </div>
    </AppShell>
  );
}
