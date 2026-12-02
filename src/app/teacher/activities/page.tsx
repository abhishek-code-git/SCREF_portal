import type { Metadata } from "next";
import { TeacherActivitiesPage } from "@/views/teacher-activities-page";

export const metadata: Metadata = { title: "Daily Activities — Classroom" };
export default function Page() { return <TeacherActivitiesPage />; }
