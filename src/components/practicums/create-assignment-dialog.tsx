"use client";

import * as React from "react";
import { useRouter } from "next/navigation";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { createAssignmentAction } from "@/server/actions/session.actions";
import { toast } from "sonner";
import { Plus, FileCheck2, Loader2 } from "lucide-react";
import { AssignmentType } from "@prisma/client";

function getDefaultLocalDeadline(): string {
  const d = new Date();
  d.setDate(d.getDate() + 7);
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(
    d.getHours()
  )}:${pad(d.getMinutes())}`;
}

export function CreateAssignmentDialog({
  practicumId,
}: {
  practicumId: string;
}) {
  const router = useRouter();
  const [open, setOpen] = React.useState(false);
  const [title, setTitle] = React.useState("");
  const [description, setDescription] = React.useState("");
  const [type, setType] = React.useState<AssignmentType>("LAB_REPORT");
  const [deadline, setDeadline] = React.useState("");
  const [latePenalty, setLatePenalty] = React.useState(10);
  const [isLoading, setIsLoading] = React.useState(false);

  const handleOpenChange = (nextOpen: boolean) => {
    setOpen(nextOpen);
    if (nextOpen && !deadline) {
      setDeadline(getDefaultLocalDeadline());
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!title.trim() || !deadline) {
      toast.error("Judul tugas dan batas waktu wajib diisi.");
      return;
    }

    setIsLoading(true);
    try {
      await createAssignmentAction({
        practicumId,
        title: title.trim(),
        description: description.trim() || undefined,
        type,
        deadline: new Date(deadline),
        latePenaltyPercentage: Number(latePenalty) || 0,
        maxFileSizeMb: 1,
      });
      toast.success("Tugas Baru Berhasil Dibuat", {
        description: `${title} telah dibuka untuk peserta praktikum.`,
      });
      setTitle("");
      setDescription("");
      setOpen(false);
      router.refresh();
    } catch (err: unknown) {
      toast.error((err as Error).message || "Gagal membuat penugasan");
    } finally {
      setIsLoading(false);
    }
  };

  return (
    <Dialog open={open} onOpenChange={handleOpenChange}>
      <DialogTrigger asChild>
        <Button size="sm" className="text-xs">
          <Plus className="h-3.5 w-3.5 mr-1" />
          Buat Tugas Baru
        </Button>
      </DialogTrigger>
      <DialogContent>
        <form onSubmit={handleSubmit}>
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2">
              <FileCheck2 className="h-4 w-4 text-primary" />
              Buat Penugasan Praktikum
            </DialogTitle>
            <DialogDescription>
              Buka pengumpulan laporan mingguan, kuis, atau proyek akhir untuk peserta praktikum ini.
            </DialogDescription>
          </DialogHeader>

          <div className="space-y-4 py-4 text-xs">
            <div className="space-y-1.5">
              <Label htmlFor="asg-title">Judul Tugas / Laporan</Label>
              <Input
                id="asg-title"
                placeholder="Contoh: Laporan 02: Desain Database & Prisma ORM"
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                required
              />
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-1.5">
                <Label htmlFor="asg-type">Kategori Tugas</Label>
                <select
                  id="asg-type"
                  value={type}
                  onChange={(e) => setType(e.target.value as AssignmentType)}
                  className="w-full h-9 rounded border border-border bg-background px-3 py-1.5 text-xs font-mono"
                >
                  <option value="LAB_REPORT">LAB_REPORT — Laporan Mingguan</option>
                  <option value="FINAL_REPORT">FINAL_REPORT — Laporan Akhir</option>
                  <option value="PROJECT">PROJECT — Proyek Akhir</option>
                  <option value="QUIZ">QUIZ — Kuis / Pre-Test</option>
                  <option value="OTHER">OTHER — Lainnya</option>
                </select>
              </div>

              <div className="space-y-1.5">
                <Label htmlFor="asg-penalty">Penalti Terlambat (%)</Label>
                <Input
                  id="asg-penalty"
                  type="number"
                  min="0"
                  max="100"
                  value={latePenalty}
                  onChange={(e) => setLatePenalty(Number(e.target.value))}
                />
              </div>
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="asg-deadline">Batas Waktu Pengumpulan (Deadline)</Label>
              <Input
                id="asg-deadline"
                type="datetime-local"
                value={deadline}
                onChange={(e) => setDeadline(e.target.value)}
                required
                className="font-mono text-xs"
              />
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="asg-desc">Instruksi Pengerjaan (Opsional)</Label>
              <textarea
                id="asg-desc"
                rows={3}
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                placeholder="Tuliskan rubrik atau ketentuan format laporan..."
                className="w-full rounded border border-border bg-background p-2.5 text-xs text-foreground focus:outline-none focus:ring-1 focus:ring-primary"
              />
            </div>
          </div>

          <DialogFooter>
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() => setOpen(false)}
              disabled={isLoading}
            >
              Batal
            </Button>
            <Button type="submit" size="sm" disabled={isLoading}>
              {isLoading ? (
                <>
                  <Loader2 className="mr-2 h-3.5 w-3.5 animate-spin" />
                  Menyimpan...
                </>
              ) : (
                "Terbitkan Tugas"
              )}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
