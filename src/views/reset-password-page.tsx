"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { supabase } from "@/integrations/supabase/client";

export function ResetPage() {
  const router = useRouter();
  const [pw, setPw] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [recoveryReady, setRecoveryReady] = useState(false);
  const [inviteLink, setInviteLink] = useState(false);
  const [checkingRecovery, setCheckingRecovery] = useState(true);
  const [recoveryError, setRecoveryError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    let active = true;
    const hashParams = new URLSearchParams(window.location.hash.slice(1));
    const searchParams = new URLSearchParams(window.location.search);
    const type = hashParams.get("type") ?? searchParams.get("type");
    const code = searchParams.get("code");
    const tokenHash = searchParams.get("token_hash");
    const errorDesc = hashParams.get("error_description") ?? searchParams.get("error_description");
    setInviteLink(type === "invite");

    const { data: listener } = supabase.auth.onAuthStateChange((event, session) => {
      if (!active) return;
      if (event === "PASSWORD_RECOVERY" || (event === "SIGNED_IN" && !!session)) {
        setRecoveryReady(true);
        setRecoveryError(null);
        setCheckingRecovery(false);
      }
    });

    void (async () => {
      try {
        if (errorDesc) {
          if (!active) return;
          setRecoveryError(errorDesc);
          setCheckingRecovery(false);
          return;
        }
        if (code) {
          const { error } = await supabase.auth.exchangeCodeForSession(code);
          if (error) throw error;
        } else if (tokenHash && (type === "invite" || type === "recovery" || type === "email")) {
          const { error } = await supabase.auth.verifyOtp({ token_hash: tokenHash, type });
          if (error) throw error;
        }
        const { data, error } = await supabase.auth.getSession();
        if (!active) return;
        if (error) throw error;
        setRecoveryReady(!!data.session);
      } catch (cause) {
        if (!active) return;
        setRecoveryError(cause instanceof Error ? cause.message : "Unable to verify this recovery link.");
      } finally {
        if (active) setCheckingRecovery(false);
      }
    })();

    return () => {
      active = false;
      listener.subscription.unsubscribe();
    };
  }, []);

  return (
    <div className="flex min-h-screen items-center justify-center bg-background px-5">
      <form
        className="surface-panel w-full max-w-sm space-y-4 p-7"
        onSubmit={async (e) => {
          e.preventDefault();
          if (!recoveryReady) { toast.error("Open the password reset link from your email first."); return; }
          if (pw !== confirmPassword) { toast.error("Passwords do not match"); return; }
          setLoading(true);
          try {
            const { error } = await supabase.auth.updateUser({ password: pw });
            if (error) throw error;
            toast.success("Password updated. You can now sign in with your new password.");
            await supabase.auth.signOut();
            router.replace("/login");
          } catch (error) {
            toast.error(error instanceof Error ? error.message : "Unable to update your password.");
          } finally {
            setLoading(false);
          }
        }}
      >
        <h1 className="font-display text-xl font-semibold">{inviteLink ? "Set your password" : "Set a new password"}</h1>
        {checkingRecovery && <p className="text-sm text-muted-foreground">Checking your invitation or recovery link…</p>}
        {!checkingRecovery && !recoveryReady && (
          <p className="text-sm text-muted-foreground">
            This password link is missing, expired, or invalid. Request a new password reset email or ask Central Admin to resend your invitation.
          </p>
        )}
        {recoveryError && <p className="break-words text-xs text-destructive">{recoveryError}</p>}
        <Input type="password" minLength={8} autoComplete="new-password" required value={pw} onChange={(e) => setPw(e.target.value)} placeholder="New password (min 8 chars)" disabled={!recoveryReady} />
        <Input type="password" minLength={8} autoComplete="new-password" required value={confirmPassword} onChange={(e) => setConfirmPassword(e.target.value)} placeholder="Confirm new password" disabled={!recoveryReady} />
        <Button type="submit" className="w-full" disabled={!recoveryReady || loading}>{loading ? "Please wait…" : inviteLink ? "Set password" : "Update password"}</Button>
        <p className="text-center text-xs text-muted-foreground"><Link href="/login" className="hover:underline">Back to sign in</Link></p>
      </form>
    </div>
  );
}
