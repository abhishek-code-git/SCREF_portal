import type { Metadata } from "next";
import { TeacherDevelopmentPage } from "@/views/teacher-development-page";

export const metadata: Metadata = { title: "Child Development — Classroom" };
export default function Page() { return <TeacherDevelopmentPage />; }
