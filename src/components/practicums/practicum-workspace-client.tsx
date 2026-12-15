"use client";

import * as React from "react";
import Link from "next/link";
import {
  Card,
  CardContent,
  CardDescription,
  CardFooter,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { CreateClassDialog } from "@/components/practicums/create-class-dialog";
import { GradingComponentDialog } from "@/components/practicums/grading-component-dialog";
import { ManageGradingComponentsDialog } from "@/components/grades/manage-grading-components-dialog";
import { CreateAssignmentDialog } from "@/components/practicums/create-assignment-dialog";
import {
  PracticumParticipantsPanel,
  type AvailableSystemStudent,
  type PracticumParticipantRow,
} from "@/components/practicums/practicum-participants-panel";
import {
  PracticumAssistantsPanel,
  type AvailableAssistantCandidate,
  type PracticumAssistantItem,
} from "@/components/practicums/practicum-assistants-panel";
import { formatDateTime, formatWeightPercent } from "@/lib/utils";
import type { AggregationMethod, GradingComponentSystemType } from "@prisma/client";
import {
  Users,
  CalendarDays,
  FileCheck2,
  Award,
  Sparkles,
  ArrowRight,
  MapPin,
  ShieldCheck,
  AlertCircle,
  CheckCircle2,
} from "lucide-react";

export type PracticumSectionKey =
  | "participants"
  | "assistants"
  | "classes"
  | "assignments"
  | "rubric"
  | "letters";

interface ClassItem {
  id: string;
  name: string;
  scheduleDay: string;
  scheduleTime: string;
  room: string | null;
  maxStudents: number;
  sessions: {
    id: string;
    sessionNumber: number;
    title: string;
    assistantId: string | null;
    assistant: { id: string; fullName: string; nim: string | null } | null;
  }[];
  _count: { studentEnrollments: number; sessions: number };
}

interface GradingComponentItem {
  id: string;
  name: string;
  weight: number;
  order: number;
  isPerSession: boolean;
  aggregationMethod: AggregationMethod | null;
  maxScore: number;
  isSystemLocked?: boolean;
  systemType?: GradingComponentSystemType | null;
}

interface GradeLetterItem {
  id: string;
  letter: string;
  minScore: number;
  maxScore: number;
  gradePoint: number;
}

interface AssignmentItem {
  id: string;
  title: string;
  type: string;
  deadline: Date | string;
  latePenaltyPercentage: number | null;
  session?: { sessionNumber: number; title: string } | null;
  _count?: { submissions: number };
}

export function PracticumWorkspaceClient({
  practicumId,
  practicumName,
  practicumCode,
  allowPerSessionAssistant,
  initialSection,
  canManage,
  canCreateAssignment,
  isSystemAdmin,
  isStudent = false,
  participants,
  availableSystemStudents,
  assistants,
  availableAssistants,
  classes,
  gradingComponents,
  gradeLetters,
  assignments,
  totalWeight,
}: {
  practicumId: string;
  practicumName: string;
  practicumCode: string;
  allowPerSessionAssistant: boolean;
  initialSection: PracticumSectionKey;
  canManage: boolean;
  canCreateAssignment: boolean;
  isSystemAdmin: boolean;
  isStudent?: boolean;
  participants: PracticumParticipantRow[];
  availableSystemStudents: AvailableSystemStudent[];
  assistants: PracticumAssistantItem[];
  availableAssistants: AvailableAssistantCandidate[];
  classes: ClassItem[];
  gradingComponents: GradingComponentItem[];
  gradeLetters: GradeLetterItem[];
  assignments: AssignmentItem[];
  totalWeight: number;
}) {
  const [activeSection, setActiveSection] =
    React.useState<PracticumSectionKey>(initialSection);
  const [prevInitialSection, setPrevInitialSection] =
    React.useState<PracticumSectionKey>(initialSection);

  if (initialSection !== prevInitialSection) {
    setPrevInitialSection(initialSection);
    setActiveSection(initialSection);
  }

  const unassignedCount = participants.filter((p) => !p.assignedClassId).length;

  const sections: {
    key: PracticumSectionKey;
    step: string;
    title: string;
    subtitle: string;
    badgeText: string;
    badgeVariant: "present" | "neonCyan" | "default" | "late" | "outline";
    icon: React.ComponentType<{ className?: string }>;
  }[] = [
    {
      key: "participants",
      step: "01",
      title: "Peserta Praktikum",
      subtitle: "Mahasiswa terdaftar di praktikum ini",
      badgeText: `${participants.length} Mhs`,
      badgeVariant: unassignedCount > 0 && canManage ? "late" : "present",
      icon: Users,
    },
    {
      key: "assistants",
      step: "02",
      title: "Asisten Praktikum",
      subtitle: allowPerSessionAssistant
        ? "Tim asprak & rotasi per pertemuan"
        : "Tim asprak pengampu praktikum",
      badgeText: `${assistants.length} Asprak`,
      badgeVariant: assistants.length === 0 && canManage ? "late" : "neonCyan",
      icon: ShieldCheck,
    },
    {
      key: "classes",
      step: "03",
      title: "Kelompok & Jadwal",
      subtitle: "Bagi peserta ke kelompok, jadwal & sesi",
      badgeText: `${classes.length} Kelompok`,
      badgeVariant: "neonCyan",
      icon: CalendarDays,
    },
    {
      key: "assignments",
      step: "04",
      title: "Tugas & Laporan",
      subtitle: "Instruksi laporan, deadline & pengumpulan",
      badgeText: `${assignments.length} Tugas`,
      badgeVariant: "default",
      icon: FileCheck2,
    },
    {
      key: "rubric",
      step: "05",
      title: "Komponen Nilai",
      subtitle: "Bobot penilaian & metode agregasi",
      badgeText: `${totalWeight}%`,
      badgeVariant: Math.round(totalWeight) === 100 ? "present" : "late",
      icon: Award,
    },
    {
      key: "letters",
      step: "06",
      title: "Standar Nilai Huruf",
      subtitle: "Rentang skor akhir ke A s.d. E",
      badgeText: `${gradeLetters.length} Grade`,
      badgeVariant: "outline",
      icon: Sparkles,
    },
  ];

  return (
    <div className="space-y-6">
      {/* Guided Workflow Strip for Lab Admin / System Admin */}
      {canManage && (
        <div className="rounded-xl border border-border bg-surface-low/70 px-4 py-3 flex flex-wrap items-center justify-between gap-3 text-xs">
          <div className="flex flex-wrap items-center gap-2">
            <span className="font-mono text-[10px] uppercase tracking-wider text-secondary font-bold">
              Alur Kerja Lab Admin:
            </span>
            <button
              type="button"
              onClick={() => setActiveSection("participants")}
              className="inline-flex items-center gap-1.5 hover:text-primary transition-colors cursor-pointer"
            >
              <span className="h-4 w-4 rounded-full bg-primary/20 text-primary font-mono text-[10px] font-bold flex items-center justify-center">
                1
              </span>
              <span className="font-medium text-foreground">Tambah Peserta Praktikum</span>
            </button>
            <span className="text-muted-foreground">→</span>
            <button
              type="button"
              onClick={() => setActiveSection("assistants")}
              className="inline-flex items-center gap-1.5 hover:text-primary transition-colors cursor-pointer"
            >
              <span className="h-4 w-4 rounded-full bg-secondary/20 text-secondary font-mono text-[10px] font-bold flex items-center justify-center">
                2
              </span>
              <span className="font-medium text-foreground">Tugaskan Asprak</span>
            </button>
            <span className="text-muted-foreground">→</span>
            <button
              type="button"
              onClick={() => setActiveSection("classes")}
              className="inline-flex items-center gap-1.5 hover:text-primary transition-colors cursor-pointer"
            >
              <span className="h-4 w-4 rounded-full bg-secondary/20 text-secondary font-mono text-[10px] font-bold flex items-center justify-center">
                3
              </span>
              <span className="font-medium text-foreground">Buka Kelompok &amp; Enroll Peserta</span>
            </button>
            <span className="text-muted-foreground">→</span>
            <button
              type="button"
              onClick={() => setActiveSection("assignments")}
              className="inline-flex items-center gap-1.5 hover:text-primary transition-colors cursor-pointer"
            >
              <span className="h-4 w-4 rounded-full bg-muted text-foreground font-mono text-[10px] font-bold flex items-center justify-center">
                4
              </span>
              <span className="font-medium text-foreground">Kelola Sesi, Tugas &amp; Nilai</span>
            </button>
          </div>
          {unassignedCount > 0 && (
            <Badge variant="late" className="font-mono text-[10px]">
              {unassignedCount} peserta belum masuk kelompok
            </Badge>
          )}
        </div>
      )}

      {/* 6 Self-Explanatory Section Selector Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-6 gap-3">
        {sections.map((sec) => {
          const Icon = sec.icon;
          const isActive = activeSection === sec.key;

          return (
            <button
              key={sec.key}
              type="button"
              onClick={() => setActiveSection(sec.key)}
              className={`text-left rounded-xl p-3.5 border transition-all cursor-pointer flex flex-col justify-between gap-2.5 ${
                isActive
                  ? "bg-primary/10 border-primary shadow-[0_0_18px_rgba(255,45,120,0.16)]"
                  : "bg-card border-border hover:border-primary/40 hover:bg-muted/30"
              }`}
            >
              <div className="flex items-center justify-between w-full gap-2">
                <div className="flex items-center gap-2">
                  <div
                    className={`p-1.5 rounded-lg border ${
                      isActive
                        ? "bg-primary/20 border-primary/50 text-primary"
                        : "bg-muted/50 border-border text-muted-foreground"
                    }`}
                  >
                    <Icon className="h-4 w-4" />
                  </div>
                  <span className="font-mono text-[10px] text-muted-foreground">
                    #{sec.step}
                  </span>
                </div>
                <Badge variant={sec.badgeVariant} className="font-mono text-[10px]">
                  {sec.badgeText}
                </Badge>
              </div>

              <div>
                <div className="text-xs font-bold text-foreground font-sans">
                  {sec.title}
                </div>
                <div className="text-[11px] text-muted-foreground line-clamp-2 mt-0.5 leading-snug">
                  {sec.subtitle}
                </div>
              </div>
            </button>
          );
        })}
      </div>

      {/* SECTION 1: PESERTA PRAKTIKUM */}
      {activeSection === "participants" && (
        <div className="space-y-4">
          <div>
            <h2 className="text-base font-bold text-foreground">
              Daftar Peserta Praktikum ({participants.length} Mahasiswa)
            </h2>
            <p className="text-xs text-muted-foreground mt-0.5">
              Mahasiswa yang terdaftar sebagai peserta resmi {practicumName} dan siap ditempatkan ke kelompok &amp; jadwal.
            </p>
          </div>

          <PracticumParticipantsPanel
            practicumId={practicumId}
            practicumCode={practicumCode}
            participants={participants}
            availableSystemStudents={availableSystemStudents}
            canManage={canManage}
            isSystemAdmin={isSystemAdmin}
            onJumpToClasses={() => setActiveSection("classes")}
          />
        </div>
      )}

      {/* SECTION 2: ASISTEN PRAKTIKUM */}
      {activeSection === "assistants" && (
        <PracticumAssistantsPanel
          practicumId={practicumId}
          practicumCode={practicumCode}
          assistants={assistants}
          availableAssistants={availableAssistants}
          allowPerSessionAssistant={allowPerSessionAssistant}
          classes={classes}
          canManage={canManage}
        />
      )}

      {/* SECTION 3: KELOMPOK & JADWAL */}
      {activeSection === "classes" && (
        <div className="space-y-4">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div>
              <h2 className="text-base font-bold text-foreground">
                Daftar Kelompok &amp; Jadwal Praktikum
              </h2>
              <p className="text-xs text-muted-foreground mt-0.5">
                Buka sebuah kelompok untuk memasukkan peserta praktikum ke jadwal tersebut serta mengelola modul &amp; presensi tiap pertemuan.
              </p>
            </div>
            {canManage && <CreateClassDialog practicumId={practicumId} />}
          </div>

          {canManage && unassignedCount > 0 && classes.length > 0 && (
            <div className="rounded-xl border border-amber-500/35 bg-amber-500/10 p-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs">
              <div className="flex items-center gap-2 text-amber-400">
                <AlertCircle className="h-4 w-4 shrink-0" />
                <span>
                  Ada <strong>{unassignedCount} peserta praktikum</strong> yang belum memiliki kelompok. Klik tombol <strong>Kelola Kelompok, Enroll &amp; Sesi</strong> pada kartu di bawah.
                </span>
              </div>
              <button
                type="button"
                onClick={() => setActiveSection("participants")}
                className="font-mono text-[11px] text-amber-300 hover:underline shrink-0 cursor-pointer"
              >
                Lihat Daftar Peserta →
              </button>
            </div>
          )}

          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
            {classes.length === 0 ? (
              <div className="col-span-full py-14 text-center text-muted-foreground border border-dashed rounded-xl bg-card/50">
                <CalendarDays className="mx-auto h-8 w-8 mb-2 opacity-40 text-primary" />
                <p className="text-sm font-semibold text-foreground">
                  Belum ada kelompok &amp; jadwal dibuka untuk praktikum ini.
                </p>
                {canManage && (
                  <p className="text-xs mt-1">
                    Klik tombol <strong>Buka Kelompok &amp; Jadwal Baru</strong> di kanan atas untuk membuat jadwal kelompok dan sesi otomatis.
                  </p>
                )}
              </div>
            ) : (
              classes.map((cls) => {
                const enrolled = cls._count.studentEnrollments;
                const fillPct = Math.min(
                  100,
                  Math.round((enrolled / Math.max(1, cls.maxStudents)) * 100)
                );

                return (
                  <Card
                    key={cls.id}
                    className="flex flex-col justify-between hover:border-primary/50 transition-all"
                  >
                    <CardHeader className="pb-3">
                      <div className="flex items-start justify-between gap-2">
                        <CardTitle className="text-base font-bold text-foreground">
                          {cls.name}
                        </CardTitle>
                        <Badge variant="neonCyan" className="font-mono text-[10px] shrink-0">
                          {cls._count.sessions} Sesi
                        </Badge>
                      </div>
                      <CardDescription className="text-xs font-mono flex flex-col gap-1 mt-1">
                        <span className="flex items-center gap-1.5 text-foreground/90">
                          <CalendarDays className="h-3.5 w-3.5 text-secondary shrink-0" />
                          {cls.scheduleDay}, {cls.scheduleTime}
                        </span>
                        <span className="flex items-center gap-1.5 text-muted-foreground">
                          <MapPin className="h-3.5 w-3.5 text-primary shrink-0" />
                          {cls.room || "Ruang Lab Utama"}
                        </span>
                      </CardDescription>
                    </CardHeader>

                    <CardContent className="space-y-3 pt-0">
                      {/* Capacity bar */}
                      <div className="space-y-1.5 rounded-lg bg-surface-low p-2.5 border border-border/60">
                        <div className="flex items-center justify-between text-[11px] font-mono">
                          <span className="text-muted-foreground">Kuota Praktikan</span>
                          <span className="font-bold text-foreground">
                            {enrolled} / {cls.maxStudents} Kursi
                          </span>
                        </div>
                        <div className="h-1.5 w-full rounded-full bg-muted overflow-hidden">
                          <div
                            className="h-full rounded-full bg-gradient-to-r from-secondary to-primary"
                            style={{ width: `${fillPct}%` }}
                          />
                        </div>
                      </div>

                      {/* Per-session assistant indicator (only when rotation mode enabled) */}
                      {allowPerSessionAssistant && (
                        <div className="rounded-lg bg-muted/30 p-2.5 text-xs border border-border/40 flex items-center justify-between">
                          <span className="text-[10px] text-muted-foreground uppercase font-mono flex items-center gap-1">
                            <ShieldCheck className="h-3 w-3 text-secondary" />
                            Rotasi Asprak Sesi
                          </span>
                          <Badge variant="outline" className="text-[10px] font-mono">
                            {cls.sessions.filter((s) => Boolean(s.assistantId)).length} /{" "}
                            {cls._count.sessions} Sesi
                          </Badge>
                        </div>
                      )}
                    </CardContent>

                    <CardFooter className="pt-3 border-t border-border/50">
                      <Button
                        asChild
                        variant="default"
                        size="sm"
                        className="w-full text-xs justify-between"
                      >
                        <Link href={`/practicums/${practicumId}/classes/${cls.id}`}>
                          <span>Kelola Kelompok, Enroll &amp; Sesi</span>
                          <ArrowRight className="h-3.5 w-3.5" />
                        </Link>
                      </Button>
                    </CardFooter>
                  </Card>
                );
              })
            )}
          </div>
        </div>
      )}

      {/* SECTION 3: TUGAS & LAPORAN */}
      {activeSection === "assignments" && (
        <div className="space-y-4">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div>
              <h2 className="text-base font-bold text-foreground">
                Daftar Tugas & Laporan Praktikum
              </h2>
              <p className="text-xs text-muted-foreground mt-0.5">
                Kelola instruksi penugasan, batas waktu pengumpulan, dan buka antrean review versi berkas mahasiswa.
              </p>
            </div>
            <div className="flex items-center gap-2">
              <Button asChild size="sm" variant="outline" className="text-xs">
                <Link
                  href={
                    isStudent
                      ? `/submissions?practicumId=${practicumId}`
                      : `/practicums/${practicumId}/submissions`
                  }
                >
                  <FileCheck2 className="h-3.5 w-3.5 mr-1 text-secondary" />
                  {isStudent ? "Halaman Pengumpulan Saya" : "Buka Antrean Pengumpulan"}
                </Link>
              </Button>
              {canCreateAssignment && (
                <CreateAssignmentDialog practicumId={practicumId} />
              )}
            </div>
          </div>

          <Card>
            <CardContent className="p-0">
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>Judul Tugas</TableHead>
                    <TableHead>Tipe</TableHead>
                    <TableHead>Sesi Terkait</TableHead>
                    <TableHead>Batas Waktu (Deadline)</TableHead>
                    <TableHead>Terkumpul</TableHead>
                    <TableHead className="text-right">Aksi</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {assignments.length === 0 ? (
                    <TableRow>
                      <TableCell colSpan={6} className="text-center py-10 text-muted-foreground">
                        Belum ada tugas dibuat untuk praktikum ini.
                      </TableCell>
                    </TableRow>
                  ) : (
                    assignments.map((asg) => (
                      <TableRow key={asg.id}>
                        <TableCell className="font-semibold text-xs text-foreground">
                          {asg.title}
                        </TableCell>
                        <TableCell>
                          <Badge variant="outline" className="text-[10px] font-mono">
                            {asg.type}
                          </Badge>
                        </TableCell>
                        <TableCell className="font-mono text-xs text-muted-foreground">
                          {asg.session
                            ? `Sesi ${asg.session.sessionNumber}`
                            : "Umum / Akhir"}
                        </TableCell>
                        <TableCell className="font-mono text-xs text-amber-400">
                          {formatDateTime(asg.deadline)}
                        </TableCell>
                        <TableCell className="font-mono text-xs">
                          {asg._count?.submissions ?? 0} Berkas
                        </TableCell>
                        <TableCell className="text-right">
                          <Button asChild size="sm" variant="outline" className="text-xs h-7">
                            <Link
                              href={
                                isStudent
                                  ? `/submissions?practicumId=${practicumId}`
                                  : `/practicums/${practicumId}/submissions`
                              }
                            >
                              {isStudent ? "Kumpulkan Tugas" : "Periksa Pengumpulan"}
                            </Link>
                          </Button>
                        </TableCell>
                      </TableRow>
                    ))
                  )}
                </TableBody>
              </Table>
            </CardContent>
          </Card>
        </div>
      )}

      {/* SECTION 4: SKEMA & BOBOT NILAI */}
      {activeSection === "rubric" && (
        <div className="space-y-4">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div>
              <h2 className="text-base font-bold text-foreground">
                Komponen & Bobot Penilaian Akhir
              </h2>
              <p className="text-xs text-muted-foreground mt-0.5 flex items-center gap-1.5">
                Total akumulasi bobot saat ini:{" "}
                <span
                  className={`inline-flex items-center gap-1 font-mono font-bold ${
                    Math.round(totalWeight) === 100
                      ? "text-emerald-400"
                      : "text-amber-400"
                  }`}
                >
                  {Math.round(totalWeight) === 100 ? (
                    <CheckCircle2 className="h-3.5 w-3.5" />
                  ) : (
                    <AlertCircle className="h-3.5 w-3.5" />
                  )}
                  {totalWeight}%{" "}
                  {Math.round(totalWeight) === 100
                    ? "(Valid 100%)"
                    : "(Disarankan tepat 100%)"}
                </span>
              </p>
            </div>
            {canManage && (
              <div className="flex items-center gap-2">
                <ManageGradingComponentsDialog
                  practicumId={practicumId}
                  practicumName={practicumName}
                  components={gradingComponents}
                />
                <GradingComponentDialog practicumId={practicumId} />
              </div>
            )}
          </div>

          <Card>
            <CardContent className="p-0">
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead className="w-16">Urutan</TableHead>
                    <TableHead>Nama Komponen</TableHead>
                    <TableHead>Bobot (%)</TableHead>
                    <TableHead>Frekuensi Nilai</TableHead>
                    <TableHead>Rumus Agregasi Sesi</TableHead>
                    <TableHead>Skor Maks</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {gradingComponents.length === 0 ? (
                    <TableRow>
                      <TableCell colSpan={6} className="text-center py-8 text-muted-foreground">
                        Belum ada komponen penilaian diset.
                      </TableCell>
                    </TableRow>
                  ) : (
                    gradingComponents.map((gc) => {
                      const isWeeklySystem = Boolean(
                        gc.isSystemLocked || gc.systemType === "WEEKLY_ACCUMULATION"
                      );
                      return (
                        <TableRow key={gc.id}>
                          <TableCell className="font-mono text-xs">{gc.order}</TableCell>
                          <TableCell className="font-semibold text-xs text-foreground">
                            <div className="flex items-center gap-2">
                              <span>{gc.name}</span>
                              {isWeeklySystem && (
                                <Badge variant="neonCyan" className="text-[10px] font-mono">
                                  Sistem • Otomatis
                                </Badge>
                              )}
                            </div>
                          </TableCell>
                          <TableCell className="font-mono font-bold text-primary">
                            {formatWeightPercent(gc.weight)}%
                          </TableCell>
                          <TableCell>
                            <Badge
                              variant={isWeeklySystem || gc.isPerSession ? "neonCyan" : "outline"}
                              className="text-[10px]"
                            >
                              {isWeeklySystem
                                ? "Akumulasi Mingguan"
                                : gc.isPerSession
                                ? "Dinilai Tiap Sesi"
                                : "Nilai Tunggal Akhir"}
                            </Badge>
                          </TableCell>
                          <TableCell className="font-mono text-xs">
                            {isWeeklySystem ? (
                              <Badge variant="outline" className="text-[10px] font-mono">
                                AVG SESI
                              </Badge>
                            ) : gc.aggregationMethod ? (
                              <Badge variant="outline" className="text-[10px] font-mono">
                                {gc.aggregationMethod}
                              </Badge>
                            ) : (
                              "-"
                            )}
                          </TableCell>
                          <TableCell className="font-mono text-xs">{gc.maxScore}</TableCell>
                        </TableRow>
                      );
                    })
                  )}
                </TableBody>
              </Table>
            </CardContent>
          </Card>
        </div>
      )}

      {/* SECTION 5: STANDAR NILAI HURUF */}
      {activeSection === "letters" && (
        <div className="space-y-4">
          <div>
            <h2 className="text-base font-bold text-foreground">
              Tabel Konversi Skor Akhir ke Huruf Mutu
            </h2>
            <p className="text-xs text-muted-foreground mt-0.5">
              Digunakan otomatis saat kalkulasi progresif dan publikasi nilai akhir di Buku Nilai.
            </p>
          </div>

          <Card>
            <CardContent className="p-0">
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>Huruf Mutu</TableHead>
                    <TableHead>Rentang Skor Akhir (0 – 100)</TableHead>
                    <TableHead>Bobot Angka (IP)</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {gradeLetters.length === 0 ? (
                    <TableRow>
                      <TableCell colSpan={3} className="text-center py-8 text-muted-foreground">
                        Belum ada konversi huruf diset.
                      </TableCell>
                    </TableRow>
                  ) : (
                    gradeLetters.map((gl) => (
                      <TableRow key={gl.id}>
                        <TableCell className="font-mono font-bold text-base text-primary">
                          {gl.letter}
                        </TableCell>
                        <TableCell className="font-mono text-xs">
                          {gl.minScore.toFixed(2)} s.d. {gl.maxScore.toFixed(2)}
                        </TableCell>
                        <TableCell className="font-mono text-xs font-semibold text-secondary">
                          {gl.gradePoint.toFixed(2)}
                        </TableCell>
                      </TableRow>
                    ))
                  )}
                </TableBody>
              </Table>
            </CardContent>
          </Card>
        </div>
      )}
    </div>
  );
}
