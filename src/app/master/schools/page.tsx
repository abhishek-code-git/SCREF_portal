import type { Metadata } from "next";
import { Suspense } from "react";
import { MasterSchoolsPage } from "@/views/master-schools-page";

export const metadata: Metadata = { title: "Schools — Master Network" };
export default function Page() { return <Suspense fallback={null}><MasterSchoolsPage /></Suspense>; }
