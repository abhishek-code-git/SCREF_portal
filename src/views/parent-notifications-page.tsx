"use client";

import Link from "next/link";
import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Bell, CheckCheck } from "lucide-react";
import { toast } from "sonner";
import { AppShell } from "@/components/app-shell";
import { Panel, Pill } from "@/components/kit";
import { Button } from "@/components/ui/button";
import { useSchoolContext } from "@/hooks/use-school";
import { supabase } from "@/integrations/supabase/client";

type NotifRow = {
  id: string;
  category: string;
  title: string;
  body: string;
  link_path: string;
  read_at: string | null;
  created_at: string;
};

export function ParentNotificationsPage() {
  const { user, activeRole, ready, error } = useSchoolContext();
  const queryClient = useQueryClient();
  const [filter, setFilter] = useState<"all" | "unread">("all");

  const query = useQuery<NotifRow[], Error>({
    queryKey: ["parent-notifications", user?.id],
    enabled: !!user,
    queryFn: async () => {
      const { data, error: e } = await supabase
        .from("notifications")
        .select("id,category,title,body,link_path,read_at,created_at")
        .eq("user_id", user!.id)
        .order("created_at", { ascending: false })
        .limit(80);
      if (e) throw e;
      return (data ?? []) as NotifRow[];
    },
  });

  const markReadMut = useMutation({
    mutationFn: async (id?: string) => {
      const q = supabase.from("notifications").update({ read_at: new Date().toISOString() }).eq("user_id", user!.id).is("read_at", null);
      const { error: e } = id ? await q.eq("id", id) : await q;
      if (e) throw e;
    },
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: ["parent-notifications", user?.id] });
      await queryClient.invalidateQueries({ queryKey: ["parent-home-overview"] });
    },
    onError: (e: Error) => toast.error(e.message),
  });

  if (!ready) return <AppShell title="Notifications"><div className="surface-panel h-40 animate-pulse" /></AppShell>;
  if (error) return <AppShell title="Notifications"><Panel title="Access unavailable">{error}</Panel></AppShell>;
  if (activeRole !== "parent") return <AppShell title="Notifications"><Panel title="Parent account required">Select your parent membership.</Panel></AppShell>;

  const rows = (query.data ?? []).filter((n) => filter === "all" || !n.read_at);
  const unreadCount = (query.data ?? []).filter((n) => !n.read_at).length;

  return (
    <AppShell
      title="Notifications"
      subtitle={`${unreadCount} unread alert(s)`}
      actions={
        <div className="flex gap-2">
          <Button size="sm" variant={filter === "unread" ? "default" : "outline"} onClick={() => setFilter(filter === "all" ? "unread" : "all")}>
            {filter === "all" ? "Show Unread Only" : "Show All"}
          </Button>
          {unreadCount > 0 && (
            <Button size="sm" variant="outline" disabled={markReadMut.isPending} onClick={() => markReadMut.mutate(undefined)}>
              <CheckCheck className="mr-1.5 h-4 w-4" />Mark All Read
            </Button>
          )}
        </div>
      }
    >
      <Panel title="Alert Feed">
        {query.isPending ? (
          <p className="text-sm text-muted-foreground">Loading notifications…</p>
        ) : rows.length === 0 ? (
          <div className="py-10 text-center text-sm text-muted-foreground">
            <Bell className="mx-auto mb-2 h-7 w-7 opacity-50" />
            {filter === "unread" ? "No unread notifications." : "No notifications yet."}
          </div>
        ) : (
          <ul className="divide-y divide-border">
            {rows.map((n) => (
              <li key={n.id} className="flex flex-wrap items-start justify-between gap-3 py-3 text-sm">
                <div>
                  <div className="flex items-center gap-2">
                    <span className="font-semibold">{n.title}</span>
                    <Pill tone={n.read_at ? "muted" : "red"}>{n.read_at ? n.category.replace("_", " ") : "New"}</Pill>
                  </div>
                  {n.body && <p className="mt-1 text-xs text-muted-foreground">{n.body}</p>}
                  <p className="mt-1 text-[11px] text-muted-foreground">{new Date(n.created_at).toLocaleString("en-IN")}</p>
                </div>
                <div className="flex items-center gap-2">
                  {n.link_path && (
                    <Button size="sm" variant="outline" asChild onClick={() => { if (!n.read_at) markReadMut.mutate(n.id); }}>
                      <Link href={n.link_path}>Open</Link>
                    </Button>
                  )}
                  {!n.read_at && (
                    <Button size="sm" variant="ghost" onClick={() => markReadMut.mutate(n.id)}>Mark Read</Button>
                  )}
                </div>
              </li>
            ))}
          </ul>
        )}
      </Panel>
    </AppShell>
  );
}
