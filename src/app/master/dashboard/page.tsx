import type { Metadata } from "next";
import { Suspense } from "react";
import { MasterDashboardPage } from "@/views/master-dashboard-page";

export const metadata: Metadata = { title: "Master Franchise Dashboard — The Centennial Network" };
export default function Page() { return <Suspense fallback={null}><MasterDashboardPage /></Suspense>; }
