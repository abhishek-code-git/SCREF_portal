import type { Metadata } from "next";
import { LeavesPage } from "@/views/leaves-page";

export const metadata: Metadata = {
  title: "Leave Management — The Centennial School",
};

export default function Page() {
  return <LeavesPage />;
}
