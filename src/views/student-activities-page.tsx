"use client";

import { useEffect, useRef, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { CheckCircle2, Eraser, Plus, Sparkles, Volume2 } from "lucide-react";
import { toast } from "sonner";
import { AppShell } from "@/components/app-shell";
import { Panel, Pill } from "@/components/kit";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { useSchoolContext } from "@/hooks/use-school";
import { useStudentPortal } from "@/hooks/use-student-portal";
import { supabase } from "@/integrations/supabase/client";

type ActivityMode = "colors" | "shapes" | "letters" | "numbers" | "story" | "drawing";
type AssignedActivity = { id: string; title: string; activity_type: string; instructions: string; domain: string };

const COLOR_CHALLENGES = [
  { prompt: "Tap the Red Apple!", target: "Red", options: [{ label: "Red", hex: "#ef4444" }, { label: "Blue", hex: "#3b82f6" }, { label: "Green", hex: "#22c55e" }, { label: "Yellow", hex: "#eab308" }] },
  { prompt: "Tap the Blue Sky!", target: "Blue", options: [{ label: "Yellow", hex: "#eab308" }, { label: "Blue", hex: "#3b82f6" }, { label: "Purple", hex: "#a855f7" }, { label: "Red", hex: "#ef4444" }] },
];

const SHAPE_CHALLENGES = [
  { prompt: "Find the Circle!", target: "Circle", options: ["Circle", "Square", "Triangle", "Star"] },
  { prompt: "Find the Triangle!", target: "Triangle", options: ["Square", "Triangle", "Circle", "Star"] },
];

const LETTER_CHALLENGES = [
  { prompt: "Tap the letter A (for Apple)!", target: "A", options: ["A", "B", "C", "M"] },
  { prompt: "Tap the letter S (for Sun)!", target: "S", options: ["T", "P", "S", "L"] },
];

const NUMBER_CHALLENGES = [
  { prompt: "Count the stars: ⭐ ⭐ ⭐", target: "3", options: ["1", "2", "3", "4"] },
  { prompt: "Count the apples: 🍎 🍎 🍎 🍎 🍎", target: "5", options: ["3", "4", "5", "6"] },
];

export function StudentActivitiesPage() {
  const { ready, error } = useSchoolContext();
  const { isStudent, isSupervisor, roster, activeStudent, setSupervisedStudentId, isLoading, error: stuErr } = useStudentPortal();
  const queryClient = useQueryClient();

  const [mode, setMode] = useState<ActivityMode>("colors");
  const [step, setStep] = useState(0);
  const [celebrate, setCelebrate] = useState<string | null>(null);
  const [drawColor, setDrawColor] = useState("#2563eb");
  const [showAssign, setShowAssign] = useState(false);
  const [newAct, setNewAct] = useState({ title: "", activity_type: "colors", instructions: "" });
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const drawingRef = useRef(false);

  const activitiesQuery = useQuery({
    queryKey: ["student-assigned-activities", activeStudent?.id],
    enabled: !!activeStudent,
    queryFn: async () => {
      const s = activeStudent!;
      const [actRes, progRes] = await Promise.all([
        supabase
          .from("student_learning_activities")
          .select("id,title,activity_type,instructions,domain")
          .eq("school_id", s.school_id)
          .eq("is_published", true)
          .or(`class_id.eq.${s.class_id},class_id.is.null`)
          .order("created_at", { ascending: false }),
        supabase
          .from("student_activity_progress")
          .select("activity_id,stars")
          .eq("student_id", s.id),
      ]);
      if (actRes.error) throw actRes.error;
      return {
        assigned: (actRes.data ?? []) as AssignedActivity[],
        completedMap: new Map((progRes.data ?? []).map((p) => [p.activity_id, p.stars])),
      };
    },
  });

  const completeAssignedMut = useMutation({
    mutationFn: async (activityId: string) => {
      if (!activeStudent) return;
      const { error: e } = await supabase.from("student_activity_progress").upsert(
        {
          school_id: activeStudent.school_id,
          student_id: activeStudent.id,
          activity_id: activityId,
          status: "completed",
          stars: 3,
          completed_at: new Date().toISOString(),
          updated_at: new Date().toISOString(),
        },
        { onConflict: "student_id,activity_id" },
      );
      if (e) throw e;
    },
    onSuccess: async () => {
      toast.success("Great job! Star saved!");
      await queryClient.invalidateQueries({ queryKey: ["student-assigned-activities", activeStudent?.id] });
    },
    onError: (e: Error) => toast.error(e.message),
  });

  const createActMut = useMutation({
    mutationFn: async () => {
      if (!activeStudent) return;
      const { error: e } = await supabase.from("student_learning_activities").insert({
        school_id: activeStudent.school_id,
        class_id: activeStudent.class_id,
        title: newAct.title.trim(),
        activity_type: newAct.activity_type,
        instructions: newAct.instructions.trim(),
        is_published: true,
      });
      if (e) throw e;
    },
    onSuccess: async () => {
      toast.success("Learning activity assigned to class.");
      setShowAssign(false);
      setNewAct({ title: "", activity_type: "colors", instructions: "" });
      await queryClient.invalidateQueries({ queryKey: ["student-assigned-activities", activeStudent?.id] });
    },
    onError: (e: Error) => toast.error(e.message),
  });

  useEffect(() => {
    setStep(0);
    setCelebrate(null);
  }, [mode]);

  const speak = (text: string) => {
    if (typeof window !== "undefined" && "speechSynthesis" in window) {
      window.speechSynthesis.cancel();
      const u = new SpeechSynthesisUtterance(text);
      u.rate = 0.9;
      window.speechSynthesis.speak(u);
    }
  };

  const handleAnswer = (picked: string, target: string) => {
    if (picked === target) {
      setCelebrate("Yay! You got it right!");
      const matching = activitiesQuery.data?.assigned.find((a) => a.activity_type === mode);
      if (matching) completeAssignedMut.mutate(matching.id);
      setTimeout(() => {
        setCelebrate(null);
        setStep((s) => s + 1);
      }, 900);
    } else {
      toast("Almost! Try tapping another one.");
    }
  };

  const startDraw = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;
    const rect = canvas.getBoundingClientRect();
    drawingRef.current = true;
    ctx.beginPath();
    ctx.moveTo(e.clientX - rect.left, e.clientY - rect.top);
  };

  const moveDraw = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (!drawingRef.current || !canvasRef.current) return;
    const ctx = canvasRef.current.getContext("2d");
    if (!ctx) return;
    const rect = canvasRef.current.getBoundingClientRect();
    ctx.strokeStyle = drawColor;
    ctx.lineWidth = 8;
    ctx.lineCap = "round";
    ctx.lineTo(e.clientX - rect.left, e.clientY - rect.top);
    ctx.stroke();
  };

  const stopDraw = () => {
    drawingRef.current = false;
  };

  if (!ready || isLoading) return <AppShell title="Learning Activities"><div className="surface-panel h-40 animate-pulse" /></AppShell>;
  if (error || stuErr) return <AppShell title="Learning Activities"><Panel title="Access unavailable">{error ?? stuErr}</Panel></AppShell>;
  if (!isStudent && !isSupervisor) return <AppShell title="Learning Activities"><Panel title="Access required">Sign in as a student or classroom teacher.</Panel></AppShell>;
  if (!activeStudent) return <AppShell title="Learning Activities"><Panel title="No child selected">No linked child found.</Panel></AppShell>;

  const cChallenge = COLOR_CHALLENGES[step % COLOR_CHALLENGES.length]!;
  const sChallenge = SHAPE_CHALLENGES[step % SHAPE_CHALLENGES.length]!;
  const lChallenge = LETTER_CHALLENGES[step % LETTER_CHALLENGES.length]!;
  const nChallenge = NUMBER_CHALLENGES[step % NUMBER_CHALLENGES.length]!;

  return (
    <AppShell
      title="Play & Learn"
      subtitle={`${activeStudent.first_name} · ${activeStudent.class_name}`}
      actions={
        <div className="flex flex-wrap gap-2">
          {isSupervisor && setSupervisedStudentId && roster.length > 0 && (
            <select
              value={activeStudent.id}
              onChange={(e) => setSupervisedStudentId(e.target.value)}
              className="h-9 rounded-md border border-input bg-background px-3 text-xs"
            >
              {roster.map((c) => <option key={c.id} value={c.id}>{c.full_name}</option>)}
            </select>
          )}
          {isSupervisor && (
            <Button size="sm" onClick={() => setShowAssign(true)}><Plus className="mr-1.5 h-4 w-4" />Assign Activity</Button>
          )}
        </div>
      }
    >
      <div className="space-y-6">
        <div className="flex flex-wrap gap-2">
          {(["colors", "shapes", "letters", "numbers", "story", "drawing"] as ActivityMode[]).map((m) => (
            <Button key={m} size="lg" variant={mode === m ? "default" : "outline"} className="rounded-xl capitalize" onClick={() => setMode(m)}>
              {m}
            </Button>
          ))}
        </div>

        <Panel title={`Let's Play: ${mode.toUpperCase()}`} subtitle="Tap big buttons to explore and earn stars">
          {celebrate && (
            <div className="mb-4 flex items-center gap-2 rounded-xl bg-emerald-500/15 p-4 text-base font-bold text-emerald-700">
              <Sparkles className="h-5 w-5" />{celebrate}
            </div>
          )}

          {mode === "colors" && (
            <div className="space-y-4">
              <p className="text-lg font-bold">{cChallenge.prompt}</p>
              <div className="grid grid-cols-2 gap-4 sm:grid-cols-4">
                {cChallenge.options.map((opt) => (
                  <button
                    key={opt.label}
                    type="button"
                    onClick={() => handleAnswer(opt.label, cChallenge.target)}
                    className="flex h-28 flex-col items-center justify-center gap-2 rounded-2xl border-2 border-border bg-surface text-base font-bold hover:scale-[1.02]"
                  >
                    <span className="h-12 w-12 rounded-full border border-black/10" style={{ backgroundColor: opt.hex }} />
                    {opt.label}
                  </button>
                ))}
              </div>
            </div>
          )}

          {mode === "shapes" && (
            <div className="space-y-4">
              <p className="text-lg font-bold">{sChallenge.prompt}</p>
              <div className="grid grid-cols-2 gap-4 sm:grid-cols-4">
                {sChallenge.options.map((opt) => (
                  <button
                    key={opt}
                    type="button"
                    onClick={() => handleAnswer(opt, sChallenge.target)}
                    className="flex h-28 flex-col items-center justify-center gap-2 rounded-2xl border-2 border-border bg-surface text-base font-bold hover:scale-[1.02]"
                  >
                    <span className="text-3xl">{opt === "Circle" ? "⚪" : opt === "Square" ? "🟦" : opt === "Triangle" ? "🔺" : "⭐"}</span>
                    {opt}
                  </button>
                ))}
              </div>
            </div>
          )}

          {mode === "letters" && (
            <div className="space-y-4">
              <p className="text-lg font-bold">{lChallenge.prompt}</p>
              <div className="grid grid-cols-2 gap-4 sm:grid-cols-4">
                {lChallenge.options.map((opt) => (
                  <button
                    key={opt}
                    type="button"
                    onClick={() => handleAnswer(opt, lChallenge.target)}
                    className="flex h-28 items-center justify-center rounded-2xl border-2 border-border bg-surface font-display text-4xl font-bold hover:scale-[1.02]"
                  >
                    {opt}
                  </button>
                ))}
              </div>
            </div>
          )}

          {mode === "numbers" && (
            <div className="space-y-4">
              <p className="text-xl font-bold">{nChallenge.prompt}</p>
              <div className="grid grid-cols-2 gap-4 sm:grid-cols-4">
                {nChallenge.options.map((opt) => (
                  <button
                    key={opt}
                    type="button"
                    onClick={() => handleAnswer(opt, nChallenge.target)}
                    className="flex h-28 items-center justify-center rounded-2xl border-2 border-border bg-surface font-display text-4xl font-bold hover:scale-[1.02]"
                  >
                    {opt}
                  </button>
                ))}
              </div>
            </div>
          )}

          {mode === "story" && (
            <div className="space-y-4 rounded-xl bg-surface p-5">
              <p className="font-display text-xl font-bold">The Little Yellow Duck</p>
              <p className="text-base leading-relaxed text-muted-foreground">
                One sunny morning, Pip the little yellow duck walked to the pond. &ldquo;Splash, splash!&rdquo; went Pip&apos;s feet in the cool blue water.
              </p>
              <Button size="lg" onClick={() => speak("One sunny morning, Pip the little yellow duck walked to the pond. Splash, splash, went Pip's feet in the cool blue water.")}>
                <Volume2 className="mr-2 h-5 w-5" />Listen to Story
              </Button>
            </div>
          )}

          {mode === "drawing" && (
            <div className="space-y-3">
              <div className="flex flex-wrap items-center gap-2">
                {["#2563eb", "#ef4444", "#22c55e", "#eab308", "#a855f7", "#111827"].map((c) => (
                  <button
                    key={c}
                    type="button"
                    aria-label={`Color ${c}`}
                    onClick={() => setDrawColor(c)}
                    className={`h-9 w-9 rounded-full border-2 ${drawColor === c ? "border-foreground scale-110" : "border-transparent"}`}
                    style={{ backgroundColor: c }}
                  />
                ))}
                <Button
                  size="sm"
                  variant="outline"
                  onClick={() => {
                    const ctx = canvasRef.current?.getContext("2d");
                    if (ctx && canvasRef.current) ctx.clearRect(0, 0, canvasRef.current.width, canvasRef.current.height);
                  }}
                >
                  <Eraser className="mr-1.5 h-4 w-4" />Clear
                </Button>
              </div>
              <canvas
                ref={canvasRef}
                width={640}
                height={280}
                onPointerDown={startDraw}
                onPointerMove={moveDraw}
                onPointerUp={stopDraw}
                onPointerLeave={stopDraw}
                className="w-full touch-none rounded-xl border-2 border-dashed border-border bg-white"
              />
            </div>
          )}
        </Panel>

        <Panel title="Teacher-Assigned Activities" subtitle={`${activitiesQuery.data?.assigned.length ?? 0} published for ${activeStudent.class_name}`}>
          {(activitiesQuery.data?.assigned.length ?? 0) === 0 ? (
            <p className="py-6 text-center text-sm text-muted-foreground">No extra teacher-assigned activities yet — enjoy the interactive games above!</p>
          ) : (
            <ul className="divide-y divide-border">
              {activitiesQuery.data!.assigned.map((a) => {
                const stars = activitiesQuery.data!.completedMap.get(a.id);
                return (
                  <li key={a.id} className="flex flex-wrap items-center justify-between gap-3 py-3 text-sm">
                    <div>
                      <p className="font-semibold">{a.title}</p>
                      <p className="text-xs text-muted-foreground">{a.activity_type} · {a.instructions || a.domain}</p>
                    </div>
                    {stars != null ? (
                      <Pill tone="navy"><CheckCircle2 className="mr-1 inline h-3.5 w-3.5" />Done ({stars}★)</Pill>
                    ) : (
                      <Button size="sm" disabled={completeAssignedMut.isPending} onClick={() => completeAssignedMut.mutate(a.id)}>
                        Mark Done
                      </Button>
                    )}
                  </li>
                );
              })}
            </ul>
          )}
        </Panel>
      </div>

      <Dialog open={showAssign} onOpenChange={setShowAssign}>
        <DialogContent>
          <DialogHeader><DialogTitle>Assign learning activity to {activeStudent.class_name}</DialogTitle></DialogHeader>
          <div className="grid gap-3">
            <div className="space-y-1"><Label>Title</Label><Input value={newAct.title} onChange={(e) => setNewAct({ ...newAct, title: e.target.value })} placeholder="e.g., Find 3 Red Objects" /></div>
            <div className="space-y-1">
              <Label>Activity Type</Label>
              <select value={newAct.activity_type} onChange={(e) => setNewAct({ ...newAct, activity_type: e.target.value })} className="h-10 w-full rounded-md border border-input bg-background px-3 text-sm">
                <option value="colors">Colors</option>
                <option value="shapes">Shapes</option>
                <option value="letters">Letters</option>
                <option value="numbers">Numbers</option>
                <option value="vocabulary">Vocabulary</option>
                <option value="story">Story</option>
                <option value="drawing">Drawing</option>
              </select>
            </div>
            <div className="space-y-1"><Label>Instructions</Label><Input value={newAct.instructions} onChange={(e) => setNewAct({ ...newAct, instructions: e.target.value })} /></div>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setShowAssign(false)}>Cancel</Button>
            <Button disabled={createActMut.isPending || !newAct.title.trim()} onClick={() => createActMut.mutate()}>Publish</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </AppShell>
  );
}
