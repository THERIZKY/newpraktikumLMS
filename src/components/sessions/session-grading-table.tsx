"use client";

import * as React from "react";
import { useRouter } from "next/navigation";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  ManageSessionComponentsDialog,
  type SessionGradingComponentItem,
} from "@/components/sessions/manage-session-components-dialog";
import { saveBulkSessionGradesAction } from "@/server/actions/grading.actions";
import { computeSessionTotalScore } from "@/lib/grading";
import { toast } from "sonner";
import {
  Save,
  Loader2,
  ClipboardCheck,
  Eye,
  AlertCircle,
} from "lucide-react";

export interface SessionGradingStudentRow {
  studentEnrollmentId: string;
  studentId: string;
  fullName: string;
  nim?: string | null;
  scoresByComponentId: Record<string, number>;
}

function buildScoreState(
  students: SessionGradingStudentRow[],
  components: SessionGradingComponentItem[]
): Record<string, Record<string, string>> {
  const state: Record<string, Record<string, string>> = {};
  for (const student of students) {
    state[student.studentEnrollmentId] = {};
    for (const comp of components) {
      const val = student.scoresByComponentId[comp.id];
      state[student.studentEnrollmentId][comp.id] =
        val !== undefined ? String(val) : "";
    }
  }
  return state;
}

export function SessionGradingTable({
  practicumId,
  practicumName,
  sessionId,
  components,
  students,
  canManageComponents,
  canEditScores,
}: {
  practicumId: string;
  practicumName: string;
  sessionId: string;
  components: SessionGradingComponentItem[];
  students: SessionGradingStudentRow[];
  canManageComponents: boolean;
  canEditScores: boolean;
}) {
  const router = useRouter();
  const [scores, setScores] = React.useState<Record<string, Record<string, string>>>(
    () => buildScoreState(students, components)
  );
  const [prevKey, setPrevKey] = React.useState(() => ({ students, components }));
  const [isSaving, setIsSaving] = React.useState(false);

  if (prevKey.students !== students || prevKey.components !== components) {
    setPrevKey({ students, components });
    setScores(buildScoreState(students, components));
  }

  const handleScoreChange = (
    enrollmentId: string,
    componentId: string,
    rawValue: string
  ) => {
    if (!canEditScores) return;
    if (rawValue === "") {
      setScores((prev) => ({
        ...prev,
        [enrollmentId]: {
          ...(prev[enrollmentId] || {}),
          [componentId]: "",
        },
      }));
      return;
    }

    const numeric = Number(rawValue);
    if (!Number.isFinite(numeric)) return;
    const clamped = Math.max(0, Math.min(100, numeric));
    setScores((prev) => ({
      ...prev,
      [enrollmentId]: {
        ...(prev[enrollmentId] || {}),
        [componentId]: String(clamped),
      },
    }));
  };

  const handleSaveAll = async () => {
    if (!canEditScores || components.length === 0 || students.length === 0) return;

    const records: {
      studentEnrollmentId: string;
      componentId: string;
      score: number;
    }[] = [];

    for (const student of students) {
      const studentScores = scores[student.studentEnrollmentId] || {};
      for (const comp of components) {
        const raw = studentScores[comp.id];
        const parsed = raw === "" || raw === undefined ? 0 : Number(raw);
        if (!Number.isFinite(parsed) || parsed < 0 || parsed > 100) {
          toast.error(
            `Skor tidak valid untuk ${student.fullName} pada komponen ${comp.name} (harus 0–100).`
          );
          return;
        }
        records.push({
          studentEnrollmentId: student.studentEnrollmentId,
          componentId: comp.id,
          score: parsed,
        });
      }
    }

    setIsSaving(true);
    try {
      await saveBulkSessionGradesAction({
        sessionId,
        records,
      });
      toast.success("Penilaian Pertemuan Tersimpan", {
        description: `Nilai ${students.length} mahasiswa berhasil disimpan dan otomatis terakumulasi ke Penilaian Mingguan.`,
      });
      router.refresh();
    } catch (err: unknown) {
      toast.error((err as Error).message || "Gagal menyimpan penilaian pertemuan");
    } finally {
      setIsSaving(false);
    }
  };

  const totalComponentWeight =
    Math.round(
      components.reduce((acc, c) => acc + Number(c.weight), 0) * 100
    ) / 100;

  return (
    <div className="space-y-4">
      {/* Header & Controls */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h3 className="text-sm font-semibold text-foreground">
            Lembar Penilaian Pertemuan (Mingguan)
          </h3>
          <p className="text-xs text-muted-foreground">
            Input skor mahasiswa per komponen sesi (0–100). Total sesi otomatis diakumulasikan ke kolom{" "}
            <span className="font-semibold text-secondary">Penilaian Mingguan</span> di Buku Nilai Akhir.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {canManageComponents && (
            <ManageSessionComponentsDialog
              practicumId={practicumId}
              practicumName={practicumName}
              components={components}
            />
          )}

          {canEditScores && components.length > 0 && (
            <Button
              type="button"
              size="sm"
              onClick={handleSaveAll}
              disabled={isSaving || students.length === 0}
              className="text-xs font-medium shadow-sm h-8"
            >
              {isSaving ? (
                <>
                  <Loader2 className="mr-1.5 h-3.5 w-3.5 animate-spin" />
                  Menyimpan...
                </>
              ) : (
                <>
                  <Save className="mr-1.5 h-3.5 w-3.5" />
                  Simpan Penilaian
                </>
              )}
            </Button>
          )}
        </div>
      </div>

      {/* Read-Only Banner for System Admin */}
      {!canEditScores && (
        <div className="flex items-center gap-2.5 rounded-lg border border-secondary/30 bg-secondary/10 px-3.5 py-2.5 text-xs text-secondary">
          <Eye className="h-4 w-4 shrink-0" />
          <span>
            <strong>Mode Lihat (Read-Only):</strong> System Admin dapat mengatur{" "}
            <strong>Komponen Sesi</strong>, namun pengisian dan pengubahan skor nilai mahasiswa hanya dapat dilakukan oleh <strong>Lab Admin</strong> atau <strong>Asprak</strong>.
          </span>
        </div>
      )}

      {/* Empty state if session grading components are not configured */}
      {components.length === 0 ? (
        <div className="rounded-lg border border-dashed border-border bg-card/60 py-12 px-6 text-center space-y-3">
          <ClipboardCheck className="mx-auto h-8 w-8 text-primary/50" />
          <div className="space-y-1 max-w-md mx-auto">
            <p className="text-sm font-semibold text-foreground">
              Komponen Penilaian Sesi Belum Diatur
            </p>
            <p className="text-xs text-muted-foreground">
              {canManageComponents
                ? "Tambahkan komponen penilaian per pertemuan (misal: Pre-Test, Praktik, Laporan Sementara) dengan total bobot 100% agar penilaian sesi dapat dimulai."
                : "Komponen penilaian per pertemuan untuk praktikum ini belum diatur oleh Admin Laboratorium atau System Admin."}
            </p>
          </div>
          {canManageComponents && (
            <div className="pt-1">
              <ManageSessionComponentsDialog
                practicumId={practicumId}
                practicumName={practicumName}
                components={components}
                triggerLabel="Atur Komponen Sesi"
              />
            </div>
          )}
        </div>
      ) : (
        <>
          {/* Summary Bar */}
          <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-border/60 bg-card px-3.5 py-2.5 text-xs font-mono">
            <div className="flex flex-wrap items-center gap-2">
              <Badge variant="outline" className="text-[10px]">
                {components.length} Komponen Sesi
              </Badge>
              <Badge
                variant={Math.abs(totalComponentWeight - 100) <= 0.01 ? "present" : "late"}
                className="text-[10px]"
              >
                Total Bobot Sesi: {totalComponentWeight}%
              </Badge>
              <span className="text-muted-foreground text-[11px]">
                {students.length} Mahasiswa Praktikan
              </span>
            </div>
            {Math.abs(totalComponentWeight - 100) > 0.01 && (
              <span className="inline-flex items-center gap-1 text-[11px] text-amber-400">
                <AlertCircle className="h-3.5 w-3.5" />
                Total bobot sesi belum 100%
              </span>
            )}
          </div>

          {/* Grading Table */}
          <div className="rounded-lg border border-border/80 bg-card overflow-x-auto shadow-sm">
            <Table className="min-w-[720px]">
              <TableHeader>
                <TableRow>
                  <TableHead className="w-12">No</TableHead>
                  <TableHead className="w-36">NIM</TableHead>
                  <TableHead className="min-w-[180px]">Nama Mahasiswa</TableHead>
                  {components.map((comp) => (
                    <TableHead
                      key={comp.id}
                      className="text-center font-mono text-[11px] min-w-[120px]"
                    >
                      <div>{comp.name}</div>
                      <div className="text-[10px] text-primary font-normal">
                        {Number(comp.weight)}%
                      </div>
                    </TableHead>
                  ))}
                  <TableHead className="text-right font-mono text-[11px] w-28 bg-muted/40">
                    Total Sesi
                  </TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {students.length === 0 ? (
                  <TableRow>
                    <TableCell
                      colSpan={4 + components.length}
                      className="text-center py-8 text-muted-foreground"
                    >
                      Belum ada praktikan terdaftar di kelompok ini.
                    </TableCell>
                  </TableRow>
                ) : (
                  students.map((student, idx) => {
                    const rowScores = scores[student.studentEnrollmentId] || {};
                    const totalSesi = computeSessionTotalScore(components, rowScores);

                    return (
                      <TableRow key={student.studentEnrollmentId}>
                        <TableCell className="font-mono text-xs text-muted-foreground">
                          {idx + 1}
                        </TableCell>
                        <TableCell className="font-mono font-semibold text-xs text-primary">
                          {student.nim || "-"}
                        </TableCell>
                        <TableCell className="text-xs font-medium text-foreground">
                          {student.fullName}
                        </TableCell>
                        {components.map((comp) => {
                          const val = rowScores[comp.id] ?? "";
                          const displayNum = val === "" ? 0 : Number(val);

                          return (
                            <TableCell key={comp.id} className="text-center p-1.5">
                              {canEditScores ? (
                                <input
                                  type="number"
                                  min="0"
                                  max="100"
                                  step="0.5"
                                  placeholder="0"
                                  value={val}
                                  onChange={(e) =>
                                    handleScoreChange(
                                      student.studentEnrollmentId,
                                      comp.id,
                                      e.target.value
                                    )
                                  }
                                  aria-label={`Skor ${comp.name} untuk ${student.fullName}`}
                                  className="h-8 w-20 rounded border border-border/80 bg-surface-low px-2 text-center font-mono text-xs font-semibold text-foreground focus:border-primary focus:outline-none"
                                />
                              ) : (
                                <span className="inline-flex h-8 w-20 items-center justify-center rounded border border-border/40 bg-muted/20 font-mono text-xs text-muted-foreground">
                                  {displayNum.toFixed(2).replace(/\.00$/, "")}
                                </span>
                              )}
                            </TableCell>
                          );
                        })}
                        <TableCell className="text-right font-mono font-bold text-sm text-secondary bg-muted/20 tabular-numbers">
                          {totalSesi.toFixed(2)}
                        </TableCell>
                      </TableRow>
                    );
                  })
                )}
              </TableBody>
            </Table>
          </div>
        </>
      )}
    </div>
  );
}
