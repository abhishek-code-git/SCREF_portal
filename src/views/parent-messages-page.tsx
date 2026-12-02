"use client";

import { useEffect, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Send } from "lucide-react";
import { toast } from "sonner";
import { AppShell } from "@/components/app-shell";
import { Panel, Pill } from "@/components/kit";
import { ParentChildBar } from "@/components/parent-child-bar";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { useParentChildren } from "@/hooks/use-parent-children";
import { useSchoolContext } from "@/hooks/use-school";
import { supabase } from "@/integrations/supabase/client";

type MsgRow = {
  id: string;
  sender_user_id: string;
  recipient_user_id: string | null;
  sender_role: string;
  subject: string;
  body: string;
  read_at: string | null;
  created_at: string;
};

export function ParentMessagesPage() {
  const { user, activeRole, ready, error } = useSchoolContext();
  const { children, activeChild, setActiveChildId, isLoading, error: childErr } = useParentChildren();
  const queryClient = useQueryClient();
  const [recipientId, setRecipientId] = useState("");
  const [subject, setSubject] = useState("");
  const [body, setBody] = useState("");

  const messagesQuery = useQuery<MsgRow[], Error>({
    queryKey: ["parent-teacher-messages", activeChild?.id, user?.id],
    enabled: !!activeChild && !!user,
    queryFn: async () => {
      const { data, error: e } = await supabase
        .from("parent_teacher_messages")
        .select("id,sender_user_id,recipient_user_id,sender_role,subject,body,read_at,created_at")
        .eq("student_id", activeChild!.id)
        .order("created_at", { ascending: false })
        .limit(60);
      if (e) throw e;
      return (data ?? []) as MsgRow[];
    },
  });

  // Mark incoming messages as read when viewed
  useEffect(() => {
    if (!user || !messagesQuery.data?.length) return;
    const unreadIds = messagesQuery.data
      .filter((m) => !m.read_at && m.sender_user_id !== user.id)
      .map((m) => m.id);
    if (!unreadIds.length) return;
    supabase
      .from("parent_teacher_messages")
      .update({ read_at: new Date().toISOString() })
      .in("id", unreadIds)
      .then(() => {
        void queryClient.invalidateQueries({ queryKey: ["parent-home-overview"] });
      });
  }, [messagesQuery.data, user, queryClient]);

  const sendMut = useMutation({
    mutationFn: async () => {
      if (!activeChild || !user) return;
      const { error: e } = await supabase.from("parent_teacher_messages").insert({
        school_id: activeChild.school_id,
        student_id: activeChild.id,
        sender_user_id: user.id,
        recipient_user_id: recipientId || (activeChild.teacher_user_ids[0] ?? null),
        sender_role: "parent",
        subject: subject.trim(),
        body: body.trim(),
      });
      if (e) throw e;
    },
    onSuccess: async () => {
      toast.success("Message sent to school.");
      setSubject("");
      setBody("");
      await queryClient.invalidateQueries({ queryKey: ["parent-teacher-messages", activeChild?.id, user?.id] });
    },
    onError: (e: Error) => toast.error(e.message),
  });

  if (!ready || isLoading) return <AppShell title="Messages"><div className="surface-panel h-40 animate-pulse" /></AppShell>;
  if (error || childErr) return <AppShell title="Messages"><Panel title="Access unavailable">{error ?? childErr}</Panel></AppShell>;
  if (activeRole !== "parent") return <AppShell title="Messages"><Panel title="Parent account required">Select your parent membership.</Panel></AppShell>;
  if (!activeChild) return <AppShell title="Messages"><Panel title="No linked children">Ask your school administrator to link your child.</Panel></AppShell>;

  return (
    <AppShell title="Parent–Teacher Messages" subtitle="Private child-specific communication with authorized teachers & principal">
      <div className="space-y-6">
        <ParentChildBar childrenList={children} activeChild={activeChild} onSelect={setActiveChildId} />

        <div className="grid gap-4 lg:grid-cols-[1fr_1.4fr]">
          <Panel title="New Message" subtitle={`Regarding ${activeChild.full_name}`}>
            <div className="space-y-3">
              <div className="space-y-1">
                <label className="text-xs font-medium text-muted-foreground">Recipient</label>
                <select
                  value={recipientId}
                  onChange={(e) => setRecipientId(e.target.value)}
                  className="h-10 w-full rounded-md border border-input bg-background px-3 text-sm"
                >
                  <option value="">Class Teacher / School Office</option>
                  {activeChild.teacher_user_ids.map((tid, idx) => (
                    <option key={tid} value={tid}>{activeChild.teacher_names[idx] || "Classroom Teacher"}</option>
                  ))}
                </select>
              </div>
              <div className="space-y-1">
                <label className="text-xs font-medium text-muted-foreground">Subject (optional)</label>
                <Input placeholder="e.g., Pickup timing or lunch question" value={subject} onChange={(e) => setSubject(e.target.value)} />
              </div>
              <div className="space-y-1">
                <label className="text-xs font-medium text-muted-foreground">Message</label>
                <Textarea rows={4} placeholder="Write a message to your child's teacher…" value={body} onChange={(e) => setBody(e.target.value)} />
              </div>
              <Button className="w-full" disabled={sendMut.isPending || !body.trim()} onClick={() => sendMut.mutate()}>
                <Send className="mr-2 h-4 w-4" />{sendMut.isPending ? "Sending…" : "Send Message"}
              </Button>
            </div>
          </Panel>

          <Panel title="Conversation History" subtitle={`${messagesQuery.data?.length ?? 0} message(s)`}>
            {messagesQuery.isPending ? (
              <p className="text-sm text-muted-foreground">Loading messages…</p>
            ) : (messagesQuery.data?.length ?? 0) === 0 ? (
              <p className="py-8 text-center text-sm text-muted-foreground">No messages yet for {activeChild.full_name}.</p>
            ) : (
              <ul className="space-y-3">
                {messagesQuery.data!.map((m) => {
                  const mine = m.sender_user_id === user?.id;
                  return (
                    <li key={m.id} className={`rounded-lg border p-3 text-sm ${mine ? "border-primary/30 bg-primary/5" : "border-border bg-surface"}`}>
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div className="flex items-center gap-2">
                          <Pill tone={mine ? "navy" : "muted"}>{mine ? "You" : m.sender_role.replace(/_/g, " ")}</Pill>
                          {m.subject && <span className="font-medium">{m.subject}</span>}
                        </div>
                        <span className="text-[11px] text-muted-foreground">
                          {new Date(m.created_at).toLocaleString("en-IN", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" })}
                          {mine && (m.read_at ? " · Read" : " · Sent")}
                        </span>
                      </div>
                      <p className="mt-2 whitespace-pre-wrap text-xs leading-relaxed">{m.body}</p>
                    </li>
                  );
                })}
              </ul>
            )}
          </Panel>
        </div>
      </div>
    </AppShell>
  );
}
