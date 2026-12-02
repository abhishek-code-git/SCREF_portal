"use client";

import { useSearchParams } from "next/navigation";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { isCentralRole, useSchoolContext, type OwnedFranchise } from "@/hooks/use-school";
import { supabase } from "@/integrations/supabase/client";

export type FranchiseScope = { id: string; name: string; status: string; master_status: string };
export type FranchiseOverview = {
  school_count: number;
  active_school_count: number;
  pending_school_count: number;
  student_count: number;
  teacher_count: number;
  principal_count: number;
  attendance_today_count: number;
  attendance_today_present: number;
  schools_without_principal: number;
};
export type FranchiseSchool = {
  school_id: string;
  code: string;
  name: string;
  city: string;
  state: string;
  address: string;
  academic_year: string;
  status: string;
  decline_reason: string;
  created_at: string;
  phone: string;
  email: string;
  principal_name: string;
};

const isMissingRpc = (message: string) => /does not exist|schema cache|could not find/i.test(message);

export function useFranchiseScope() {
  const context = useSchoolContext();
  const queryClient = useQueryClient();
  const params = useSearchParams();
  const requestedId = params.get("franchiseId") ?? "";
  const central = context.memberships.some((membership) => isCentralRole(membership.role));
  const masterOwner = context.memberships.some(
    (membership) =>
      (membership.role === "master_franchise_owner" || membership.role === "franchise_owner") &&
      !!membership.master_franchise_id,
  );
  const previewMode = central || (masterOwner && !context.franchiseMemberships.length) || (masterOwner && !!requestedId);
  const franchiseId = previewMode ? requestedId : (context.activeFranchiseId ?? context.franchiseMemberships[0]?.franchise_id ?? "");
  const preview = previewMode && !!franchiseId;

  const scopeQuery = useQuery<FranchiseScope | null, Error>({
    queryKey: ["franchise-dashboard-scope", franchiseId, context.user?.id],
    enabled: !!franchiseId,
    queryFn: async () => {
      const { data, error } = await supabase.rpc("franchise_dashboard_scope", { _franchise_id: franchiseId });
      if (!error) return (data?.[0] as FranchiseScope | undefined) ?? null;
      if (isMissingRpc(error.message)) {
        const { data: f, error: fbError } = await supabase
          .from("franchises")
          .select("id,name,status")
          .eq("id", franchiseId)
          .maybeSingle();
        if (fbError) throw fbError;
        return f ? { id: f.id, name: f.name, status: f.status, master_status: "active" } : null;
      }
      throw error;
    },
  });

  const schoolsQuery = useQuery<FranchiseSchool[], Error>({
    queryKey: ["franchise-schools", franchiseId, context.user?.id],
    enabled: !!franchiseId,
    queryFn: async () => {
      const { data, error } = await supabase.rpc("franchise_schools_list", { _franchise_id: franchiseId });
      if (!error) return (data ?? []) as FranchiseSchool[];
      if (isMissingRpc(error.message)) {
        const { data: rows, error: fbError } = await supabase
          .from("schools")
          .select("id,code,name,city,state,address,academic_year,status,created_at,phone,email,principal_name")
          .eq("franchise_id", franchiseId)
          .order("created_at", { ascending: false });
        if (fbError) throw fbError;
        return (rows ?? []).map((r) => ({
          school_id: r.id,
          code: r.code,
          name: r.name,
          city: r.city,
          state: r.state,
          address: r.address,
          academic_year: r.academic_year,
          status: r.status,
          decline_reason: "",
          created_at: r.created_at,
          phone: r.phone ?? "",
          email: r.email ?? "",
          principal_name: r.principal_name ?? "",
        }));
      }
      throw error;
    },
  });

  const overviewQuery = useQuery<FranchiseOverview | null, Error>({
    queryKey: ["franchise-overview", franchiseId, context.user?.id],
    enabled: !!franchiseId,
    queryFn: async () => {
      const { data, error } = await supabase.rpc("franchise_overview", { _franchise_id: franchiseId });
      if (!error) return (data?.[0] as FranchiseOverview | undefined) ?? null;
      if (isMissingRpc(error.message)) {
        const list = schoolsQuery.data ?? [];
        return {
          school_count: list.length,
          active_school_count: list.filter((s) => s.status === "active").length,
          pending_school_count: list.filter((s) => s.status === "onboarding").length,
          student_count: 0,
          teacher_count: 0,
          principal_count: 0,
          attendance_today_count: 0,
          attendance_today_present: 0,
          schools_without_principal: 0,
        };
      }
      throw error;
    },
  });

  const defaultYearQuery = useQuery<string, Error>({
    queryKey: ["franchise-default-academic-year", franchiseId],
    enabled: !!franchiseId && !preview && scopeQuery.data?.status === "active" && scopeQuery.data?.master_status === "active",
    queryFn: async () => {
      const { data, error } = await supabase
        .from("network_settings")
        .select("setting_value")
        .eq("setting_key", "default_academic_year")
        .maybeSingle();
      if (error) return academicYear();
      return typeof data?.setting_value === "string" && data.setting_value.trim() ? data.setting_value : academicYear();
    },
  });

  const scope = scopeQuery.data ?? null;
  const ownedMeta: OwnedFranchise | null =
    context.myFranchises.find((f) => f.id === franchiseId) ?? null;
  const readOnly = preview || !scope || scope.status !== "active" || scope.master_status !== "active";

  return {
    ...context,
    central,
    masterOwner,
    preview,
    franchiseId,
    scope,
    ownedMeta,
    overview: overviewQuery.data ?? null,
    schools: schoolsQuery.data ?? [],
    defaultAcademicYear: defaultYearQuery.data ?? academicYear(),
    readOnly,
    loading:
      !context.ready ||
      (!!franchiseId && (scopeQuery.isPending || overviewQuery.isPending || schoolsQuery.isPending)),
    error:
      context.error ??
      scopeQuery.error?.message ??
      overviewQuery.error?.message ??
      schoolsQuery.error?.message ??
      defaultYearQuery.error?.message ??
      null,
    refresh: async () => {
      await queryClient.invalidateQueries({ queryKey: ["my-franchises", context.user?.id] });
      await queryClient.invalidateQueries({ queryKey: ["school-context", context.user?.id] });
      await Promise.all([
        scopeQuery.refetch(),
        overviewQuery.refetch(),
        schoolsQuery.refetch(),
        defaultYearQuery.refetch(),
      ]);
    },
  };
}

function academicYear() {
  const year = new Date().getFullYear();
  return `${year}-${String((year + 1) % 100).padStart(2, "0")}`;
}
