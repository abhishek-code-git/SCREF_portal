import type { Metadata } from "next";
import { ActivitiesPage } from "@/views/activities-page";

export const metadata: Metadata = {
  title: "Curriculum & Activities — Centre Director",
};

export default function Page() {
  return <ActivitiesPage />;
}
