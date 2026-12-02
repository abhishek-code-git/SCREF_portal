import type { Metadata } from "next";
import { TeacherCarePage } from "@/views/teacher-care-page";

export const metadata: Metadata = { title: "Daily Care Log — Classroom" };
export default function Page() { return <TeacherCarePage />; }
