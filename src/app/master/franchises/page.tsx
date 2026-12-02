import type { Metadata } from "next";
import { Suspense } from "react";
import { MasterFranchisesPage } from "@/views/master-franchises-page";

export const metadata: Metadata = { title: "Franchises — Master Network" };
export default function Page() { return <Suspense fallback={null}><MasterFranchisesPage /></Suspense>; }
