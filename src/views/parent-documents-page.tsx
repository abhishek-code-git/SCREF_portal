"use client";

import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { CheckCircle2, Download, FileUp } from "lucide-react";
import { toast } from "sonner";
import { AppShell } from "@/components/app-shell";
import { Panel, Pill } from "@/components/kit";
import { ParentChildBar } from "@/components/parent-child-bar";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { useParentChildren } from "@/hooks/use-parent-children";
import { useSchoolContext } from "@/hooks/use-school";
import { supabase } from "@/integrations/supabase/client";

type ConsentRow = { id: string; consent_type: string; title: string; granted: boolean; signed_at: string | null; notes: string };
type DocRow = { id: string; title: string; doc_type: string; file_name: string; mime_type: string; size_bytes: number; created_at: string };

const ALLOWED_TYPES = ["application/pdf", "image/jpeg", "image/png", "image/webp"];

export function ParentDocumentsPage() {
  const { user, activeRole, ready, error } = useSchoolContext();
  const { children, activeChild, setActiveChildId, isLoading, error: childErr } = useParentChildren();
  const queryClient = useQueryClient();

  const [docTitle, setDocTitle] = useState("");
  const [docType, setDocType] = useState("admission");
  const [file, setFile] = useState<File | null>(null);

  const query = useQuery({
    queryKey: ["parent-docs-consents", activeChild?.id],
    enabled: !!activeChild,
    queryFn: async () => {
      const [consentsRes, docsRes] = await Promise.all([
        supabase
          .from("consent_records")
          .select("id,consent_type,title,granted,signed_at,notes")
          .eq("student_id", activeChild!.id)
          .order("created_at", { ascending: false }),
        supabase
          .from("student_documents")
          .select("id,title,doc_type,file_name,mime_type,size_bytes,created_at")
          .eq("student_id", activeChild!.id)
          .eq("parent_visible", true)
          .order("created_at", { ascending: false }),
      ]);
      if (consentsRes.error) throw consentsRes.error;
      if (docsRes.error) throw docsRes.error;
      return {
        consents: (consentsRes.data ?? []) as ConsentRow[],
        documents: (docsRes.data ?? []) as DocRow[],
      };
    },
  });

  const signConsentMut = useMutation({
    mutationFn: async ({ id, granted }: { id: string; granted: boolean }) => {
      const { error: e } = await supabase
        .from("consent_records")
        .update({ granted, parent_user_id: user?.id ?? null, signed_at: new Date().toISOString() })
        .eq("id", id);
      if (e) throw e;
    },
    onSuccess: async () => {
      toast.success("Consent preference saved.");
      await queryClient.invalidateQueries({ queryKey: ["parent-docs-consents", activeChild?.id] });
    },
    onError: (e: Error) => toast.error(e.message),
  });

  const uploadMut = useMutation({
    mutationFn: async () => {
      if (!activeChild || !file) throw new Error("Select a file first.");
      if (!ALLOWED_TYPES.includes(file.type)) throw new Error("Allowed file types: PDF, JPEG, PNG, WEBP.");
      if (file.size > 5 * 1024 * 1024) throw new Error("Maximum file size is 5 MB.");

      const { data: sessionData } = await supabase.auth.getSession();
      const token = sessionData.session?.access_token;
      const signRes = await fetch("/api/documents/sign", {
        method: "POST",
        headers: { "Content-Type": "application/json", ...(token ? { Authorization: `Bearer ${token}` } : {}) },
        body: JSON.stringify({
          action: "upload_url",
          student_id: activeChild.id,
          file_name: file.name,
          mime_type: file.type,
          size_bytes: file.size,
        }),
      });
      const signJson = await signRes.json();
      if (!signRes.ok) throw new Error(signJson.error ?? "Unable to prepare upload.");

      const putRes = await fetch(signJson.signed_url, {
        method: "PUT",
        headers: { "Content-Type": file.type },
        body: file,
      });
      if (!putRes.ok) throw new Error("File upload to private storage failed.");

      const { error: metaErr } = await supabase.from("student_documents").insert({
        school_id: activeChild.school_id,
        student_id: activeChild.id,
        title: docTitle.trim() || file.name,
        doc_type: docType,
        storage_path: signJson.storage_path,
        file_name: file.name,
        mime_type: file.type,
        size_bytes: file.size,
        parent_visible: true,
      });
      if (metaErr) throw metaErr;
    },
    onSuccess: async () => {
      toast.success("Document uploaded securely.");
      setDocTitle("");
      setFile(null);
      await queryClient.invalidateQueries({ queryKey: ["parent-docs-consents", activeChild?.id] });
    },
    onError: (e: Error) => toast.error(e.message),
  });

  const downloadDoc = async (docId: string) => {
    try {
      const { data: sessionData } = await supabase.auth.getSession();
      const token = sessionData.session?.access_token;
      const res = await fetch("/api/documents/sign", {
        method: "POST",
        headers: { "Content-Type": "application/json", ...(token ? { Authorization: `Bearer ${token}` } : {}) },
        body: JSON.stringify({ action: "download_url", document_id: docId }),
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error ?? "Unable to open document.");
      window.open(json.signed_url, "_blank", "noopener,noreferrer");
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Unable to open document.");
    }
  };

  if (!ready || isLoading) return <AppShell title="Documents & Consents"><div className="surface-panel h-40 animate-pulse" /></AppShell>;
  if (error || childErr) return <AppShell title="Documents & Consents"><Panel title="Access unavailable">{error ?? childErr}</Panel></AppShell>;
  if (activeRole !== "parent") return <AppShell title="Documents & Consents"><Panel title="Parent account required">Select your parent membership.</Panel></AppShell>;
  if (!activeChild) return <AppShell title="Documents & Consents"><Panel title="No linked children">Ask your school administrator to link your child.</Panel></AppShell>;

  return (
    <AppShell title="Documents & Consents" subtitle="Private child records, consent forms & secure uploads">
      <div className="space-y-6">
        <ParentChildBar childrenList={children} activeChild={activeChild} onSelect={setActiveChildId} />

        <div className="grid gap-4 lg:grid-cols-2">
          <Panel title="School Consent Forms" subtitle="Review and sign permissions for your child">
            {query.isPending ? (
              <p className="text-sm text-muted-foreground">Loading consents…</p>
            ) : (query.data?.consents.length ?? 0) === 0 ? (
              <p className="py-6 text-center text-sm text-muted-foreground">No consent forms requested right now.</p>
            ) : (
              <ul className="space-y-3">
                {query.data!.consents.map((c) => (
                  <li key={c.id} className="rounded-lg border border-border bg-surface p-3 text-sm">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div>
                        <p className="font-semibold">{c.title}</p>
                        <p className="text-xs text-muted-foreground">{c.consent_type.replace(/_/g, " ")}{c.signed_at ? ` · Signed ${new Date(c.signed_at).toLocaleDateString("en-IN")}` : ""}</p>
                      </div>
                      <Pill tone={c.granted ? "navy" : "muted"}>{c.granted ? "Granted" : "Pending / Declined"}</Pill>
                    </div>
                    {c.notes && <p className="mt-1.5 text-xs text-muted-foreground">{c.notes}</p>}
                    <div className="mt-2.5 flex gap-2">
                      <Button size="sm" variant={c.granted ? "outline" : "default"} disabled={signConsentMut.isPending} onClick={() => signConsentMut.mutate({ id: c.id, granted: true })}>
                        <CheckCircle2 className="mr-1.5 h-3.5 w-3.5" />Grant Consent
                      </Button>
                      {c.granted && (
                        <Button size="sm" variant="outline" disabled={signConsentMut.isPending} onClick={() => signConsentMut.mutate({ id: c.id, granted: false })}>
                          Revoke
                        </Button>
                      )}
                    </div>
                  </li>
                ))}
              </ul>
            )}
          </Panel>

          <Panel title="Upload Child Document" subtitle="PDF, JPEG, PNG or WEBP (max 5 MB, stored privately)">
            <div className="space-y-3">
              <div className="space-y-1">
                <Label>Document Title</Label>
                <Input placeholder="e.g., Birth Certificate or Immunization Card" value={docTitle} onChange={(e) => setDocTitle(e.target.value)} />
              </div>
              <div className="space-y-1">
                <Label>Document Type</Label>
                <select value={docType} onChange={(e) => setDocType(e.target.value)} className="h-10 w-full rounded-md border border-input bg-background px-3 text-sm">
                  <option value="admission">Admission Document</option>
                  <option value="medical">Medical / Immunization Record</option>
                  <option value="pickup_id">Authorized Pickup ID</option>
                  <option value="consent">Signed Consent Form</option>
                  <option value="other">Other</option>
                </select>
              </div>
              <div className="space-y-1">
                <Label>Select File</Label>
                <Input type="file" accept=".pdf,.jpg,.jpeg,.png,.webp" onChange={(e) => setFile(e.target.files?.[0] ?? null)} />
              </div>
              <Button className="w-full" disabled={uploadMut.isPending || !file} onClick={() => uploadMut.mutate()}>
                <FileUp className="mr-2 h-4 w-4" />{uploadMut.isPending ? "Uploading…" : "Upload Securely"}
              </Button>
            </div>
          </Panel>
        </div>

        <Panel title="Child Documents" subtitle={`${query.data?.documents.length ?? 0} file(s)`}>
          {(query.data?.documents.length ?? 0) === 0 ? (
            <p className="py-6 text-center text-sm text-muted-foreground">No documents uploaded for {activeChild.full_name} yet.</p>
          ) : (
            <div className="divide-y divide-border">
              {query.data!.documents.map((doc) => (
                <div key={doc.id} className="flex flex-wrap items-center justify-between gap-3 py-3 text-sm">
                  <div>
                    <p className="font-medium">{doc.title}</p>
                    <p className="text-xs text-muted-foreground">
                      {doc.doc_type.replace(/_/g, " ")} · {doc.file_name} · {Math.max(1, Math.round(doc.size_bytes / 1024))} KB
                    </p>
                  </div>
                  <Button size="sm" variant="outline" onClick={() => downloadDoc(doc.id)}>
                    <Download className="mr-1.5 h-3.5 w-3.5" />View
                  </Button>
                </div>
              ))}
            </div>
          )}
        </Panel>
      </div>
    </AppShell>
  );
}
