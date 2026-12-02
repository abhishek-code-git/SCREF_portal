"use client";

import { Baby } from "lucide-react";
import { formatChildAge, type LinkedChild } from "@/hooks/use-parent-children";
import { Pill } from "@/components/kit";
import { cn } from "@/lib/utils";

export function ParentChildBar({
  childrenList,
  activeChild,
  onSelect,
}: {
  childrenList: LinkedChild[];
  activeChild: LinkedChild;
  onSelect: (id: string) => void;
}) {
  const initials = activeChild.full_name
    .split(" ")
    .map((p) => p[0])
    .filter(Boolean)
    .slice(0, 2)
    .join("")
    .toUpperCase();

  return (
    <div className="surface-panel flex flex-col gap-3 p-4 sm:flex-row sm:items-center sm:justify-between">
      <div className="flex items-center gap-3">
        <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-full bg-primary/15 font-display text-base font-bold text-primary">
          {initials || <Baby className="h-5 w-5" />}
        </div>
        <div>
          <div className="flex flex-wrap items-center gap-2">
            <h2 className="font-display text-base font-semibold">{activeChild.full_name}</h2>
            <Pill tone="navy">{activeChild.class_name}</Pill>
            {activeChild.age_group_name && <Pill tone="muted">{activeChild.age_group_name}</Pill>}
          </div>
          <p className="text-xs text-muted-foreground">
            {activeChild.school_name} · {formatChildAge(activeChild.date_of_birth)} · Roll {activeChild.roll_no}
          </p>
        </div>
      </div>

      {childrenList.length > 1 && (
        <div className="flex flex-wrap gap-1.5" role="group" aria-label="Switch child">
          {childrenList.map((child) => (
            <button
              key={child.id}
              type="button"
              onClick={() => onSelect(child.id)}
              className={cn(
                "rounded-full border px-3 py-1.5 text-xs font-medium transition-colors",
                child.id === activeChild.id
                  ? "border-primary bg-primary text-primary-foreground"
                  : "border-border bg-background text-muted-foreground hover:bg-secondary",
              )}
            >
              {child.full_name.split(" ")[0]}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}
