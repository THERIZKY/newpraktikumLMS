import { Suspense } from "react";
import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { connection } from "next/server";
import { auth } from "@/lib/auth";
import {
  getPracticumById,
  getSystemStudentsAvailableForPracticum,
  getAvailableAssistantsForPracticum,
} from "@/server/queries/practicum.queries";
import { isValidUuid } from "@/lib/utils";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import {
  PracticumWorkspaceClient,
  type PracticumSectionKey,
} from "@/components/practicums/practicum-workspace-client";
import {
  Building2,
  FileCheck2,
  GraduationCap,
  ArrowLeft,
} from "lucide-react";

const VALID_TABS = new Set<PracticumSectionKey>([
  "participants",
  "assistants",
  "classes",
  "assignments",
  "rubric",
  "letters",
]);

function PracticumDetailSkeleton() {
  return (
    <div className="space-y-6">
      <Skeleton className="h-44 w-full rounded-xl" />
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3">
        <Skeleton className="h-24 rounded-xl" />
        <Skeleton className="h-24 rounded-xl" />
        <Skeleton className="h-24 rounded-xl" />
        <Skeleton className="h-24 rounded-xl" />
        <Skeleton className="h-24 rounded-xl" />
      </div>
      <Skeleton className="h-80 w-full rounded-xl" />
    </div>
  );
}

async function PracticumDetailContent({
  params,
  searchParams,
}: {
  params: Promise<{ practicumId: string }>;
  searchParams: Promise<{ tab?: string }>;
}) {
  await connection();
  const [{ practicumId }, { tab }] = await Promise.all([params, searchParams]);
  if (!isValidUuid(practicumId)) {
    notFound();
  }
  const practicum = await getPracticumById(practicumId);

  if (!practicum) {
    notFound();
  }

  const session = await auth();
  if (!session?.user) {
    redirect("/login");
  }
  const userRole = session.user.role;
  const userId = session.user.id;

  if (userRole === "LAB_ADMIN" && practicum.laboratory.adminId !== userId) {
    redirect("/practicums");
  }
  if (
    userRole === "ASSISTANT" &&
    !practicum.assistantAssignments.some((a) => a.assistant.id === userId)
  ) {
    redirect("/practicums");
  }
  if (
    userRole === "STUDENT" &&
    !practicum.participants.some((p) => p.studentId === userId) &&
    !practicum.classes.some((c) =>
      c.studentEnrollments.some((e) => e.studentId === userId)
    )
  ) {
    redirect("/practicums");
  }

  const canManage = ["SYSTEM_ADMIN", "LAB_ADMIN"].includes(userRole || "");
  const canCreateAssignment = ["SYSTEM_ADMIN", "LAB_ADMIN", "ASSISTANT"].includes(
    userRole || ""
  );

  const [availableSystemStudents, availableAssistants] = canManage
    ? await Promise.all([
        getSystemStudentsAvailableForPracticum(practicumId),
        getAvailableAssistantsForPracticum(practicumId),
      ])
    : [[], []];

  const visibleClasses =
    userRole === "STUDENT"
      ? practicum.classes.filter((c) =>
          c.studentEnrollments.some((e) => e.studentId === userId)
        )
      : practicum.classes;

  // Map studentId -> enrolled class shift inside this practicum
  const studentShiftMap = new Map<string, { id: string; name: string }>();
  for (const cls of practicum.classes) {
    for (const enr of cls.studentEnrollments) {
      studentShiftMap.set(enr.studentId, { id: cls.id, name: cls.name });
    }
  }

  const participantRows = practicum.participants.map((p) => {
    const shift = studentShiftMap.get(p.studentId);
    return {
      studentId: p.student.id,
      username: p.student.username,
      fullName: p.student.fullName,
      nim: p.student.nim,
      email: p.student.email,
      phone: p.student.phone,
      isActive: p.student.isActive,
      assignedClassId: shift?.id || null,
      assignedClassName: shift?.name || null,
    };
  });

  const totalWeight =
    Math.round(
      practicum.gradingComponents.reduce(
        (acc, gc) => acc + Number(gc.weight) * 10000,
        0
      )
    ) / 100;

  const totalEnrolledSeats = practicum.classes.reduce(
    (acc, c) => acc + c._count.studentEnrollments,
    0
  );
  const totalMaxSeats = practicum.classes.reduce(
    (acc, c) => acc + c.maxStudents,
    0
  );

  const defaultSection: PracticumSectionKey =
    tab && VALID_TABS.has(tab as PracticumSectionKey)
      ? (tab as PracticumSectionKey)
      : canManage
      ? "participants"
      : "classes";

  return (
    <div className="space-y-6">
      {/* Top Breadcrumb-style Back Links */}
      <div className="flex flex-wrap items-center gap-2">
        {canManage && (
          <Button asChild variant="ghost" size="sm" className="text-xs">
            <Link href={`/laboratories/${practicum.laboratoryId}`}>
              <ArrowLeft className="h-3.5 w-3.5 mr-1" />
              Lab: {practicum.laboratory.code}
            </Link>
          </Button>
        )}
        <Button asChild variant="ghost" size="sm" className="text-xs">
          <Link href="/practicums">
            {!canManage && <ArrowLeft className="h-3.5 w-3.5 mr-1" />}
            Katalog Praktikum
          </Link>
        </Button>
      </div>

      {/* Clear Hero Header & Summary Metrics */}
      <div className="rounded-xl border border-border bg-card p-6 shadow-sm space-y-5">
        <div className="flex flex-col lg:flex-row lg:items-start justify-between gap-4">
          <div className="space-y-1.5">
            <div className="flex flex-wrap items-center gap-2">
              <Badge variant="neonPink" className="font-mono text-xs font-bold">
                {practicum.code}
              </Badge>
              <Badge variant="neonCyan" className="text-[10px] font-mono">
                TA {practicum.academicYear} • Semester{" "}
                {practicum.semester === "EVEN" ? "Genap" : "Ganjil"}
              </Badge>
              <span className="text-xs text-muted-foreground font-mono flex items-center gap-1">
                <Building2 className="h-3.5 w-3.5 text-secondary" />
                {practicum.laboratory.name}
              </span>
            </div>
            <h1 className="text-2xl font-bold tracking-tight text-foreground font-sans">
              {practicum.name}
            </h1>
            <p className="text-xs sm:text-sm text-muted-foreground max-w-3xl leading-relaxed">
              {practicum.description ||
                "Pusat pengelolaan peserta praktikum, pembagian kelompok & jadwal, sesi pertemuan, penugasan laporan, dan evaluasi nilai akhir."}
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2.5 shrink-0">
            <Button asChild size="sm" variant="outline" className="text-xs h-9">
              <Link
                href={
                  userRole === "STUDENT"
                    ? `/submissions?practicumId=${practicum.id}`
                    : `/practicums/${practicum.id}/submissions`
                }
              >
                <FileCheck2 className="h-4 w-4 mr-1.5 text-secondary" />
                {userRole === "STUDENT" ? "Tugas & Pengumpulan" : "Review Pengumpulan Tugas"}
              </Link>
            </Button>
            <Button asChild size="sm" className="text-xs h-9">
              <Link
                href={
                  userRole === "STUDENT"
                    ? "/grades"
                    : `/practicums/${practicum.id}/grades`
                }
              >
                <GraduationCap className="h-4 w-4 mr-1.5" />
                {userRole === "STUDENT" ? "Nilai & Transkrip" : "Spreadsheet Nilai & Publikasi"}
              </Link>
            </Button>
          </div>
        </div>

        {/* 4 Scannable KPI Pills */}
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 pt-4 border-t border-border/60">
          <div className="rounded-lg bg-surface-low p-3 border border-border/60">
            <span className="text-[10px] font-mono uppercase text-muted-foreground block">
              Total Peserta Praktikum
            </span>
            <span className="text-lg font-bold font-mono text-foreground">
              {participantRows.length}{" "}
              <span className="text-xs font-normal text-muted-foreground">Mahasiswa</span>
            </span>
          </div>
          <div className="rounded-lg bg-surface-low p-3 border border-border/60">
            <span className="text-[10px] font-mono uppercase text-muted-foreground block">
              Keterisian Kelompok &amp; Jadwal
            </span>
            <span className="text-lg font-bold font-mono text-secondary">
              {totalEnrolledSeats} / {totalMaxSeats || 0}{" "}
              <span className="text-xs font-normal text-muted-foreground">
                ({practicum.classes.length} Kelompok)
              </span>
            </span>
          </div>
          <div className="rounded-lg bg-surface-low p-3 border border-border/60">
            <span className="text-[10px] font-mono uppercase text-muted-foreground block">
              Target Pertemuan
            </span>
            <span className="text-lg font-bold font-mono text-foreground">
              {practicum.totalSessions}{" "}
              <span className="text-xs font-normal text-muted-foreground">Sesi / Kelompok</span>
            </span>
          </div>
          <div className="rounded-lg bg-surface-low p-3 border border-border/60">
            <span className="text-[10px] font-mono uppercase text-muted-foreground block">
              Total Bobot Penilaian
            </span>
            <span
              className={`text-lg font-bold font-mono ${
                Math.round(totalWeight) === 100 ? "text-emerald-400" : "text-amber-400"
              }`}
            >
              {totalWeight}%{" "}
              <span className="text-xs font-normal text-muted-foreground">
                ({practicum.gradingComponents.length} Komponen)
              </span>
            </span>
          </div>
        </div>
      </div>

      <PracticumWorkspaceClient
        practicumId={practicum.id}
        practicumName={practicum.name}
        practicumCode={practicum.code}
        allowPerSessionAssistant={practicum.allowPerSessionAssistant}
        initialSection={defaultSection}
        canManage={canManage}
        canCreateAssignment={canCreateAssignment}
        isSystemAdmin={userRole === "SYSTEM_ADMIN"}
        isStudent={userRole === "STUDENT"}
        participants={userRole === "STUDENT" ? participantRows.filter((p) => p.studentId === userId) : participantRows}
        availableSystemStudents={availableSystemStudents}
        assistants={practicum.assistantAssignments}
        availableAssistants={availableAssistants}
        classes={visibleClasses}
        gradingComponents={practicum.gradingComponents.map((gc) => ({
          id: gc.id,
          name: gc.name,
          weight: Number(gc.weight),
          order: gc.order,
          isPerSession: gc.isPerSession,
          aggregationMethod: gc.aggregationMethod,
          maxScore: Number(gc.maxScore) || 100,
          isSystemLocked: gc.isSystemLocked,
          systemType: gc.systemType,
        }))}
        gradeLetters={practicum.gradeLetters.map((gl) => ({
          id: gl.id,
          letter: gl.letter,
          minScore: Number(gl.minScore),
          maxScore: Number(gl.maxScore),
          gradePoint: Number(gl.gradePoint),
        }))}
        assignments={practicum.assignments.map((asg) => ({
          id: asg.id,
          title: asg.title,
          type: asg.type,
          deadline: asg.deadline,
          latePenaltyPercentage:
            asg.latePenaltyPercentage !== null
              ? Number(asg.latePenaltyPercentage)
              : null,
          session: asg.session,
          _count: asg._count,
        }))}
        totalWeight={totalWeight}
      />
    </div>
  );
}

export default function PracticumDetailPage({
  params,
  searchParams,
}: {
  params: Promise<{ practicumId: string }>;
  searchParams: Promise<{ tab?: string }>;
}) {
  return (
    <Suspense fallback={<PracticumDetailSkeleton />}>
      <PracticumDetailContent params={params} searchParams={searchParams} />
    </Suspense>
  );
}
