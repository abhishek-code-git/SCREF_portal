import type { Metadata } from "next";
import { DevelopmentPage } from "@/views/development-page";

export const metadata: Metadata = {
  title: "Child Development — Centre Director",
};

export default function Page() {
  return <DevelopmentPage />;
}
