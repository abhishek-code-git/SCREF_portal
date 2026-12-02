import type { Metadata } from "next";
import { StudentReportCardPage } from "@/views/student-report-card-page";

export const metadata: Metadata = {
  title: "Report Card — The Centennial School",
};

export default async function Page({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return <StudentReportCardPage studentId={id} />;
}
