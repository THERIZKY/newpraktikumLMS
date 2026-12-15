"use client";

import * as React from "react";
import { useRouter } from "next/navigation";
import { Card, CardContent } from "@/components/ui/card";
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
  addPracticumParticipantsAction,
  removePracticumParticipantsAction,
} from "@/server/actions/practicum.actions";
import { parseIdentifierLines } from "@/lib/csv-users";
import { toast } from "sonner";
import {
  UserPlus,
  Search,
  Trash2,
  Loader2,
  AlertTriangle,
  Info,
  Download,
  Upload,
  CheckSquare,
  Users,
} from "lucide-react";

export interface PracticumParticipantRow {
  studentId: string;
  username: string;
  fullName: string;
  nim: string | null;
  email: string | null;
  phone: string | null;
  isActive: boolean;
  assignedClassId: string | null;
  assignedClassName: string | null;
}

export interface AvailableSystemStudent {
  id: string;
  username: string;
  fullName: string;
  nim: string | null;
  email: string | null;
  phone: string | null;
}

export function PracticumParticipantsPanel({
  practicumId,
  practicumCode,
  participants,
  availableSystemStudents,
  canManage,
  isSystemAdmin,
  onJumpToClasses,
}: {
  practicumId: string;
  practicumCode: string;
  participants: PracticumParticipantRow[];
  availableSystemStudents: AvailableSystemStudent[];
  canManage: boolean;
  isSystemAdmin: boolean;
  onJumpToClasses?: () => void;
}) {
  const router = useRouter();
  const [search, setSearch] = React.useState("");
  const [shiftFilter, setShiftFilter] = React.useState<"ALL" | "UNASSIGNED" | "ASSIGNED">("ALL");
  const [selectedParticipantIds, setSelectedParticipantIds] = React.useState<Set<string>>(
    new Set()
  );

  // Add Participant Dialog state
  const [addOpen, setAddOpen] = React.useState(false);
  const [addMode, setAddMode] = React.useState<"CHECKLIST" | "BATCH_NIM">("CHECKLIST");
  const [candidateSearch, setCandidateSearch] = React.useState("");
  const [checkedCandidateIds, setCheckedCandidateIds] = React.useState<Set<string>>(
    new Set()
  );
  const [batchNimText, setBatchNimText] = React.useState("");
  const [missingNimsWarning, setMissingNimsWarning] = React.useState<string[]>([]);
  const [isAdding, setIsAdding] = React.useState(false);

  // Remove confirmation Dialog state
  const [pendingRemove, setPendingRemove] = React.useState<PracticumParticipantRow[] | null>(
    null
  );
  const [isRemoving, setIsRemoving] = React.useState(false);

  const unassignedCount = participants.filter((p) => !p.assignedClassId).length;
  const assignedCount = participants.length - unassignedCount;

  const filteredParticipants = participants.filter((p) => {
    if (shiftFilter === "UNASSIGNED" && p.assignedClassId) return false;
    if (shiftFilter === "ASSIGNED" && !p.assignedClassId) return false;
    if (!search.trim()) return true;
    const q = search.toLowerCase();
    return (
      p.fullName.toLowerCase().includes(q) ||
      p.username.toLowerCase().includes(q) ||
      (p.nim && p.nim.toLowerCase().includes(q)) ||
      (p.email && p.email.toLowerCase().includes(q)) ||
      (p.assignedClassName && p.assignedClassName.toLowerCase().includes(q))
    );
  });

  const selectedInView = filteredParticipants.filter((p) =>
    selectedParticipantIds.has(p.studentId)
  );
  const allVisibleSelected =
    filteredParticipants.length > 0 &&
    selectedInView.length === filteredParticipants.length;

  const toggleSelectAllParticipants = () => {
    setSelectedParticipantIds((prev) => {
      const next = new Set(prev);
      if (allVisibleSelected) {
        filteredParticipants.forEach((p) => next.delete(p.studentId));
      } else {
        filteredParticipants.forEach((p) => next.add(p.studentId));
      }
      return next;
    });
  };

  const toggleSelectParticipant = (studentId: string) => {
    setSelectedParticipantIds((prev) => {
      const next = new Set(prev);
      if (next.has(studentId)) next.delete(studentId);
      else next.add(studentId);
      return next;
    });
  };

  // Candidate filtering inside Add Dialog
  const filteredCandidates = availableSystemStudents.filter((s) => {
    if (!candidateSearch.trim()) return true;
    const q = candidateSearch.toLowerCase();
    return (
      s.fullName.toLowerCase().includes(q) ||
      s.username.toLowerCase().includes(q) ||
      (s.nim && s.nim.toLowerCase().includes(q)) ||
      (s.email && s.email.toLowerCase().includes(q))
    );
  });

  const toggleAllCandidates = () => {
    const allFilteredSelected =
      filteredCandidates.length > 0 &&
      filteredCandidates.every((c) => checkedCandidateIds.has(c.id));
    setCheckedCandidateIds((prev) => {
      const next = new Set(prev);
      if (allFilteredSelected) {
        filteredCandidates.forEach((c) => next.delete(c.id));
      } else {
        filteredCandidates.forEach((c) => next.add(c.id));
      }
      return next;
    });
  };

  const handleDownloadNimTemplate = () => {
    const content = "\uFEFFNIM\n21120120140001\n21120120140002\n";
    const blob = new Blob([content], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = `template_peserta_${practicumCode.toLowerCase()}.csv`;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
  };

  const handleNimFileUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const content = await file.text();
      setBatchNimText(content);
      setMissingNimsWarning([]);
      toast.info(`Berkas ${file.name} berhasil dimuat`);
    } catch {
      toast.error("Gagal membaca berkas CSV/TXT");
    } finally {
      e.target.value = "";
    }
  };

  const parsedIdentifiers = parseIdentifierLines(batchNimText);

  const handleAddSubmit = async () => {
    setMissingNimsWarning([]);
    setIsAdding(true);
    try {
      if (addMode === "CHECKLIST") {
        const ids = Array.from(checkedCandidateIds);
        if (ids.length === 0) {
          toast.error("Centang minimal satu mahasiswa terlebih dahulu.");
          setIsAdding(false);
          return;
        }
        const res = await addPracticumParticipantsAction({
          practicumId,
          studentIds: ids,
        });
        toast.success(`${res.addedCount} Peserta Ditambahkan ke Praktikum`, {
          description: "Sekarang Anda dapat menempatkan peserta tersebut ke Kelompok & Jadwal.",
        });
        setCheckedCandidateIds(new Set());
        setAddOpen(false);
        router.refresh();
      } else {
        if (parsedIdentifiers.length === 0) {
          toast.error("Masukkan minimal satu NIM atau Username mahasiswa.");
          setIsAdding(false);
          return;
        }
        const res = await addPracticumParticipantsAction({
          practicumId,
          identifiers: parsedIdentifiers,
        });

        if (res.notFoundIdentifiers.length > 0) {
          setMissingNimsWarning(res.notFoundIdentifiers);
          toast.warning(
            `${res.addedCount} peserta ditambahkan, ${res.notFoundIdentifiers.length} NIM belum terdaftar di System Admin`,
            {
              description:
                "Lihat daftar NIM yang belum memiliki akun sistem pada kotak peringatan.",
            }
          );
        } else {
          toast.success(`${res.addedCount} Peserta Ditambahkan ke Praktikum`, {
            description:
              res.alreadyExistsCount > 0
                ? `${res.alreadyExistsCount} mahasiswa sudah terdaftar sebelumnya.`
                : "Seluruh NIM berhasil diverifikasi dan dimasukkan ke praktikum.",
          });
          setBatchNimText("");
          setAddOpen(false);
        }
        router.refresh();
      }
    } catch (err: unknown) {
      toast.error((err as Error).message || "Gagal menambahkan peserta praktikum");
    } finally {
      setIsAdding(false);
    }
  };

  const handleConfirmRemove = async () => {
    if (!pendingRemove || pendingRemove.length === 0) return;
    setIsRemoving(true);
    try {
      const res = await removePracticumParticipantsAction({
        practicumId,
        studentIds: pendingRemove.map((p) => p.studentId),
      });
      toast.success(`${res.removedCount} Peserta Dikeluarkan dari Praktikum`);
      setSelectedParticipantIds((prev) => {
        const next = new Set(prev);
        pendingRemove.forEach((p) => next.delete(p.studentId));
        return next;
      });
      setPendingRemove(null);
      router.refresh();
    } catch (err: unknown) {
      toast.error((err as Error).message || "Gagal mengeluarkan peserta");
    } finally {
      setIsRemoving(false);
    }
  };

  return (
    <div className="space-y-4">
      {/* Rule Explanation Callout */}
      {canManage && (
        <div className="rounded-xl border border-secondary/35 bg-secondary/5 p-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs">
          <div className="flex items-start gap-2.5">
            <Info className="h-4 w-4 text-secondary shrink-0 mt-0.5" />
            <div className="space-y-0.5">
              <p className="font-semibold text-foreground">
                Aturan Pendaftaran Peserta Praktikum ({practicumCode})
              </p>
              <p className="text-muted-foreground leading-relaxed">
                Lab Admin <strong className="text-foreground">hanya dapat menambahkan mahasiswa yang akunnya sudah terdaftar oleh System Admin</strong>. Jika NIM belum ditemukan, minta System Admin membuatkan akun di menu <em>Kelola Pengguna</em> terlebih dahulu. Setelah terdaftar di sini, masukkan peserta ke <strong>Kelompok &amp; Jadwal</strong>.
              </p>
            </div>
          </div>
          {unassignedCount > 0 && onJumpToClasses && (
            <Button
              type="button"
              size="sm"
              variant="outline"
              onClick={onJumpToClasses}
              className="shrink-0 text-xs border-amber-500/40 text-amber-400 hover:bg-amber-500/10"
            >
              Bagi {unassignedCount} Peserta ke Kelompok →
            </Button>
          )}
        </div>
      )}

      {/* Filter & Action Toolbar */}
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3 rounded-xl border border-border bg-card p-3.5">
        <div className="flex flex-1 flex-wrap items-center gap-2.5">
          <div className="relative w-full sm:w-64">
            <Search className="absolute left-3 top-2.5 h-3.5 w-3.5 text-muted-foreground" />
            <Input
              placeholder="Cari NIM, nama, atau kelompok..."
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              className="pl-8 h-8 text-xs bg-surface-low"
            />
          </div>

          <div className="flex items-center rounded-lg border border-border/60 bg-muted/30 p-0.5 text-[11px] font-mono">
            <button
              type="button"
              onClick={() => setShiftFilter("ALL")}
              className={`px-2.5 py-1 rounded-md transition-colors cursor-pointer ${
                shiftFilter === "ALL"
                  ? "bg-background text-foreground font-semibold shadow-xs"
                  : "text-muted-foreground hover:text-foreground"
              }`}
            >
              Semua ({participants.length})
            </button>
            <button
              type="button"
              onClick={() => setShiftFilter("UNASSIGNED")}
              className={`px-2.5 py-1 rounded-md transition-colors cursor-pointer ${
                shiftFilter === "UNASSIGNED"
                  ? "bg-background text-amber-400 font-semibold shadow-xs"
                  : "text-muted-foreground hover:text-foreground"
              }`}
            >
              Belum Dapat Kelompok ({unassignedCount})
            </button>
            <button
              type="button"
              onClick={() => setShiftFilter("ASSIGNED")}
              className={`px-2.5 py-1 rounded-md transition-colors cursor-pointer ${
                shiftFilter === "ASSIGNED"
                  ? "bg-background text-emerald-400 font-semibold shadow-xs"
                  : "text-muted-foreground hover:text-foreground"
              }`}
            >
              Sudah Dapat Kelompok ({assignedCount})
            </button>
          </div>
        </div>

        {canManage && (
          <div className="flex flex-wrap items-center gap-2">
            {selectedInView.length > 0 && (
              <Button
                type="button"
                size="sm"
                variant="destructive"
                onClick={() => setPendingRemove(selectedInView)}
                className="text-xs h-8"
              >
                <Trash2 className="h-3.5 w-3.5 mr-1" />
                Keluarkan Terpilih ({selectedInView.length})
              </Button>
            )}

            <Dialog
              open={addOpen}
              onOpenChange={(nextOpen) => {
                setAddOpen(nextOpen);
                if (!nextOpen) setMissingNimsWarning([]);
              }}
            >
              <DialogTrigger asChild>
                <Button size="sm" className="text-xs h-8">
                  <UserPlus className="h-3.5 w-3.5 mr-1.5" />
                  Tambah Peserta Praktikum
                </Button>
              </DialogTrigger>
              <DialogContent className="max-w-xl max-h-[90vh] overflow-y-auto">
                <DialogHeader>
                  <div className="flex items-center gap-2 mb-1">
                    <Badge variant="neonCyan" className="text-[10px] font-mono">
                      SUMBER DATA: SYSTEM ADMIN
                    </Badge>
                  </div>
                  <DialogTitle className="flex items-center gap-2">
                    <UserPlus className="h-4 w-4 text-primary" />
                    Tambahkan Peserta ke {practicumCode}
                  </DialogTitle>
                  <DialogDescription>
                    Pilih mahasiswa dari database akun System Admin (satu per satu / banyak sekaligus) atau masukkan daftar NIM secara batch.
                  </DialogDescription>
                </DialogHeader>

                {/* Mode Switcher */}
                <div className="grid grid-cols-2 gap-2 rounded-lg bg-muted/40 p-1 border border-border/60 text-xs">
                  <button
                    type="button"
                    onClick={() => setAddMode("CHECKLIST")}
                    className={`py-1.5 px-3 rounded font-medium transition-colors cursor-pointer ${
                      addMode === "CHECKLIST"
                        ? "bg-background text-foreground shadow-xs font-semibold"
                        : "text-muted-foreground hover:text-foreground"
                    }`}
                  >
                    Pilih dari Daftar Sistem ({availableSystemStudents.length})
                  </button>
                  <button
                    type="button"
                    onClick={() => setAddMode("BATCH_NIM")}
                    className={`py-1.5 px-3 rounded font-medium transition-colors cursor-pointer ${
                      addMode === "BATCH_NIM"
                        ? "bg-background text-foreground shadow-xs font-semibold"
                        : "text-muted-foreground hover:text-foreground"
                    }`}
                  >
                    Input / Upload Batch NIM
                  </button>
                </div>

                {addMode === "CHECKLIST" ? (
                  <div className="space-y-3 py-2 text-xs">
                    {availableSystemStudents.length === 0 ? (
                      <div className="rounded-lg border border-amber-500/35 bg-amber-500/10 p-4 text-center space-y-2">
                        <AlertTriangle className="mx-auto h-6 w-6 text-amber-400" />
                        <p className="font-semibold text-foreground">
                          Tidak Ada Mahasiswa Baru yang Tersedia di Sistem
                        </p>
                        <p className="text-muted-foreground leading-relaxed">
                          Seluruh akun mahasiswa aktif sudah masuk ke praktikum ini, atau akun mahasiswa belum dibuat.{" "}
                          {isSystemAdmin
                            ? "Tambahkan akun mahasiswa baru terlebih dahulu di menu Kelola Pengguna."
                            : "Hubungi System Admin untuk membuat akun mahasiswa terlebih dahulu."}
                        </p>
                      </div>
                    ) : (
                      <>
                        <div className="flex items-center justify-between gap-2">
                          <div className="relative flex-1">
                            <Search className="absolute left-2.5 top-2.5 h-3.5 w-3.5 text-muted-foreground" />
                            <Input
                              placeholder="Cari NIM atau nama mahasiswa sistem..."
                              value={candidateSearch}
                              onChange={(e) => setCandidateSearch(e.target.value)}
                              className="pl-8 h-8 text-xs"
                            />
                          </div>
                          <Button
                            type="button"
                            size="sm"
                            variant="outline"
                            onClick={toggleAllCandidates}
                            className="text-xs h-8 shrink-0"
                          >
                            <CheckSquare className="h-3.5 w-3.5 mr-1 text-secondary" />
                            Pilih Semua ({filteredCandidates.length})
                          </Button>
                        </div>

                        <div className="rounded-lg border border-border max-h-60 overflow-y-auto divide-y divide-border/50">
                          {filteredCandidates.length === 0 ? (
                            <div className="p-6 text-center text-muted-foreground">
                              Tidak ditemukan di daftar System Admin. Pastikan System Admin sudah membuat akun mahasiswa tersebut.
                            </div>
                          ) : (
                            filteredCandidates.map((stu) => {
                              const checked = checkedCandidateIds.has(stu.id);
                              return (
                                <label
                                  key={stu.id}
                                  className={`flex items-center justify-between gap-3 px-3 py-2.5 cursor-pointer transition-colors ${
                                    checked ? "bg-primary/10" : "hover:bg-muted/40"
                                  }`}
                                >
                                  <div className="flex items-center gap-3 min-w-0">
                                    <input
                                      type="checkbox"
                                      checked={checked}
                                      onChange={() => {
                                        setCheckedCandidateIds((prev) => {
                                          const next = new Set(prev);
                                          if (next.has(stu.id)) next.delete(stu.id);
                                          else next.add(stu.id);
                                          return next;
                                        });
                                      }}
                                      className="h-4 w-4 rounded border-border accent-primary cursor-pointer"
                                    />
                                    <div className="min-w-0">
                                      <div className="font-semibold text-foreground truncate">
                                        {stu.fullName}
                                      </div>
                                      <div className="text-[11px] font-mono text-muted-foreground">
                                        NIM: <span className="text-primary font-semibold">{stu.nim || stu.username}</span>
                                        {stu.email ? ` • ${stu.email}` : ""}
                                      </div>
                                    </div>
                                  </div>
                                  <Badge variant="outline" className="text-[10px] font-mono shrink-0">
                                    Terdaftar Sistem
                                  </Badge>
                                </label>
                              );
                            })
                          )}
                        </div>

                        <div className="text-[11px] font-mono text-muted-foreground flex items-center justify-between">
                          <span>Terpilih: <strong className="text-primary">{checkedCandidateIds.size}</strong> mahasiswa</span>
                          {checkedCandidateIds.size > 0 && (
                            <button
                              type="button"
                              onClick={() => setCheckedCandidateIds(new Set())}
                              className="hover:text-destructive cursor-pointer"
                            >
                              Reset Pilihan
                            </button>
                          )}
                        </div>
                      </>
                    )}
                  </div>
                ) : (
                  <div className="space-y-3 py-2 text-xs">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <Label htmlFor="batch-nim-input">
                        Daftar NIM Mahasiswa (Pisahkan baris baru / koma / Excel)
                      </Label>
                      <div className="flex items-center gap-3">
                        <button
                          type="button"
                          onClick={handleDownloadNimTemplate}
                          className="inline-flex items-center gap-1 text-[11px] font-mono text-emerald-500 hover:underline cursor-pointer"
                        >
                          <Download className="h-3 w-3" />
                          <span>Template NIM .CSV</span>
                        </button>
                        <label className="inline-flex items-center gap-1 text-[11px] font-mono text-secondary hover:underline cursor-pointer">
                          <Upload className="h-3 w-3" />
                          <span>Muat .CSV</span>
                          <input
                            type="file"
                            accept=".csv,.txt,.tsv"
                            onChange={handleNimFileUpload}
                            className="hidden"
                          />
                        </label>
                      </div>
                    </div>

                    <textarea
                      id="batch-nim-input"
                      rows={5}
                      value={batchNimText}
                      onChange={(e) => setBatchNimText(e.target.value)}
                      placeholder={"21120120140001\n21120120140002\n21120120140010"}
                      className="w-full rounded border border-border bg-background p-2.5 font-mono text-xs text-foreground focus:outline-none focus:ring-1 focus:ring-primary"
                    />

                    <div className="text-[11px] font-mono text-muted-foreground">
                      Terdeteksi <strong className="text-foreground">{parsedIdentifiers.length}</strong> NIM unik. Sistem hanya akan menambahkan NIM yang sudah terdaftar pada akun System Admin.
                    </div>

                    {missingNimsWarning.length > 0 && (
                      <div className="rounded-lg border border-amber-500/40 bg-amber-500/10 p-3 space-y-1.5">
                        <div className="flex items-center gap-1.5 text-amber-400 font-semibold">
                          <AlertTriangle className="h-4 w-4 shrink-0" />
                          <span>
                            {missingNimsWarning.length} NIM Belum Memiliki Akun di System Admin:
                          </span>
                        </div>
                        <p className="font-mono text-[11px] text-foreground break-all">
                          {missingNimsWarning.join(", ")}
                        </p>
                        <p className="text-[11px] text-muted-foreground">
                          Minta System Admin membuat akun untuk NIM di atas terlebih dahulu di menu <strong>Kelola Pengguna</strong>.
                        </p>
                      </div>
                    )}
                  </div>
                )}

                <DialogFooter>
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    onClick={() => setAddOpen(false)}
                    disabled={isAdding}
                  >
                    Tutup
                  </Button>
                  <Button
                    type="button"
                    size="sm"
                    onClick={handleAddSubmit}
                    disabled={
                      isAdding ||
                      (addMode === "CHECKLIST"
                        ? checkedCandidateIds.size === 0
                        : parsedIdentifiers.length === 0)
                    }
                  >
                    {isAdding ? (
                      <>
                        <Loader2 className="mr-2 h-3.5 w-3.5 animate-spin" />
                        Menambahkan...
                      </>
                    ) : addMode === "CHECKLIST" ? (
                      `Tambahkan ${checkedCandidateIds.size} Peserta`
                    ) : (
                      `Verifikasi & Tambahkan (${parsedIdentifiers.length} NIM)`
                    )}
                  </Button>
                </DialogFooter>
              </DialogContent>
            </Dialog>
          </div>
        )}
      </div>

      {/* Participants Table */}
      <Card>
        <CardContent className="p-0">
          <Table>
            <TableHeader>
              <TableRow>
                {canManage && (
                  <TableHead className="w-10 text-center">
                    <input
                      type="checkbox"
                      aria-label="Pilih semua peserta"
                      checked={allVisibleSelected}
                      disabled={filteredParticipants.length === 0}
                      onChange={toggleSelectAllParticipants}
                      className="h-3.5 w-3.5 rounded border-border accent-primary cursor-pointer"
                    />
                  </TableHead>
                )}
                <TableHead className="w-12">No</TableHead>
                <TableHead>NIM</TableHead>
                <TableHead>Nama Mahasiswa</TableHead>
                <TableHead>Kontak Email / HP</TableHead>
                <TableHead>Penempatan Kelompok &amp; Jadwal</TableHead>
                {canManage && <TableHead className="text-right">Aksi</TableHead>}
              </TableRow>
            </TableHeader>
            <TableBody>
              {filteredParticipants.length === 0 ? (
                <TableRow>
                  <TableCell
                    colSpan={canManage ? 7 : 5}
                    className="text-center py-12 text-muted-foreground"
                  >
                    <Users className="mx-auto h-7 w-7 mb-2 opacity-40 text-primary" />
                    <p className="text-xs font-medium text-foreground">
                      {participants.length === 0
                        ? "Belum ada mahasiswa ditambahkan ke praktikum ini."
                        : "Tidak ada peserta yang cocok dengan filter pencarian."}
                    </p>
                    {canManage && participants.length === 0 && (
                      <p className="text-[11px] mt-1">
                        Klik tombol <strong>Tambah Peserta Praktikum</strong> untuk memilih mahasiswa dari data System Admin.
                      </p>
                    )}
                  </TableCell>
                </TableRow>
              ) : (
                filteredParticipants.map((p, idx) => {
                  const isSelected = selectedParticipantIds.has(p.studentId);
                  return (
                    <TableRow
                      key={p.studentId}
                      data-state={isSelected ? "selected" : undefined}
                      className={isSelected ? "bg-primary/5" : undefined}
                    >
                      {canManage && (
                        <TableCell className="text-center">
                          <input
                            type="checkbox"
                            aria-label={`Pilih ${p.fullName}`}
                            checked={isSelected}
                            onChange={() => toggleSelectParticipant(p.studentId)}
                            className="h-3.5 w-3.5 rounded border-border accent-primary cursor-pointer"
                          />
                        </TableCell>
                      )}
                      <TableCell className="font-mono text-xs text-muted-foreground">
                        {idx + 1}
                      </TableCell>
                      <TableCell className="font-mono font-bold text-xs text-primary">
                        {p.nim || p.username}
                      </TableCell>
                      <TableCell className="font-medium text-xs text-foreground">
                        {p.fullName}
                      </TableCell>
                      <TableCell className="text-xs text-muted-foreground">
                        <div>{p.email || "-"}</div>
                        {p.phone && <div className="text-[10px] font-mono">{p.phone}</div>}
                      </TableCell>
                      <TableCell>
                        {p.assignedClassName ? (
                          <Badge variant="present" className="text-[10px] font-mono">
                            {p.assignedClassName}
                          </Badge>
                        ) : (
                          <Badge variant="late" className="text-[10px] font-mono">
                            Belum Masuk Kelompok
                          </Badge>
                        )}
                      </TableCell>
                      {canManage && (
                        <TableCell className="text-right">
                          <Button
                            type="button"
                            size="iconSm"
                            variant="ghost"
                            onClick={() => setPendingRemove([p])}
                            title={`Keluarkan ${p.fullName} dari praktikum`}
                            className="text-muted-foreground hover:text-destructive hover:bg-destructive/10"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </Button>
                        </TableCell>
                      )}
                    </TableRow>
                  );
                })
              )}
            </TableBody>
          </Table>
        </CardContent>
      </Card>

      {/* Remove Participant Confirmation Dialog */}
      <Dialog
        open={Boolean(pendingRemove && pendingRemove.length > 0)}
        onOpenChange={(open) => {
          if (!open && !isRemoving) setPendingRemove(null);
        }}
      >
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2 text-destructive">
              <AlertTriangle className="h-4 w-4" />
              Keluarkan dari Peserta Praktikum?
            </DialogTitle>
            <DialogDescription>
              {pendingRemove && pendingRemove.length === 1 ? (
                <>
                  Mengeluarkan{" "}
                  <strong className="text-foreground">{pendingRemove[0].fullName}</strong>{" "}
                  dari <strong>{practicumCode}</strong> juga akan menghapus penempatannya pada kelompok praktikum ini (akun mahasiswa di System Admin tetap aman).
                </>
              ) : (
                <>
                  Mengeluarkan{" "}
                  <strong className="text-foreground">
                    {pendingRemove?.length || 0} peserta terpilih
                  </strong>{" "}
                  dari <strong>{practicumCode}</strong> juga akan menghapus penempatan kelompok mereka pada praktikum ini (akun utama di System Admin tetap aman).
                </>
              )}
            </DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <Button
              type="button"
              variant="outline"
              size="sm"
              disabled={isRemoving}
              onClick={() => setPendingRemove(null)}
            >
              Batal
            </Button>
            <Button
              type="button"
              variant="destructive"
              size="sm"
              disabled={isRemoving}
              onClick={handleConfirmRemove}
            >
              {isRemoving ? (
                <>
                  <Loader2 className="mr-2 h-3.5 w-3.5 animate-spin" />
                  Mengeluarkan...
                </>
              ) : (
                "Ya, Keluarkan dari Praktikum"
              )}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
