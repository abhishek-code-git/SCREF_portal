import type { Metadata } from "next";
import { TeacherUpdatesPage } from "@/views/teacher-updates-page";

export const metadata: Metadata = { title: "Parent Updates — Classroom" };
export default function Page() { return <TeacherUpdatesPage />; }
