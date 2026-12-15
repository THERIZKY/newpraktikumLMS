"use client";

import * as React from "react";
import Link from "next/link";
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
import { enrollStudentsToClassAction } from "@/server/actions/session.actions";
import { toast } from "sonner";
import {
  UserPlus,
  Loader2,
  Search,
  CheckSquare,
  AlertTriangle,
  ArrowRight,
} from "lucide-react";

export function EnrollStudentDialog({
  practicumId,
  practicumCode,
  practicumClassId,
  className,
  remainingSeats,
  students,
}: {
  practicumId: string;
  practicumCode: string;
  practicumClassId: string;
  className: string;
  remainingSeats: number;
  students: {
    id: string;
    fullName: string;
    nim?: string | null;
    email?: string | null;
  }[];
}) {
  const router = useRouter();
  const [open, setOpen] = React.useState(false);
  const [search, setSearch] = React.useState("");
  const [selectedIds, setSelectedIds] = React.useState<Set<string>>(new Set());
  const [isLoading, setIsLoading] = React.useState(false);

  const filtered = students.filter((s) => {
    if (!search.trim()) return true;
    const q = search.toLowerCase();
    return (
      s.fullName.toLowerCase().includes(q) ||
      (s.nim && s.nim.toLowerCase().includes(q)) ||
      (s.email && s.email.toLowerCase().includes(q))
    );
  });

  const toggleSelectAll = () => {
    const allSelected =
      filtered.length > 0 && filtered.every((s) => selectedIds.has(s.id));
    setSelectedIds((prev) => {
      const next = new Set(prev);
      if (allSelected) {
        filtered.forEach((s) => next.delete(s.id));
      } else {
        for (const s of filtered) {
          if (next.size >= remainingSeats) break;
          next.add(s.id);
        }
      }
      return next;
    });
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const ids = Array.from(selectedIds);
    if (ids.length === 0) {
      toast.error("Pilih minimal satu peserta praktikum terlebih dahulu.");
      return;
    }

    setIsLoading(true);
    try {
      const res = await enrollStudentsToClassAction({
        practicumClassId,
        studentIds: ids,
      });

      toast.success(`${res.enrolledCount} Praktikan Berhasil Dimasukkan ke Kelompok`, {
        description: `Peserta telah terdaftar aktif di ${className}.`,
      });
      setOpen(false);
      setSelectedIds(new Set());
      setSearch("");
      router.refresh();
    } catch (err: unknown) {
      toast.error((err as Error).message || "Gagal mendaftarkan mahasiswa");
    } finally {
      setIsLoading(false);
    }
  };

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        <Button size="sm" className="text-xs">
          <UserPlus className="h-3.5 w-3.5 mr-1.5" />
          Daftarkan Peserta ke Kelompok
        </Button>
      </DialogTrigger>
      <DialogContent className="max-w-lg max-h-[90vh] overflow-y-auto">
        <form onSubmit={handleSubmit}>
          <DialogHeader>
            <div className="flex items-center gap-2 mb-1">
              <Badge variant="neonCyan" className="text-[10px] font-mono">
                SUMBER: PESERTA PRAKTIKUM {practicumCode}
              </Badge>
              <Badge variant="outline" className="text-[10px] font-mono">
                Sisa Kuota: {Math.max(0, remainingSeats)} Kursi
              </Badge>
            </div>
            <DialogTitle className="flex items-center gap-2">
              <UserPlus className="h-4 w-4 text-primary" />
              Daftarkan Praktikan ke {className}
            </DialogTitle>
            <DialogDescription>
              Hanya peserta yang sudah didaftarkan oleh Lab Admin pada{" "}
              <strong className="text-foreground">Peserta Praktikum ({practicumCode})</strong>{" "}
              dan belum memiliki kelompok yang dapat dipilih di sini.
            </DialogDescription>
          </DialogHeader>

          <div className="space-y-3 py-4 text-xs">
            {remainingSeats <= 0 ? (
              <div className="rounded-lg border border-destructive/40 bg-destructive/10 p-4 text-center text-destructive">
                Kapasitas kelas ini sudah penuh.
              </div>
            ) : students.length === 0 ? (
              <div className="rounded-lg border border-amber-500/35 bg-amber-500/10 p-4 text-center space-y-3">
                <AlertTriangle className="mx-auto h-6 w-6 text-amber-400" />
                <div className="space-y-1">
                  <p className="font-semibold text-foreground">
                    Belum Ada Peserta Praktikum yang Siap Dimasukkan ke Kelompok
                  </p>
                  <p className="text-muted-foreground leading-relaxed">
                    Seluruh peserta praktikum sudah ditempatkan di kelompok &amp; jadwal, atau Anda belum menambahkan mahasiswa ke daftar <strong>Peserta Praktikum {practicumCode}</strong>.
                  </p>
                </div>
                <Button asChild size="sm" variant="outline" className="text-xs">
                  <Link href={`/practicums/${practicumId}?tab=participants`}>
                    <span>Kelola Peserta Praktikum</span>
                    <ArrowRight className="h-3.5 w-3.5 ml-1.5" />
                  </Link>
                </Button>
              </div>
            ) : (
              <>
                <div className="flex items-center justify-between gap-2">
                  <div className="relative flex-1">
                    <Search className="absolute left-2.5 top-2.5 h-3.5 w-3.5 text-muted-foreground" />
                    <Input
                      placeholder="Cari NIM atau nama peserta praktikum..."
                      value={search}
                      onChange={(e) => setSearch(e.target.value)}
                      className="pl-8 h-8 text-xs"
                    />
                  </div>
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    onClick={toggleSelectAll}
                    className="text-xs h-8 shrink-0"
                  >
                    <CheckSquare className="h-3.5 w-3.5 mr-1 text-secondary" />
                    Pilih Semua
                  </Button>
                </div>

                <div className="rounded-lg border border-border max-h-60 overflow-y-auto divide-y divide-border/50">
                  {filtered.length === 0 ? (
                    <div className="p-6 text-center text-muted-foreground">
                      Tidak ditemukan pada daftar peserta praktikum ini.
                    </div>
                  ) : (
                    filtered.map((s) => {
                      const checked = selectedIds.has(s.id);
                      const disableNew = !checked && selectedIds.size >= remainingSeats;

                      return (
                        <label
                          key={s.id}
                          className={`flex items-center justify-between gap-3 px-3 py-2.5 transition-colors ${
                            disableNew
                              ? "opacity-45 cursor-not-allowed"
                              : checked
                              ? "bg-primary/10 cursor-pointer"
                              : "hover:bg-muted/40 cursor-pointer"
                          }`}
                        >
                          <div className="flex items-center gap-3 min-w-0">
                            <input
                              type="checkbox"
                              checked={checked}
                              disabled={disableNew}
                              onChange={() => {
                                setSelectedIds((prev) => {
                                  const next = new Set(prev);
                                  if (next.has(s.id)) next.delete(s.id);
                                  else if (next.size < remainingSeats) next.add(s.id);
                                  return next;
                                });
                              }}
                              className="h-4 w-4 rounded border-border accent-primary cursor-pointer"
                            />
                            <div className="min-w-0">
                              <div className="font-semibold text-foreground truncate">
                                {s.fullName}
                              </div>
                              <div className="text-[11px] font-mono text-muted-foreground">
                                NIM:{" "}
                                <span className="text-primary font-semibold">
                                  {s.nim || "-"}
                                </span>
                                {s.email ? ` • ${s.email}` : ""}
                              </div>
                            </div>
                          </div>
                          <Badge variant="present" className="text-[10px] font-mono shrink-0">
                            Peserta {practicumCode}
                          </Badge>
                        </label>
                      );
                    })
                  )}
                </div>

                <div className="flex items-center justify-between text-[11px] font-mono text-muted-foreground">
                  <span>
                    Terpilih: <strong className="text-primary">{selectedIds.size}</strong> dari{" "}
                    {remainingSeats} sisa kursi
                  </span>
                  {selectedIds.size > 0 && (
                    <button
                      type="button"
                      onClick={() => setSelectedIds(new Set())}
                      className="hover:text-destructive cursor-pointer"
                    >
                      Reset
                    </button>
                  )}
                </div>
              </>
            )}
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
            {students.length > 0 && remainingSeats > 0 && (
              <Button
                type="submit"
                size="sm"
                disabled={isLoading || selectedIds.size === 0}
              >
                {isLoading ? (
                  <>
                    <Loader2 className="mr-2 h-3.5 w-3.5 animate-spin" />
                    Mendaftarkan...
                  </>
                ) : (
                  `Enroll ${selectedIds.size} Peserta ke Kelompok`
                )}
              </Button>
            )}
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
