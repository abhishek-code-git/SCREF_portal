"use client";

import { useMemo, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { useSchoolContext } from "@/hooks/use-school";
import { supabase } from "@/integrations/supabase/client";

export type PortalStudent = {
  id: string;
  school_id: string;
  school_name: string;
  class_id: string;
  class_name: string;
  full_name: string;
  first_name: string;
  roll_no: number;
};

export function useStudentPortal() {
  const { user, activeRole, activeSchool } = useSchoolContext();
  const isSupervisor = !!activeRole && ["teacher", "school_principal", "franchise_owner", "central_super_admin", "central_ops_admin"].includes(activeRole);
  const isStudent = activeRole === "student";
  const [supervisedId, setSupervisedId] = useState("");

  const query = useQuery<PortalStudent[], Error>({
    queryKey: ["student-portal-roster", user?.id, activeRole, activeSchool?.id],
    enabled: !!user && (isStudent || isSupervisor),
    queryFn: async () => {
      if (isStudent) {
        const { data: stu, error: stuErr } = await supabase
          .from("students")
          .select("id,school_id,class_id,full_name,roll_no")
          .eq("user_id", user!.id)
          .maybeSingle();
        if (stuErr) throw stuErr;
        if (!stu) return [];
        const [{ data: cls }, { data: sch }] = await Promise.all([
          supabase.from("classes").select("name,section").eq("id", stu.class_id).maybeSingle(),
          supabase.from("schools").select("name").eq("id", stu.school_id).maybeSingle(),
        ]);
        return [{
          id: stu.id,
          school_id: stu.school_id,
          school_name: sch?.name ?? "Preschool",
          class_id: stu.class_id,
          class_name: cls ? `${cls.name}${cls.section ? ` · ${cls.section}` : ""}` : "Classroom",
          full_name: stu.full_name,
          first_name: stu.full_name.split(" ")[0] || stu.full_name,
          roll_no: stu.roll_no,
        }];
      }

      if (!activeSchool) return [];
      // Supervised classroom mode: RLS enforces teacher can_access_class or leadership school scope
      const { data: students, error: listErr } = await supabase
        .from("students")
        .select("id,school_id,class_id,full_name,roll_no")
        .eq("school_id", activeSchool.id)
        .eq("status", "active")
        .order("full_name")
        .limit(100);
      if (listErr) throw listErr;
      if (!students || !students.length) return [];

      const classIds = [...new Set(students.map((s) => s.class_id))];
      const { data: classes } = await supabase.from("classes").select("id,name,section").in("id", classIds);
      const clsMap = new Map((classes ?? []).map((c) => [c.id, `${c.name}${c.section ? ` · ${c.section}` : ""}`]));

      return students.map((s) => ({
        id: s.id,
        school_id: s.school_id,
        school_name: activeSchool.name,
        class_id: s.class_id,
        class_name: clsMap.get(s.class_id) ?? "Classroom",
        full_name: s.full_name,
        first_name: s.full_name.split(" ")[0] || s.full_name,
        roll_no: s.roll_no,
      }));
    },
  });

  const roster = useMemo(() => query.data ?? [], [query.data]);
  const activeStudent = useMemo(() => {
    if (!roster.length) return null;
    if (isStudent) return roster[0]; // Students can NEVER switch to another child
    if (supervisedId) {
      const found = roster.find((s) => s.id === supervisedId);
      if (found) return found;
    }
    return roster[0];
  }, [roster, isStudent, supervisedId]);

  return {
    isStudent,
    isSupervisor,
    roster,
    activeStudent,
    setSupervisedStudentId: isSupervisor ? setSupervisedId : undefined,
    isLoading: query.isPending,
    error: query.error?.message ?? null,
  };
}
