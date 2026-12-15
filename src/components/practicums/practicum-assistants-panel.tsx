"use client";

import * as React from "react";
import { useRouter } from "next/navigation";
import { Card } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import {
  assignPracticumAssistantsAction,
  removePracticumAssistantAction,
  replacePracticumAssistantAction,
  togglePracticumPerSessionAssistantAction,
} from "@/server/actions/practicum.actions";
import { SessionAssistantSelect } from "@/components/practicums/session-assistant-select";
import { toast } from "sonner";
import {
  ShieldCheck,
  UserPlus,
  RefreshCw,
  UserMinus,
  Loader2,
  Search,
  CalendarClock,
  Info,
} from "lucide-react";

export interface PracticumAssistantItem {
  id: string;
  assistant: {
    id: string;
    fullName: string;
    nim: string | null;
    email: string | null;
    phone?: string | null;
    role?: string;
  };
}

export interface AvailableAssistantCandidate {
  id: string;
  fullName: string;
  nim: string | null;
  email?: string | null;
  role?: string;
}

export interface ClassSessionRotationRow {
  id: string;
  name: string;
  scheduleDay: string;
  scheduleTime: string;
  sessions: {
    id: string;
    sessionNumber: number;
    title: string;
    assistantId: string | null;
    assistant: { id: string; fullName: string; nim: string | null } | null;
  }[];
}

export function PracticumAssistantsPanel({
  practicumId,
  practicumCode,
  assistants,
  availableAssistants,
  allowPerSessionAssistant,
  classes,
  canManage,
}: {
  practicumId: string;
  practicumCode: string;
  assistants: PracticumAssistantItem[];
  availableAssistants: AvailableAssistantCandidate[];
  allowPerSessionAssistant: boolean;
  classes: ClassSessionRotationRow[];
  canManage: boolean;
}) {
  const router = useRouter();
  const [addOpen, setAddOpen] = React.useState(false);
  const [search, setSearch] = React.useState("");
  const [selectedIds, setSelectedIds] = React.useState<Set<string>>(new Set());
  const [isAssigning, setIsAssigning] = React.useState(false);

  const [removingId, setRemovingId] = React.useState<string | null>(null);
  const [replaceTarget, setReplaceTarget] = React.useState<{
    id: string;
    fullName: string;
  } | null>(null);
  const [replacementId, setReplacementId] = React.useState("");
  const [isReplacing, setIsReplacing] = React.useState(false);

  const [isTogglingMode, setIsTogglingMode] = React.useState(false);

  const filteredCandidates = availableAssistants.filter((a) => {
    if (!search.trim()) return true;
    const q = search.toLowerCase();
    return (
      a.fullName.toLowerCase().includes(q) ||
      (a.nim && a.nim.toLowerCase().includes(q)) ||
      (a.email && a.email.toLowerCase().includes(q))
    );
  });

  const practicumAssistantOptions = assistants.map((a) => ({
    id: a.assistant.id,
    fullName: a.assistant.fullName,
    nim: a.assistant.nim,
  }));

  const sessionNumbers = Array.from(
    new Set(classes.flatMap((c) => c.sessions.map((s) => s.sessionNumber)))
  ).sort((a, b) => a - b);

  const handleAssignSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const ids = Array.from(selectedIds);
    if (ids.length === 0) {
      toast.error("Pilih minimal satu asisten terlebih dahulu.");
      return;
    }

    setIsAssigning(true);
    try {
      const res = await assignPracticumAssistantsAction({
        practicumId,
        assistantIds: ids,
      });
      toast.success(`${res.addedCount} Asisten Ditugaskan ke ${practicumCode}`, {
        description: allowPerSessionAssistant
          ? "Asisten kini tersedia di matriks penugasan per kelompok & pertemuan."
          : "Asisten kini dapat mengelola seluruh kelas, presensi, tugas & nilai praktikum ini.",
      });
      setSelectedIds(new Set());
      setSearch("");
      setAddOpen(false);
      router.refresh();
    } catch (err: unknown) {
      toast.error((err as Error).message || "Gagal menugaskan asisten");
    } finally {
      setIsAssigning(false);
    }
  };

  const handleRemove = async (assistantId: string, assistantName: string) => {
    if (
      !window.confirm(
        `Hapus ${assistantName} dari daftar asisten praktikum ini?${
          allowPerSessionAssistant
            ? " Penugasan pertemuannya pada praktikum ini juga akan dikosongkan."
            : ""
        }`
      )
    ) {
      return;
    }

    setRemovingId(assistantId);
    try {
      await removePracticumAssistantAction({ practicumId, assistantId });
      router.refresh();
      toast.success(`${assistantName} dihapus dari asisten praktikum`, {
        action: {
          label: "Kembalikan",
          onClick: async () => {
            try {
              await assignPracticumAssistantsAction({
                practicumId,
                assistantIds: [assistantId],
              });
              toast.success(`${assistantName} ditugaskan kembali`);
              router.refresh();
            } catch (err: unknown) {
              toast.error((err as Error).message || "Gagal menugaskan kembali");
            }
          },
        },
      });
    } catch (err: unknown) {
      toast.error((err as Error).message || "Gagal menghapus asisten");
    } finally {
      setRemovingId(null);
    }
  };

  const handleReplaceSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!replaceTarget || !replacementId) {
      toast.error("Pilih asisten pengganti terlebih dahulu.");
      return;
    }

    setIsReplacing(true);
    try {
      await replacePracticumAssistantAction({
        practicumId,
        currentAssistantId: replaceTarget.id,
        newAssistantId: replacementId,
      });
      toast.success("Asisten praktikum berhasil diganti");
      setReplaceTarget(null);
      setReplacementId("");
      router.refresh();
    } catch (err: unknown) {
      toast.error((err as Error).message || "Gagal mengganti asisten");
    } finally {
      setIsReplacing(false);
    }
  };

  const handleTogglePerSessionMode = async () => {
    setIsTogglingMode(true);
    try {
      const next = !allowPerSessionAssistant;
      await togglePracticumPerSessionAssistantAction({
        practicumId,
        allowPerSessionAssistant: next,
      });
      toast.success(
        next
          ? "Mode Asprak per Pertemuan Diaktifkan"
          : "Mode Asprak per Pertemuan Dinonaktifkan",
        {
          description: next
            ? "Anda sekarang dapat menetapkan asprak spesifik untuk setiap kelompok per pertemuan."
            : "Seluruh asprak praktikum kembali berlaku umum untuk semua kelas dan pertemuan.",
        }
      );
      router.refresh();
    } catch (err: unknown) {
      toast.error((err as Error).message || "Gagal mengubah mode penugasan asprak");
    } finally {
      setIsTogglingMode(false);
    }
  };

  return (
    <div className="space-y-5">
      {/* Header & Assign Button */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h2 className="text-base font-bold text-foreground">
            Tim Asisten Praktikum ({assistants.length} Asprak)
          </h2>
          <p className="text-xs text-muted-foreground mt-0.5">
            Atur satu atau lebih asisten praktikum (Asprak) langsung di level praktikum — tidak perlu mengatur ulang di tiap kelas/kelompok.
          </p>
        </div>

        {canManage && (
          <Dialog
            open={addOpen}
            onOpenChange={(open) => {
              setAddOpen(open);
              if (!open) {
                setSearch("");
                setSelectedIds(new Set());
              }
            }}
          >
            <DialogTrigger asChild>
              <Button size="sm" className="text-xs">
                <UserPlus className="h-3.5 w-3.5 mr-1.5" />
                Assign Asisten
              </Button>
            </DialogTrigger>
            <DialogContent className="max-w-lg max-h-[88vh] overflow-y-auto">
              <form onSubmit={handleAssignSubmit}>
                <DialogHeader>
                  <DialogTitle className="flex items-center gap-2">
                    <ShieldCheck className="h-4 w-4 text-secondary" />
                    Tugaskan Asisten ke {practicumCode}
                  </DialogTitle>
                  <DialogDescription>
                    Pilih satu atau beberapa akun asisten aktif untuk mengampu praktikum ini.
                  </DialogDescription>
                </DialogHeader>

                <div className="space-y-3 py-4 text-xs">
                  {availableAssistants.length === 0 ? (
                    <p className="rounded-lg border border-dashed border-border p-4 text-center text-muted-foreground">
                      Semua akun asisten aktif sudah ditugaskan pada praktikum ini.
                    </p>
                  ) : (
                    <>
                      <div className="relative">
                        <Search className="absolute left-2.5 top-2.5 h-3.5 w-3.5 text-muted-foreground" />
                        <Input
                          placeholder="Cari nama, NIM, atau email asisten..."
                          value={search}
                          onChange={(e) => setSearch(e.target.value)}
                          className="pl-8 h-8 text-xs"
                        />
                      </div>

                      <div className="rounded-lg border border-border max-h-64 overflow-y-auto divide-y divide-border/50">
                        {filteredCandidates.length === 0 ? (
                          <div className="p-6 text-center text-muted-foreground">
                            Tidak ada asisten yang cocok dengan pencarian.
                          </div>
                        ) : (
                          filteredCandidates.map((cand) => {
                            const checked = selectedIds.has(cand.id);
                            return (
                              <label
                                key={cand.id}
                                className={`flex items-center justify-between gap-3 px-3 py-2.5 cursor-pointer transition-colors ${
                                  checked ? "bg-primary/10" : "hover:bg-muted/40"
                                }`}
                              >
                                <div className="flex items-center gap-3 min-w-0">
                                  <input
                                    type="checkbox"
                                    checked={checked}
                                    onChange={() => {
                                      setSelectedIds((prev) => {
                                        const next = new Set(prev);
                                        if (next.has(cand.id)) next.delete(cand.id);
                                        else next.add(cand.id);
                                        return next;
                                      });
                                    }}
                                    className="h-4 w-4 rounded border-border accent-primary cursor-pointer"
                                  />
                                  <div className="min-w-0">
                                    <div className="font-semibold text-foreground truncate">
                                      {cand.fullName}
                                    </div>
                                    <div className="text-[11px] font-mono text-muted-foreground truncate">
                                      {cand.nim || cand.email || "-"}
                                    </div>
                                  </div>
                                </div>
                                <Badge variant="outline" className="text-[10px] font-mono shrink-0">
                                  {cand.role === "LAB_ADMIN" ? "Lab Admin" : "Asprak"}
                                </Badge>
                              </label>
                            );
                          })
                        )}
                      </div>

                      <div className="text-[11px] font-mono text-muted-foreground">
                        Terpilih:{" "}
                        <strong className="text-primary">{selectedIds.size}</strong> asisten
                      </div>
                    </>
                  )}
                </div>

                <DialogFooter>
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    onClick={() => setAddOpen(false)}
                    disabled={isAssigning}
                  >
                    Batal
                  </Button>
                  <Button
                    type="submit"
                    size="sm"
                    disabled={isAssigning || selectedIds.size === 0}
                  >
                    {isAssigning ? (
                      <>
                        <Loader2 className="mr-2 h-3.5 w-3.5 animate-spin" />
                        Menugaskan...
                      </>
                    ) : (
                      `Tugaskan ${selectedIds.size || ""} Asisten`
                    )}
                  </Button>
                </DialogFooter>
              </form>
            </DialogContent>
          </Dialog>
        )}
      </div>

      {/* Assigned Assistants Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
        {assistants.length === 0 ? (
          <div className="col-span-full py-10 text-center text-muted-foreground border border-dashed rounded-xl bg-card/50">
            <ShieldCheck className="mx-auto h-7 w-7 mb-2 opacity-40 text-secondary" />
            <p className="text-xs font-medium text-foreground">
              Belum ada asisten ditugaskan untuk praktikum ini.
            </p>
            {canManage && (
              <p className="text-[11px] mt-1">
                Klik tombol <strong>Assign Asisten</strong> di atas untuk menambahkan satu atau lebih asprak.
              </p>
            )}
          </div>
        ) : (
          assistants.map((item) => {
            const isRemoving = removingId === item.assistant.id;
            return (
              <Card
                key={item.id}
                className="p-4 flex items-center justify-between gap-2 hover:border-secondary/40 transition-colors"
              >
                <div className="flex items-center gap-3 min-w-0">
                  <div className="h-9 w-9 shrink-0 rounded-full bg-primary/10 text-primary flex items-center justify-center font-bold text-xs">
                    {item.assistant.fullName.slice(0, 2).toUpperCase()}
                  </div>
                  <div className="min-w-0">
                    <div className="font-semibold text-xs text-foreground truncate">
                      {item.assistant.fullName}
                    </div>
                    <div className="text-[11px] text-muted-foreground font-mono truncate">
                      {item.assistant.nim || item.assistant.email || "-"}
                    </div>
                  </div>
                </div>
                <div className="flex items-center gap-1 shrink-0">
                  <Badge variant="outline" className="text-[10px] font-mono">
                    Asprak
                  </Badge>
                  {canManage && (
                    <>
                      <Button
                        type="button"
                        size="iconSm"
                        variant="ghost"
                        disabled={isRemoving}
                        onClick={() => {
                          setReplaceTarget({
                            id: item.assistant.id,
                            fullName: item.assistant.fullName,
                          });
                          setReplacementId("");
                        }}
                        aria-label={`Ganti asisten ${item.assistant.fullName}`}
                        title={`Ganti asisten ${item.assistant.fullName}`}
                        className="text-muted-foreground hover:text-primary hover:bg-primary/10"
                      >
                        <RefreshCw className="h-3.5 w-3.5" />
                      </Button>
                      <Button
                        type="button"
                        size="iconSm"
                        variant="ghost"
                        disabled={isRemoving}
                        onClick={() =>
                          handleRemove(item.assistant.id, item.assistant.fullName)
                        }
                        aria-label={`Hapus ${item.assistant.fullName} dari praktikum`}
                        title={`Hapus ${item.assistant.fullName} dari praktikum`}
                        className="text-muted-foreground hover:text-destructive hover:bg-destructive/10"
                      >
                        {isRemoving ? (
                          <Loader2 className="h-3.5 w-3.5 animate-spin" />
                        ) : (
                          <UserMinus className="h-3.5 w-3.5" />
                        )}
                      </Button>
                    </>
                  )}
                </div>
              </Card>
            );
          })
        )}
      </div>

      {/* Optional Per-Session Rotation Toggle Card (e.g. Praktikum Fisika Dasar) */}
      <div className="rounded-xl border border-secondary/30 bg-surface-low/80 p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="flex items-start gap-2.5 text-xs">
          <CalendarClock className="h-4 w-4 text-secondary shrink-0 mt-0.5" />
          <div className="space-y-0.5">
            <div className="flex flex-wrap items-center gap-2">
              <span className="font-semibold text-foreground">
                Mode Rotasi Asprak per Kelompok &amp; Pertemuan
              </span>
              <Badge
                variant={allowPerSessionAssistant ? "neonCyan" : "outline"}
                className="text-[10px] font-mono"
              >
                {allowPerSessionAssistant ? "AKTIF (MULTI-ASPRAK PER SESI)" : "NONAKTIF (DEFAULT PRAKTIKUM)"}
              </Badge>
            </div>
            <p className="text-muted-foreground leading-relaxed">
              {allowPerSessionAssistant
                ? "Aktif untuk praktikum dengan banyak asprak seperti Fisika Dasar. Pilih asprak spesifik untuk setiap kelompok pada tiap pertemuan di tabel bawah."
                : "Default simpel: seluruh asprak di atas otomatis mengampu semua kelompok & pertemuan. Aktifkan mode ini hanya jika praktikum butuh penugasan asprak berbeda di tiap kelompok per pertemuan (misal: Fisika Dasar)."}
            </p>
          </div>
        </div>

        {canManage && (
          <Button
            type="button"
            size="sm"
            variant={allowPerSessionAssistant ? "outline" : "default"}
            disabled={isTogglingMode}
            onClick={handleTogglePerSessionMode}
            className="text-xs shrink-0"
          >
            {isTogglingMode ? (
              <>
                <Loader2 className="h-3.5 w-3.5 mr-1.5 animate-spin" />
                Menyimpan...
              </>
            ) : allowPerSessionAssistant ? (
              "Kembali ke Mode Simpel"
            ) : (
              "Aktifkan Rotasi per Pertemuan"
            )}
          </Button>
        )}
      </div>

      {/* Rotation Matrix (Only rendered when allowPerSessionAssistant is enabled) */}
      {allowPerSessionAssistant && (
        <div className="space-y-3">
          <div>
            <h3 className="text-sm font-bold text-foreground">
              Matriks Penugasan Asprak (Kelompok &times; Pertemuan)
            </h3>
            <p className="text-xs text-muted-foreground">
              Tentukan asprak penanggung jawab untuk setiap kelompok pada masing-masing pertemuan. Perubahan langsung tersimpan otomatis.
            </p>
          </div>

          {classes.length === 0 || sessionNumbers.length === 0 ? (
            <div className="rounded-xl border border-dashed border-border p-6 text-center text-xs text-muted-foreground flex flex-col items-center gap-1.5">
              <Info className="h-5 w-5 text-secondary opacity-70" />
              <span>
                Buka kelompok beserta sesi pertemuannya terlebih dahulu di tab <strong>Kelompok &amp; Jadwal</strong> untuk mengatur rotasi asprak per pertemuan.
              </span>
            </div>
          ) : (
            <div className="rounded-xl border border-border bg-card overflow-x-auto">
              <Table className="min-w-[720px]">
                <TableHeader>
                  <TableRow>
                    <TableHead className="w-44 sticky left-0 z-10 bg-muted/90">
                      Kelompok &amp; Jadwal
                    </TableHead>
                    {sessionNumbers.map((num) => (
                      <TableHead
                        key={num}
                        className="font-mono text-[11px] min-w-[165px]"
                      >
                        Pertemuan {num}
                      </TableHead>
                    ))}
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {classes.map((cls) => {
                    const sessionByNum = new Map(
                      cls.sessions.map((s) => [s.sessionNumber, s])
                    );
                    return (
                      <TableRow key={cls.id}>
                        <TableCell className="sticky left-0 bg-card align-middle">
                          <div className="font-semibold text-xs text-foreground">
                            {cls.name}
                          </div>
                          <div className="text-[10px] font-mono text-muted-foreground">
                            {cls.scheduleDay}, {cls.scheduleTime}
                          </div>
                        </TableCell>
                        {sessionNumbers.map((num) => {
                          const sess = sessionByNum.get(num);
                          if (!sess) {
                            return (
                              <TableCell
                                key={num}
                                className="text-center text-xs text-muted-foreground font-mono"
                              >
                                -
                              </TableCell>
                            );
                          }
                          return (
                            <TableCell key={sess.id} className="p-2">
                              {canManage ? (
                                <SessionAssistantSelect
                                  sessionId={sess.id}
                                  currentAssistantId={sess.assistantId}
                                  assistants={practicumAssistantOptions}
                                  compact
                                  className="w-full"
                                />
                              ) : sess.assistant ? (
                                <Badge variant="neonCyan" className="text-[10px] font-normal">
                                  {sess.assistant.fullName}
                                </Badge>
                              ) : (
                                <span className="text-[11px] text-muted-foreground">
                                  Belum dipilih
                                </span>
                              )}
                            </TableCell>
                          );
                        })}
                      </TableRow>
                    );
                  })}
                </TableBody>
              </Table>
            </div>
          )}
        </div>
      )}

      {/* Replace Assistant Dialog */}
      <Dialog
        open={Boolean(replaceTarget)}
        onOpenChange={(open) => {
          if (!open && !isReplacing) {
            setReplaceTarget(null);
            setReplacementId("");
          }
        }}
      >
        <DialogContent>
          <form onSubmit={handleReplaceSubmit}>
            <DialogHeader>
              <DialogTitle className="flex items-center gap-2">
                <RefreshCw className="h-4 w-4 text-primary" />
                Ganti Asisten Praktikum
              </DialogTitle>
              <DialogDescription>
                Gantikan{" "}
                <span className="font-semibold text-foreground">
                  {replaceTarget?.fullName}
                </span>{" "}
                dengan asisten lain pada praktikum ini.
                {allowPerSessionAssistant
                  ? " Jadwal pertemuannya pada praktikum ini akan otomatis dialihkan ke asisten pengganti."
                  : ""}
              </DialogDescription>
            </DialogHeader>

            <div className="space-y-4 py-4 text-xs">
              {availableAssistants.length === 0 ? (
                <p className="rounded border border-dashed border-border p-3 text-muted-foreground">
                  Tidak ada asisten lain yang tersedia saat ini.
                </p>
              ) : (
                <div className="space-y-1.5">
                  <Label htmlFor="replace-practicum-assistant">
                    Pilih Asisten Pengganti
                  </Label>
                  <select
                    id="replace-practicum-assistant"
                    value={replacementId}
                    onChange={(e) => setReplacementId(e.target.value)}
                    className="w-full rounded border border-border bg-background px-3 py-2 text-xs"
                    required
                  >
                    <option value="">Pilih Asisten...</option>
                    {availableAssistants.map((a) => (
                      <option key={a.id} value={a.id}>
                        {a.fullName} {a.nim ? `(${a.nim})` : ""}
                      </option>
                    ))}
                  </select>
                </div>
              )}
            </div>

            <DialogFooter>
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() => setReplaceTarget(null)}
                disabled={isReplacing}
              >
                Batal
              </Button>
              <Button
                type="submit"
                size="sm"
                disabled={isReplacing || availableAssistants.length === 0}
              >
                {isReplacing ? (
                  <>
                    <Loader2 className="mr-2 h-3.5 w-3.5 animate-spin" />
                    Mengganti...
                  </>
                ) : (
                  "Simpan Pengganti"
                )}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>
    </div>
  );
}
