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
import { Badge } from "@/components/ui/badge";
import { saveSessionGradingComponentsAction } from "@/server/actions/grading.actions";
import { validateSessionGradingComponentsPayload } from "@/lib/grading";
import { toast } from "sonner";
import {
  SlidersHorizontal,
  Plus,
  Trash2,
  Loader2,
  ClipboardList,
  AlertCircle,
  CheckCircle2,
} from "lucide-react";

export interface SessionGradingComponentItem {
  id: string;
  name: string;
  weight: number;
  order: number;
}

interface DraftRow {
  localKey: string;
  id?: string;
  name: string;
  weight: string;
}

export function ManageSessionComponentsDialog({
  practicumId,
  practicumName,
  components: initialComponents,
  triggerLabel = "Komponen Sesi",
}: {
  practicumId: string;
  practicumName: string;
  components: SessionGradingComponentItem[];
  triggerLabel?: string;
}) {
  const router = useRouter();
  const [open, setOpen] = React.useState(false);
  const [rows, setRows] = React.useState<DraftRow[]>([]);
  const [isSaving, setIsSaving] = React.useState(false);

  const buildDraft = (items: SessionGradingComponentItem[]): DraftRow[] =>
    items.map((item) => ({
      localKey: item.id,
      id: item.id,
      name: item.name,
      weight: String(Number(item.weight)),
    }));

  const handleOpenChange = (nextOpen: boolean) => {
    setOpen(nextOpen);
    if (nextOpen) {
      setRows(buildDraft(initialComponents));
    }
  };

  const totalWeight =
    Math.round(
      rows.reduce((sum, row) => {
        const w = Number(row.weight);
        return sum + (Number.isFinite(w) && w > 0 ? w : 0);
      }, 0) * 100
    ) / 100;

  const isTotalValid = rows.length === 0 || Math.abs(totalWeight - 100) <= 0.01;

  const handleAddRow = () => {
    const remaining = Math.max(0, Math.round((100 - totalWeight) * 100) / 100);
    setRows((prev) => [
      ...prev,
      {
        localKey: `new-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
        name: "",
        weight: remaining > 0 ? String(remaining) : "20",
      },
    ]);
  };

  const handleRowChange = (
    localKey: string,
    field: "name" | "weight",
    value: string
  ) => {
    setRows((prev) =>
      prev.map((row) =>
        row.localKey === localKey ? { ...row, [field]: value } : row
      )
    );
  };

  const handleRemoveRow = (localKey: string) => {
    setRows((prev) => prev.filter((row) => row.localKey !== localKey));
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const payload = rows.map((r) => ({
      id: r.id,
      name: r.name,
      weight: Number(r.weight),
    }));

    const check = validateSessionGradingComponentsPayload(payload);
    if ("error" in check) {
      toast.error(check.error);
      return;
    }

    setIsSaving(true);
    try {
      await saveSessionGradingComponentsAction({
        practicumId,
        components: payload,
      });

      toast.success("Komponen Penilaian Sesi Disimpan", {
        description:
          payload.length > 0
            ? `${payload.length} komponen penilaian per pertemuan (total 100%) berhasil diperbarui.`
            : "Seluruh komponen penilaian sesi telah dikosongkan.",
      });
      setOpen(false);
      router.refresh();
    } catch (err: unknown) {
      toast.error(
        (err as Error).message || "Gagal menyimpan komponen penilaian sesi"
      );
    } finally {
      setIsSaving(false);
    }
  };

  return (
    <Dialog open={open} onOpenChange={handleOpenChange}>
      <DialogTrigger asChild>
        <Button
          type="button"
          size="sm"
          variant="outline"
          className="text-xs h-8 px-2.5 border-primary/40 hover:border-primary text-foreground"
        >
          <SlidersHorizontal className="h-3.5 w-3.5 mr-1.5 text-primary" />
          {triggerLabel}
        </Button>
      </DialogTrigger>
      <DialogContent className="max-w-xl max-h-[85vh] overflow-y-auto">
        <form onSubmit={handleSubmit}>
          <DialogHeader>
            <div className="flex flex-wrap items-center gap-2 mb-1">
              <Badge variant="outline" className="font-mono text-[10px]">
                KOMPONEN PENILAIAN PER PERTEMUAN
              </Badge>
              <Badge
                variant={isTotalValid && rows.length > 0 ? "present" : "late"}
                className="font-mono text-[10px]"
              >
                Total Bobot: {totalWeight}%
              </Badge>
            </div>
            <DialogTitle className="flex items-center gap-2 text-base font-bold font-sans">
              <ClipboardList className="h-4 w-4 text-primary" />
              Kelola Komponen Sesi: {practicumName}
            </DialogTitle>
            <DialogDescription className="text-xs">
              Komponen ini berlaku untuk seluruh pertemuan pada praktikum ini (misal: Pre-Test, Praktik Lab, Laporan Sementara, Keaktifan). Total bobot wajib tepat 100%.
            </DialogDescription>
          </DialogHeader>

          <div className="space-y-4 py-4 text-xs">
            <div className="space-y-2">
              <div className="grid grid-cols-[1fr_104px_36px] gap-2 px-1 text-[11px] font-mono text-muted-foreground">
                <span>Nama Komponen Sesi</span>
                <span>Bobot (%)</span>
                <span className="text-center">Aksi</span>
              </div>

              {rows.length === 0 ? (
                <div className="p-6 text-center rounded-lg border border-dashed border-border text-muted-foreground text-xs">
                  Belum ada komponen penilaian per pertemuan. Klik tombol di bawah untuk menambah.
                </div>
              ) : (
                <div className="space-y-2">
                  {rows.map((row, idx) => (
                    <div
                      key={row.localKey}
                      className="grid grid-cols-[1fr_104px_36px] gap-2 items-center p-2 rounded-lg border border-border/70 bg-surface-low"
                    >
                      <Input
                        value={row.name}
                        onChange={(e) =>
                          handleRowChange(row.localKey, "name", e.target.value)
                        }
                        placeholder={`Contoh: ${
                          idx === 0
                            ? "Pre-Test"
                            : idx === 1
                            ? "Praktik / Unjuk Kerja"
                            : "Laporan Sementara"
                        }`}
                        maxLength={100}
                        required
                        className="h-8 text-xs bg-background"
                      />
                      <div className="relative">
                        <Input
                          type="number"
                          min="0.5"
                          max="100"
                          step="0.5"
                          value={row.weight}
                          onChange={(e) =>
                            handleRowChange(row.localKey, "weight", e.target.value)
                          }
                          required
                          className="h-8 text-xs bg-background font-mono pr-6 text-right"
                        />
                        <span className="absolute right-2 top-2 text-[11px] font-mono text-muted-foreground pointer-events-none">
                          %
                        </span>
                      </div>
                      <Button
                        type="button"
                        size="iconSm"
                        variant="ghost"
                        onClick={() => handleRemoveRow(row.localKey)}
                        disabled={isSaving}
                        title="Hapus komponen sesi"
                        aria-label={`Hapus komponen ${row.name || idx + 1}`}
                        className="h-8 w-8 text-muted-foreground hover:text-destructive hover:bg-destructive/10"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </Button>
                    </div>
                  ))}
                </div>
              )}

              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={handleAddRow}
                disabled={isSaving}
                className="w-full text-xs h-9 border-dashed border-primary/40 hover:border-primary text-primary hover:bg-primary/5"
              >
                <Plus className="h-3.5 w-3.5 mr-1.5" />
                Tambah Komponen Sesi
              </Button>
            </div>

            {rows.length > 0 && (
              <div
                className={`flex items-center gap-2 p-2.5 rounded-lg border text-[11px] ${
                  isTotalValid
                    ? "border-emerald-500/30 bg-emerald-500/10 text-emerald-400"
                    : "border-amber-500/30 bg-amber-500/10 text-amber-400"
                }`}
              >
                {isTotalValid ? (
                  <CheckCircle2 className="h-3.5 w-3.5 shrink-0" />
                ) : (
                  <AlertCircle className="h-3.5 w-3.5 shrink-0" />
                )}
                <span>
                  {isTotalValid
                    ? "Total bobot komponen sesi sudah tepat 100% dan siap disimpan."
                    : `Total bobot saat ini ${totalWeight}%. Sesuaikan agar tepat 100% sebelum menyimpan.`}
                </span>
              </div>
            )}
          </div>

          <DialogFooter className="border-t border-border/60 pt-3">
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() => setOpen(false)}
              disabled={isSaving}
            >
              Batal
            </Button>
            <Button
              type="submit"
              size="sm"
              disabled={isSaving || !isTotalValid}
            >
              {isSaving ? (
                <>
                  <Loader2 className="mr-1.5 h-3.5 w-3.5 animate-spin" />
                  Menyimpan...
                </>
              ) : (
                "Simpan Komponen Sesi"
              )}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
