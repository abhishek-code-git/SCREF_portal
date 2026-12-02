import { supabase } from "@/integrations/supabase/client";
import type { AppRole } from "@/hooks/use-school";

export type InviteUserPayload = {
  email: string;
  full_name: string;
  phone?: string | undefined;
  role: AppRole;
  scope_kind: "global" | "school" | "master" | "franchise";
  scope_id?: string | undefined;
  resend?: boolean | undefined;
};

export type InviteUserResponse = {
  ok: true;
  user_id: string;
  invited: boolean;
  existing_account: boolean;
  membership_created: boolean;
  status_label: string;
};

export async function inviteUser(payload: InviteUserPayload): Promise<InviteUserResponse> {
  const { data, error } = await supabase.auth.getSession();
  if (error || !data.session?.access_token) throw new Error("Your session has expired. Sign in again and retry.");
  const response = await fetch("/api/admin/invite-user", {
    method: "POST",
    headers: { "Content-Type": "application/json", Authorization: `Bearer ${data.session.access_token}` },
    body: JSON.stringify(payload),
  });
  const result = await response.json().catch(() => ({})) as Partial<InviteUserResponse> & { error?: string };
  if (!response.ok || !result.ok || !result.user_id || typeof result.invited !== "boolean") {
    throw new Error(result.error ?? "Unable to invite this person.");
  }
  return {
    ok: true,
    user_id: result.user_id,
    invited: result.invited,
    existing_account: !!result.existing_account,
    membership_created: result.membership_created ?? true,
    status_label: result.status_label ?? (result.invited ? "Invitation sent" : "Membership assigned"),
  };
}
