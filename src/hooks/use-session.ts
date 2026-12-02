import { useEffect } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import type { User } from "@supabase/supabase-js";
import { supabase } from "@/integrations/supabase/client";

export function useSessionUser() {
  const queryClient = useQueryClient();

  useEffect(() => {
    const { data: listener } = supabase.auth.onAuthStateChange((_event, session) => {
      queryClient.setQueryData(["auth-user"], session?.user ?? null);
      void queryClient.invalidateQueries({ queryKey: ["school-context"] });
      void queryClient.invalidateQueries({ queryKey: ["profile"] });
    });
    return () => { listener.subscription.unsubscribe(); };
  }, [queryClient]);

  const query = useQuery<User | null, Error>({
    queryKey: ["auth-user"],
    queryFn: async () => {
      const { data, error } = await supabase.auth.getUser();
      if (error) {
        if (/auth session missing/i.test(error.message)) return null;
        throw error;
      }
      return data.user;
    },
    staleTime: 60_000,
  });
  return { user: query.data ?? null, ready: !query.isPending, error: query.error?.message ?? null };
}
