import type { Metadata } from "next";
import { OperationsPage } from "@/views/operations-page";

export const metadata: Metadata = {
  title: "Operations & Safety — Centre Director",
};

export default function Page() {
  return <OperationsPage />;
}
