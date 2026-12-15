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
import { Badge } from "@/components/ui/badge";
import {
  saveGradingComponentAction,
  deleteGradingComponentAction,
} from "@/server/actions/practicum.actions";
import {
  isWeeklySystemComponent,
  WEEKLY_COMPONENT_NAME,
} from "@/lib/grading";
import { formatWeightPercent } from "@/lib/utils";
import { toast } from "sonner";
import {
  SlidersHorizontal,
  Plus,
  Trash2,
  Loader2,
  Award,
  AlertCircle,
  Lock,
  Save,
  Sparkles,
} from "lucide-react";
import {
  AggregationMethod,
  GradingComponentSystemType,
} from "@prisma/client";

export interface GradingComponentItem {
  id: string;
  name: string;
  weight: number | string | { toString(): string };
  order: number;
  isPerSession: boolean;
  aggregationMethod: AggregationMethod | null;
  maxScore: number | string | { toString(): string };
  isSystemLocked?: boolean;
  systemType?: GradingComponentSystemType | null;
}

interface ComponentDraft {
  name: string;
  weightPercent: string;
}

function buildDraftMap(
  components: GradingComponentItem[]
): Record<string, ComponentDraft> {
  const map: Record<string, ComponentDraft> = {};
  for (const c of components) {
    map[c.id] = {
      name: c.name,
      weightPercent: String(formatWeightPercent(c.weight)),
    };
  }
  return map;
}

export function ManageGradingComponentsDialog({
  practicumId,
  practicumName,
  components: initialComponents,
}: {
  practicumId: string;
  practicumName: string;
  components: GradingComponentItem[];
}) {
  const router = useRouter();
  const [open, setOpen] = React.useState(false);
  const [isAdding, setIsAdding] = React.useState(false);
  const [isLoading, setIsLoading] = React.useState(false);
  const [isSavingEdits, setIsSavingEdits] = React.useState(false);
  const [deletingId, setDeletingId] = React.useState<string | null>(null);
  const [drafts, setDrafts] = React.useState<Record<string, ComponentDraft>>(() =>
    buildDraftMap(initialComponents)
  );
  const [prevComponents, setPrevComponents] = React.useState(initialComponents);

  if (initialComponents !== prevComponents) {
    setPrevComponents(initialComponents);
    setDrafts(buildDraftMap(initialComponents));
  }

  // Form state for adding new custom component
  const [name, setName] = React.useState("");
  const [weightPercent, setWeightPercent] = React.useState<number>(20);
  const [isPerSession, setIsPerSession] = React.useState(false);
  const [aggregationMethod, setAggregationMethod] =
    React.useState<AggregationMethod>("AVERAGE");

  const handleOpenChange = (nextOpen: boolean) => {
    setOpen(nextOpen);
    if (nextOpen) {
      setDrafts(buildDraftMap(initialComponents));
    }
  };

  // Live total weight from current draft inputs
  const totalWeightPercent =
    Math.round(
      initialComponents.reduce((acc, c) => {
        const draft = drafts[c.id];
        const pct = draft
          ? Number(draft.weightPercent)
          : formatWeightPercent(c.weight);
        return acc + (Number.isFinite(pct) && pct >= 0 ? pct : 0);
      }, 0) * 100
    ) / 100;

  const dirtyComponents = initialComponents.filter((c) => {
    const draft = drafts[c.id];
    if (!draft) return false;
    const origWeight = formatWeightPercent(c.weight);
    const nextWeight = Number(draft.weightPercent);
    const weightChanged =
      !Number.isFinite(nextWeight) || Math.abs(nextWeight - origWeight) > 0.001;
    const nameChanged = !isWeeklySystemComponent(c) && draft.name.trim() !== c.name;
    return weightChanged || nameChanged;
  });

  const handleDraftChange = (
    componentId: string,
    field: "name" | "weightPercent",
    value: string
  ) => {
    setDrafts((prev) => ({
      ...prev,
      [componentId]: {
        ...(prev[componentId] || { name: "", weightPercent: "0" }),
        [field]: value,
      },
    }));
  };

  const handleSaveEdits = async () => {
    if (dirtyComponents.length === 0) return;

    for (const comp of dirtyComponents) {
      const draft = drafts[comp.id];
      const isLocked = isWeeklySystemComponent(comp);
      const nextWeight = Number(draft.weightPercent);

      if (!isLocked && !draft.name.trim()) {
        toast.error("Nama komponen tidak boleh kosong.");
        return;
      }
      if (!Number.isFinite(nextWeight)) {
        toast.error(`Bobot komponen "${comp.name}" tidak valid.`);
        return;
      }
      if (isLocked ? nextWeight < 0 || nextWeight > 100 : nextWeight <= 0 || nextWeight > 100) {
        toast.error(
          isLocked
            ? `Bobot "${comp.name}" harus antara 0% hingga 100%.`
            : `Bobot "${draft.name}" harus antara 1% hingga 100%.`
        );
        return;
      }
    }

    setIsSavingEdits(true);
    try {
      for (const comp of dirtyComponents) {
        const draft = drafts[comp.id];
        const isLocked = isWeeklySystemComponent(comp);
        const nextWeight = Math.round(Number(draft.weightPercent) * 100) / 100;

        await saveGradingComponentAction({
          id: comp.id,
          practicumId,
          name: isLocked ? comp.name : draft.name.trim(),
          weight: Math.round((nextWeight / 100) * 10000) / 10000,
          order: comp.order,
          isPerSession: comp.isPerSession,
          aggregationMethod: comp.aggregationMethod ?? undefined,
          maxScore: Number(comp.maxScore) || 100,
        });
      }

      toast.success("Perubahan Komponen Disimpan", {
        description: `${dirtyComponents.length} komponen penilaian berhasil diperbarui (Total bobot: ${totalWeightPercent}%).`,
      });
      router.refresh();
    } catch (err: unknown) {
      toast.error((err as Error).message || "Gagal memperbarui komponen");
    } finally {
      setIsSavingEdits(false);
    }
  };

  const handleCreateComponent = async (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = name.trim();
    if (!trimmed) {
      toast.error("Nama komponen penilaian tidak boleh kosong.");
      return;
    }
    if (trimmed.toLowerCase() === WEEKLY_COMPONENT_NAME.toLowerCase()) {
      toast.error(
        `Nama "${WEEKLY_COMPONENT_NAME}" dicadangkan untuk komponen sistem otomatis.`
      );
      return;
    }
    if (weightPercent <= 0 || weightPercent > 100) {
      toast.error("Bobot nilai harus antara 1% - 100%.");
      return;
    }

    setIsLoading(true);
    try {
      await saveGradingComponentAction({
        practicumId,
        name: trimmed,
        weight: Number(weightPercent) / 100,
        order: initialComponents.length + 1,
        isPerSession,
        aggregationMethod: isPerSession ? aggregationMethod : undefined,
        maxScore: 100,
      });

      toast.success("Komponen Penilaian Ditambahkan", {
        description: `${trimmed} (${weightPercent}%) berhasil disimpan ke skema penilaian.`,
      });

      setName("");
      setWeightPercent(20);
      setIsPerSession(false);
      setIsAdding(false);
      router.refresh();
    } catch (err: unknown) {
      toast.error((err as Error).message || "Gagal menambahkan komponen");
    } finally {
      setIsLoading(false);
    }
  };

  const handleDelete = async (comp: GradingComponentItem) => {
    if (isWeeklySystemComponent(comp)) {
      toast.error(`Komponen sistem "${comp.name}" tidak dapat dihapus.`);
      return;
    }

    const confirmDelete = window.confirm(
      `Apakah Anda yakin ingin menghapus komponen "${comp.name}"? Data nilai mahasiswa terkait komponen ini dapat terpengaruh.`
    );
    if (!confirmDelete) return;

    setDeletingId(comp.id);
    try {
      await deleteGradingComponentAction(comp.id, practicumId);
      toast.success("Komponen Penilaian Dihapus", {
        description: `Komponen ${comp.name} berhasil dihapus dari skema.`,
      });
      router.refresh();
    } catch (err: unknown) {
      toast.error((err as Error).message || "Gagal menghapus komponen");
    } finally {
      setDeletingId(null);
    }
  };

  return (
    <Dialog open={open} onOpenChange={handleOpenChange}>
      <DialogTrigger asChild>
        <Button
          size="sm"
          variant="outline"
          className="text-xs h-8 px-2.5 border-primary/40 hover:border-primary text-foreground"
          title="Kelola Komponen Penilaian"
        >
          <SlidersHorizontal className="h-3.5 w-3.5 mr-1.5 text-primary" />
          Komponen
        </Button>
      </DialogTrigger>
      <DialogContent className="max-w-xl max-h-[85vh] overflow-y-auto">
        <DialogHeader>
          <div className="flex flex-wrap items-center gap-2 mb-1">
            <Badge variant="outline" className="font-mono text-[10px]">
              SKEMA PENILAIAN PRAKTIKUM
            </Badge>
            <Badge
              variant={Math.abs(totalWeightPercent - 100) <= 0.01 ? "present" : "late"}
              className="font-mono text-[10px]"
            >
              Total Bobot: {totalWeightPercent}%
            </Badge>
          </div>
          <DialogTitle className="flex items-center gap-2 text-base font-bold font-sans">
            <Award className="h-4 w-4 text-primary" />
            Kelola Komponen Penilaian: {practicumName}
          </DialogTitle>
          <DialogDescription className="text-xs">
            Atur bobot persentase komponen nilai akhir. Komponen sistem{" "}
            <strong className="text-secondary">Penilaian Mingguan</strong> bersifat otomatis (nama & penghapusan dikunci, hanya bobot % yang dapat diubah).
          </DialogDescription>
        </DialogHeader>

        <div className="space-y-4 py-2 text-xs">
          {/* List of existing components with inline weight/name editing */}
          <div className="space-y-2">
            <div className="flex items-center justify-between text-muted-foreground font-mono text-[11px] px-1">
              <span>Daftar Komponen Terpasang ({initialComponents.length})</span>
              <span>Bobot (%) & Aksi</span>
            </div>

            {initialComponents.length === 0 ? (
              <div className="p-6 text-center rounded-lg border border-dashed border-border text-muted-foreground text-xs">
                Belum ada komponen penilaian untuk mata praktikum ini.
              </div>
            ) : (
              <div className="space-y-2">
                {initialComponents.map((comp) => {
                  const isLocked = isWeeklySystemComponent(comp);
                  const draft = drafts[comp.id] || {
                    name: comp.name,
                    weightPercent: String(formatWeightPercent(comp.weight)),
                  };
                  const isDeleting = deletingId === comp.id;

                  return (
                    <div
                      key={comp.id}
                      className={`flex flex-col sm:flex-row sm:items-center justify-between gap-3 p-3 rounded-lg border transition-all ${
                        isLocked
                          ? "border-secondary/40 bg-secondary/5"
                          : "border-border/70 bg-card hover:border-border"
                      }`}
                    >
                      <div className="flex-1 min-w-0 space-y-1.5">
                        <div className="flex items-center gap-2">
                          <Input
                            value={isLocked ? comp.name : draft.name}
                            onChange={(e) =>
                              !isLocked &&
                              handleDraftChange(comp.id, "name", e.target.value)
                            }
                            disabled={isLocked || isSavingEdits}
                            readOnly={isLocked}
                            aria-label={`Nama komponen ${comp.name}`}
                            className={`h-8 text-xs font-semibold ${
                              isLocked
                                ? "bg-surface-low/80 text-foreground opacity-90 cursor-not-allowed border-secondary/30"
                                : "bg-surface-low"
                            }`}
                          />
                          {isLocked && (
                            <Badge
                              variant="neonCyan"
                              className="text-[10px] font-mono shrink-0 flex items-center gap-1"
                            >
                              <Sparkles className="h-2.5 w-2.5" />
                              Sistem • Otomatis
                            </Badge>
                          )}
                        </div>
                        <p className="text-[11px] font-mono text-muted-foreground">
                          {isLocked
                            ? "Akumulasi otomatis rata-rata Total Sesi pertemuan (hanya bobot % yang dapat diubah)"
                            : comp.isPerSession
                            ? `Dinilai Per-Sesi (${comp.aggregationMethod || "AVERAGE"})`
                            : "Evaluasi Akhir Praktikum"}
                        </p>
                      </div>

                      <div className="flex items-center gap-2 shrink-0 self-end sm:self-center">
                        <div className="relative w-24">
                          <Input
                            type="number"
                            min={isLocked ? "0" : "1"}
                            max="100"
                            step="1"
                            value={draft.weightPercent}
                            onChange={(e) =>
                              handleDraftChange(
                                comp.id,
                                "weightPercent",
                                e.target.value
                              )
                            }
                            disabled={isSavingEdits}
                            aria-label={`Bobot persen untuk ${comp.name}`}
                            className="h-8 text-xs font-mono bg-background pr-6 text-right"
                          />
                          <span className="absolute right-2 top-2 text-[11px] font-mono text-muted-foreground pointer-events-none">
                            %
                          </span>
                        </div>

                        {isLocked ? (
                          <div
                            className="h-8 w-8 inline-flex items-center justify-center rounded border border-secondary/30 bg-secondary/10 text-secondary"
                            title="Komponen sistem terkunci dan tidak dapat dihapus"
                            aria-label="Komponen sistem terkunci"
                          >
                            <Lock className="h-3.5 w-3.5" />
                          </div>
                        ) : (
                          <Button
                            type="button"
                            size="sm"
                            variant="ghost"
                            onClick={() => handleDelete(comp)}
                            disabled={isDeleting || isSavingEdits}
                            className="h-8 w-8 p-0 text-muted-foreground hover:text-rose-500 hover:bg-rose-500/10"
                            title="Hapus Komponen"
                          >
                            {isDeleting ? (
                              <Loader2 className="h-3.5 w-3.5 animate-spin" />
                            ) : (
                              <Trash2 className="h-3.5 w-3.5" />
                            )}
                          </Button>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            )}

            {dirtyComponents.length > 0 && (
              <div className="flex items-center justify-between gap-2 rounded-lg border border-primary/40 bg-primary/5 p-2.5">
                <span className="text-[11px] text-foreground">
                  Ada <strong>{dirtyComponents.length}</strong> perubahan komponen yang belum disimpan.
                </span>
                <Button
                  type="button"
                  size="sm"
                  onClick={handleSaveEdits}
                  disabled={isSavingEdits}
                  className="h-7 text-xs"
                >
                  {isSavingEdits ? (
                    <>
                      <Loader2 className="h-3 w-3 mr-1 animate-spin" />
                      Menyimpan...
                    </>
                  ) : (
                    <>
                      <Save className="h-3 w-3 mr-1" />
                      Simpan Perubahan
                    </>
                  )}
                </Button>
              </div>
            )}
          </div>

          {/* Form to add new component */}
          {isAdding ? (
            <form
              onSubmit={handleCreateComponent}
              className="space-y-3 rounded-xl border border-primary/40 bg-surface-low p-4 text-xs"
            >
              <div className="flex items-center justify-between border-b border-border/60 pb-2">
                <span className="font-semibold text-foreground font-mono uppercase tracking-wider text-[11px] flex items-center gap-1.5">
                  <Plus className="h-3.5 w-3.5 text-primary" />
                  Tambah Komponen Baru
                </span>
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  className="h-6 text-[10px] px-2 text-muted-foreground"
                  onClick={() => setIsAdding(false)}
                >
                  Tutup
                </Button>
              </div>

              <div className="space-y-1.5">
                <Label htmlFor="new-comp-name">Nama Komponen</Label>
                <Input
                  id="new-comp-name"
                  placeholder="Misal: Responsi, Ujian Akhir Praktikum, Proyek Akhir"
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  className="h-8 text-xs bg-background"
                  required
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div className="space-y-1.5">
                  <Label htmlFor="new-comp-weight">Bobot Nilai (%)</Label>
                  <Input
                    id="new-comp-weight"
                    type="number"
                    min="1"
                    max="100"
                    value={weightPercent}
                    onChange={(e) => setWeightPercent(Number(e.target.value))}
                    className="h-8 text-xs bg-background font-mono"
                    required
                  />
                </div>

                <div className="space-y-1.5">
                  <Label htmlFor="new-comp-persession">Metode Penilaian</Label>
                  <select
                    id="new-comp-persession"
                    value={isPerSession ? "YES" : "NO"}
                    onChange={(e) => setIsPerSession(e.target.value === "YES")}
                    className="w-full h-8 rounded border border-border bg-background px-2.5 text-xs font-mono"
                  >
                    <option value="NO">Evaluasi Akhir (Sekali)</option>
                    <option value="YES">Per-Sesi Pertemuan</option>
                  </select>
                </div>
              </div>

              {isPerSession && (
                <div className="space-y-1.5 pt-2 border-t border-border/40">
                  <Label htmlFor="new-agg-method">Agregasi Skor Per-Sesi</Label>
                  <select
                    id="new-agg-method"
                    value={aggregationMethod}
                    onChange={(e) =>
                      setAggregationMethod(e.target.value as AggregationMethod)
                    }
                    className="w-full h-8 rounded border border-border bg-background px-2.5 text-xs font-mono"
                  >
                    <option value="AVERAGE">AVERAGE — Rata-rata skor semua sesi</option>
                    <option value="SUM">SUM — Penjumlahan total skor sesi</option>
                    <option value="HIGHEST">HIGHEST — Ambil nilai sesi tertinggi</option>
                    <option value="LATEST">LATEST — Ambil nilai sesi terakhir</option>
                  </select>
                </div>
              )}

              <div className="flex justify-end gap-2 pt-2 border-t border-border/50">
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  className="h-8 text-xs"
                  onClick={() => setIsAdding(false)}
                  disabled={isLoading}
                >
                  Batal
                </Button>
                <Button
                  type="submit"
                  size="sm"
                  className="h-8 text-xs bg-primary text-primary-foreground"
                  disabled={isLoading}
                >
                  {isLoading ? (
                    <>
                      <Loader2 className="h-3 w-3 mr-1 animate-spin" />
                      Menyimpan...
                    </>
                  ) : (
                    "Simpan Komponen"
                  )}
                </Button>
              </div>
            </form>
          ) : (
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() => setIsAdding(true)}
              className="w-full text-xs h-9 border-dashed border-primary/40 hover:border-primary text-primary hover:bg-primary/5"
            >
              <Plus className="h-3.5 w-3.5 mr-1.5" />
              Tambah Komponen Penilaian Baru
            </Button>
          )}

          {Math.abs(totalWeightPercent - 100) > 0.01 && (
            <div className="flex items-center gap-2 p-2.5 rounded-lg border border-amber-500/30 bg-amber-500/10 text-amber-500 text-[11px]">
              <AlertCircle className="h-3.5 w-3.5 shrink-0" />
              <span>
                Total bobot saat ini adalah <strong>{totalWeightPercent}%</strong>. Sesuaikan bobot agar total seluruh komponen bernilai tepat <strong>100%</strong>.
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
          >
            Tutup
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
