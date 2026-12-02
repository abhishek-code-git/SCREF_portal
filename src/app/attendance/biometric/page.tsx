import type { Metadata } from "next";
import { BiometricPage } from "@/views/biometric-page";

export const metadata: Metadata = {
  title: "Biometric Attendance — The Centennial School",
};

export default function Page() {
  return <BiometricPage />;
}
