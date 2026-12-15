"use client";

import * as React from "react";
import Link from "next/link";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { ArrowRight, ShieldCheck } from "lucide-react";

export interface ClassViewAssistantItem {
  id: string;
  fullName: string;
  nim?: string | null;
  email?: string | null;
  phone?: string | null;
}

export function ViewAssistantsDialog({
  practicumId,
  practicumCode,
  practicumName,
  assistants,
  canManage,
  allowPerSessionAssistant = false,
}: {
  practicumId: string;
  practicumCode: string;
  practicumName: string;
  assistants: ClassViewAssistantItem[];
  canManage: boolean;
  allowPerSessionAssistant?: boolean;
}) {
  const [open, setOpen] = React.useState(false);

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        <Button type="button" size="sm" variant="outline" className="text-xs h-8">
          <ShieldCheck className="h-3.5 w-3.5 mr-1.5 text-secondary" />
          Tim Asprak ({assistants.length})
        </Button>
      </DialogTrigger>
      <DialogContent className="max-w-md max-h-[85vh] overflow-y-auto">
        <DialogHeader>
          <div className="flex flex-wrap items-center gap-2 mb-1">
            <Badge variant="outline" className="font-mono text-[10px] text-primary">
              {practicumCode}
            </Badge>
            {allowPerSessionAssistant && (
              <Badge variant="neonCyan" className="font-mono text-[10px]">
                Rotasi per Pertemuan
              </Badge>
            )}
          </div>
          <DialogTitle className="flex items-center gap-2 text-base">
            <ShieldCheck className="h-4 w-4 text-secondary" />
            Tim Asisten Praktikum ({assistants.length})
          </DialogTitle>
          <DialogDescription className="text-xs">
            Daftar asisten (Asprak) yang mengampu{" "}
            <span className="font-semibold text-foreground">{practicumName}</span>.
            {canManage && " Untuk menambah, mengganti, atau menghapus asprak, buka halaman praktikum."}
          </DialogDescription>
        </DialogHeader>

        <div className="space-y-2 py-2">
          {assistants.length === 0 ? (
            <div className="rounded-lg border border-dashed border-border p-6 text-center text-xs text-muted-foreground">
              <ShieldCheck className="mx-auto h-6 w-6 mb-1.5 opacity-40 text-secondary" />
              Belum ada asisten ditugaskan untuk praktikum ini.
            </div>
          ) : (
            assistants.map((asprak) => (
              <div
                key={asprak.id}
                className="flex items-center justify-between gap-3 rounded-lg border border-border/70 bg-surface-low p-3"
              >
                <div className="flex items-center gap-3 min-w-0">
                  <div className="h-8 w-8 shrink-0 rounded-full bg-primary/10 text-primary flex items-center justify-center font-bold text-xs">
                    {asprak.fullName.slice(0, 2).toUpperCase()}
                  </div>
                  <div className="min-w-0">
                    <div className="font-semibold text-xs text-foreground truncate">
                      {asprak.fullName}
                    </div>
                    <div className="text-[11px] font-mono text-muted-foreground truncate">
                      {asprak.nim || asprak.email || "-"}
                      {asprak.phone ? ` • ${asprak.phone}` : ""}
                    </div>
                  </div>
                </div>
                <Badge variant="outline" className="text-[10px] font-mono shrink-0">
                  Asprak
                </Badge>
              </div>
            ))
          )}
        </div>

        <DialogFooter className="pt-2 border-t border-border/60">
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={() => setOpen(false)}
            className="text-xs"
          >
            Tutup
          </Button>
          {canManage && (
            <Button asChild size="sm" className="text-xs">
              <Link
                href={`/practicums/${practicumId}?tab=assistants`}
                onClick={() => setOpen(false)}
              >
                Kelola di Halaman Praktikum
                <ArrowRight className="h-3.5 w-3.5 ml-1.5" />
              </Link>
            </Button>
          )}
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
