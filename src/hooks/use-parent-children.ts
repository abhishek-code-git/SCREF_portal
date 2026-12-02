"use client";

import { useMemo, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { useSchoolContext } from "@/hooks/use-school";
import { supabase } from "@/integrations/supabase/client";

export type LinkedChild = {
  id: string;
  school_id: string;
  school_name: string;
  class_id: string;
  class_name: string;
  age_group_name: string;
  full_name: string;
  roll_no: number;
  admission_no: string | null;
  admitted_on: string;
  date_of_birth: string | null;
  gender: string | null;
  status: string;
  allergies: string;
  medical_notes: string;
  emergency_contact_name: string;
  emergency_contact_phone: string;
  parent_name: string;
  parent_phone: string;
  guardian_name: string;
  guardian_phone: string;
  guardian_email: string;
  relationship: string;
  is_primary: boolean;
  teacher_names: string[];
  teacher_user_ids: string[];
};

export function formatChildAge(dob: string | null): string {
  if (!dob) return "Age not recorded";
  const birth = new Date(`${dob}T00:00:00`);
  if (Number.isNaN(birth.getTime())) return "Age not recorded";
  const now = new Date();
  let months = (now.getFullYear() - birth.getFullYear()) * 12 + (now.getMonth() - birth.getMonth());
  if (now.getDate() < birth.getDate()) months -= 1;
  if (months < 0) return "Age not recorded";
  const years = Math.floor(months / 12);
  const rem = months % 12;
  if (years === 0) return `${rem} mo`;
  return rem > 0 ? `${years} yr ${rem} mo` : `${years} yr`;
}

export function useParentChildren() {
  const { user, activeRole, activeSchool } = useSchoolContext();
  const [selectedId, setSelectedId] = useState<string>("");

  const query = useQuery<LinkedChild[], Error>({
    queryKey: ["parent-linked-children", user?.id, activeSchool?.id],
    enabled: !!user && activeRole === "parent",
    queryFn: async () => {
      const { data: links, error: linkErr } = await supabase
        .from("parent_student_links")
        .select("student_id,relationship,is_primary,school_id")
        .eq("parent_user_id", user!.id)
        .eq("status", "active");
      if (linkErr) throw linkErr;
      if (!links || links.length === 0) return [];

      const studentIds = links.map((l) => l.student_id);
      const { data: students, error: stuErr } = await supabase
        .from("students")
        .select("id,school_id,class_id,full_name,roll_no,admission_no,admitted_on,date_of_birth,gender,status,allergies,medical_notes,emergency_contact_name,emergency_contact_phone,parent_name,parent_phone,guardian_name,guardian_phone,guardian_email")
        .in("id", studentIds)
        .order("full_name");
      if (stuErr) throw stuErr;
      if (!students || students.length === 0) return [];

      const schoolIds = [...new Set(students.map((s) => s.school_id))];
      const classIds = [...new Set(students.map((s) => s.class_id))];

      const [{ data: schools }, { data: classes }, { data: assignments }] = await Promise.all([
        supabase.from("schools").select("id,name").in("id", schoolIds),
        supabase.from("classes").select("id,name,section,age_group_id").in("id", classIds),
        supabase.from("class_teacher_assignments").select("class_id,teacher_user_id").in("class_id", classIds),
      ]);

      const ageGroupIds = [...new Set((classes ?? []).map((c) => c.age_group_id).filter(Boolean) as string[])];
      const { data: ageGroups } = ageGroupIds.length
        ? await supabase.from("age_groups").select("id,name").in("id", ageGroupIds)
        : { data: [] as { id: string; name: string }[] };

      const teacherIds = [...new Set((assignments ?? []).map((a) => a.teacher_user_id))];
      const { data: teacherProfiles } = teacherIds.length
        ? await supabase.from("profiles").select("user_id,full_name").in("user_id", teacherIds)
        : { data: [] as { user_id: string; full_name: string }[] };

      const schoolMap = new Map((schools ?? []).map((s) => [s.id, s.name]));
      const agMap = new Map((ageGroups ?? []).map((a) => [a.id, a.name]));
      const classMap = new Map((classes ?? []).map((c) => [c.id, c]));
      const linkMap = new Map(links.map((l) => [l.student_id, l]));
      const profileMap = new Map((teacherProfiles ?? []).map((p) => [p.user_id, p.full_name]));

      return students.map((s) => {
        const cls = classMap.get(s.class_id);
        const link = linkMap.get(s.id);
        const classTeachers = (assignments ?? []).filter((a) => a.class_id === s.class_id);
        return {
          id: s.id,
          school_id: s.school_id,
          school_name: schoolMap.get(s.school_id) ?? "School",
          class_id: s.class_id,
          class_name: cls ? `${cls.name}${cls.section ? ` · ${cls.section}` : ""}` : "Unassigned",
          age_group_name: cls?.age_group_id ? (agMap.get(cls.age_group_id) ?? "") : "",
          full_name: s.full_name,
          roll_no: s.roll_no,
          admission_no: s.admission_no,
          admitted_on: s.admitted_on,
          date_of_birth: s.date_of_birth,
          gender: s.gender,
          status: s.status,
          allergies: s.allergies,
          medical_notes: s.medical_notes,
          emergency_contact_name: s.emergency_contact_name,
          emergency_contact_phone: s.emergency_contact_phone,
          parent_name: s.parent_name,
          parent_phone: s.parent_phone,
          guardian_name: s.guardian_name,
          guardian_phone: s.guardian_phone,
          guardian_email: s.guardian_email,
          relationship: link?.relationship ?? "Parent",
          is_primary: !!link?.is_primary,
          teacher_names: classTeachers.map((t) => profileMap.get(t.teacher_user_id) || "Classroom Teacher"),
          teacher_user_ids: classTeachers.map((t) => t.teacher_user_id),
        };
      });
    },
  });

  const children = useMemo(() => query.data ?? [], [query.data]);
  const activeChild = useMemo(() => {
    if (!children.length) return null;
    if (selectedId) {
      const found = children.find((c) => c.id === selectedId);
      if (found) return found;
    }
    return children.find((c) => c.is_primary) ?? children[0];
  }, [children, selectedId]);

  return {
    children,
    activeChild,
    setActiveChildId: setSelectedId,
    isLoading: query.isPending,
    error: query.error?.message ?? null,
    refetch: query.refetch,
  };
}
