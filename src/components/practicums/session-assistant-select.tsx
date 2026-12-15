"use client";

import * as React from "react";
import { useRouter } from "next/navigation";
import { assignSessionAssistantAction } from "@/server/actions/practicum.actions";
import { toast } from "sonner";
import { Loader2 } from "lucide-react";

export interface PracticumAssistantOption {
  id: string;
  fullName: string;
  nim?: string | null;
}

export function SessionAssistantSelect({
  sessionId,
  currentAssistantId,
  assistants,
  compact = false,
  className = "",
}: {
  sessionId: string;
  currentAssistantId: string | null;
  assistants: PracticumAssistantOption[];
  compact?: boolean;
  className?: string;
}) {
  const router = useRouter();
  const [value, setValue] = React.useState(currentAssistantId || "");
  const [prevProp, setPrevProp] = React.useState(currentAssistantId || "");
  const [isSaving, setIsSaving] = React.useState(false);

  if ((currentAssistantId || "") !== prevProp) {
    setPrevProp(currentAssistantId || "");
    setValue(currentAssistantId || "");
  }

  const handleChange = async (nextId: string) => {
    const previous = value;
    setValue(nextId);
    setIsSaving(true);
    try {
      await assignSessionAssistantAction({
        sessionId,
        assistantId: nextId || null,
      });
      const chosen = assistants.find((a) => a.id === nextId);
      toast.success(
        chosen
          ? `Asprak pertemuan diatur ke ${chosen.fullName}`
          : "Penugasan asprak pertemuan dikosongkan"
      );
      router.refresh();
    } catch (err: unknown) {
      setValue(previous);
      toast.error((err as Error).message || "Gagal memperbarui asprak pertemuan");
    } finally {
      setIsSaving(false);
    }
  };

  return (
    <div className={`relative inline-flex items-center ${className}`}>
      <select
        aria-label="Pilih asisten pertemuan"
        value={value}
        disabled={isSaving || assistants.length === 0}
        onChange={(e) => handleChange(e.target.value)}
        className={`w-full rounded border border-border bg-background text-foreground focus:border-primary focus:outline-none disabled:opacity-50 ${
          compact ? "h-7 px-2 pr-6 text-[11px]" : "h-8 px-2.5 pr-7 text-xs"
        }`}
      >
        <option value="">
          {assistants.length === 0 ? "Tambah asprak dulu" : "— Belum dipilih —"}
        </option>
        {assistants.map((a) => (
          <option key={a.id} value={a.id}>
            {a.fullName}
          </option>
        ))}
      </select>
      {isSaving && (
        <Loader2 className="pointer-events-none absolute right-2 h-3 w-3 animate-spin text-primary" />
      )}
    </div>
  );
}
