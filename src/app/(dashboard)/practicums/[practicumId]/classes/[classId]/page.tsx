import { Suspense } from "react";
import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { connection } from "next/server";
import { auth } from "@/lib/auth";
import { getClassWithDetails } from "@/server/queries/session.queries";
import { getAvailableStudentsForClass } from "@/server/queries/practicum.queries";
import { Card, CardContent, CardDescription, CardFooter, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { EnrollStudentDialog } from "@/components/classes/enroll-student-dialog";
import { RemoveClassStudentButton } from "@/components/classes/remove-class-student-button";
import { ViewAssistantsDialog } from "@/components/classes/view-assistants-dialog";
import { SessionAssistantSelect } from "@/components/practicums/session-assistant-select";
import { EditSessionScheduleDialog } from "@/components/sessions/edit-session-schedule-dialog";
import {
  CalendarDays,
  Users,
  ArrowLeft,
  ArrowRight,
  ShieldCheck,
} from "lucide-react";
import { formatDate, isValidUuid } from "@/lib/utils";

function ClassWorkspaceSkeleton() {
  return (
    <div className="space-y-6">
      <Skeleton className="h-32 w-full rounded-lg" />
      <Skeleton className="h-10 w-80 rounded-md" />
      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
        <Skeleton className="h-44 rounded-lg" />
        <Skeleton className="h-44 rounded-lg" />
        <Skeleton className="h-44 rounded-lg" />
      </div>
    </div>
  );
}

async function ClassWorkspaceContent({
  params,
}: {
  params: Promise<{ practicumId: string; classId: string }>;
}) {
  await connection();
  const { practicumId, classId } = await params;
  if (!isValidUuid(practicumId) || !isValidUuid(classId)) {
    notFound();
  }
  const pClass = await getClassWithDetails(classId);

  if (!pClass || pClass.practicumId !== practicumId) {
    notFound();
  }

  const session = await auth();
  if (!session?.user) {
    redirect("/login");
  }
  const userRole = session.user.role;
  const userId = session.user.id;

  if (userRole === "LAB_ADMIN" && pClass.practicum.laboratory.adminId !== userId) {
    redirect("/practicums");
  }
  if (
    userRole === "ASSISTANT" &&
    !pClass.practicum.assistantAssignments.some((a) => a.assistant.id === userId)
  ) {
    redirect("/practicums");
  }
  if (
    userRole === "STUDENT" &&
    !pClass.studentEnrollments.some((e) => e.student.id === userId)
  ) {
    redirect("/practicums");
  }

  const canManage = ["SYSTEM_ADMIN", "LAB_ADMIN"].includes(userRole || "");
  const isStaff = ["SYSTEM_ADMIN", "LAB_ADMIN", "ASSISTANT"].includes(userRole || "");

  const availableStudents = canManage ? await getAvailableStudentsForClass(classId) : [];
  const practicumAssistantOptions = pClass.practicum.assistantAssignments.map((a) => ({
    id: a.assistant.id,
    fullName: a.assistant.fullName,
    nim: a.assistant.nim,
  }));
  const modalAssistants = pClass.practicum.assistantAssignments.map((a) => ({
    id: a.assistant.id,
    fullName: a.assistant.fullName,
    nim: a.assistant.nim,
    ...(isStaff ? { email: a.assistant.email, phone: a.assistant.phone } : {}),
  }));

  return (
    <div className="space-y-6">
      <div className="flex items-center gap-2">
        <Button asChild variant="ghost" size="sm" className="text-xs">
          <Link href={`/practicums/${practicumId}`}>
            <ArrowLeft className="h-3.5 w-3.5 mr-1" />
            Kembali ke {pClass.practicum.name}
          </Link>
        </Button>
      </div>

      <div className="rounded-lg border border-border bg-card p-6 shadow-sm">
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
          <div>
            <div className="flex flex-wrap items-center gap-2 mb-2">
              <Badge variant="outline" className="font-mono text-xs font-bold text-primary">
                {pClass.practicum.code}
              </Badge>
              <Badge variant="secondary" className="text-[10px] font-mono">
                {pClass.scheduleDay}, {pClass.scheduleTime}
              </Badge>
              <span className="text-xs text-muted-foreground font-mono">
                Ruang: {pClass.room || "Lab Utama"}
              </span>
            </div>
            <h1 className="text-2xl font-bold tracking-tight text-foreground font-sans">
              {pClass.name}
            </h1>
            <p className="text-xs text-muted-foreground mt-0.5">
              Mata Praktikum: <span className="font-semibold text-foreground">{pClass.practicum.name}</span>
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <Badge variant="outline" className="font-mono text-xs px-3 py-1.5">
              Kapasitas: {pClass.studentEnrollments.length} / {pClass.maxStudents} Praktikan
            </Badge>
            <ViewAssistantsDialog
              practicumId={practicumId}
              practicumCode={pClass.practicum.code}
              practicumName={pClass.practicum.name}
              assistants={modalAssistants}
              canManage={canManage}
              allowPerSessionAssistant={pClass.practicum.allowPerSessionAssistant}
            />
          </div>
        </div>
      </div>

      <Tabs defaultValue="sessions" className="w-full">
        <TabsList className="mb-4">
          <TabsTrigger value="sessions" className="text-xs flex items-center gap-1.5">
            <CalendarDays className="h-3.5 w-3.5" />
            Jadwal Sesi Pertemuan ({pClass.sessions.length})
          </TabsTrigger>
          {isStaff && (
            <TabsTrigger value="students" className="text-xs flex items-center gap-1.5">
              <Users className="h-3.5 w-3.5" />
              Praktikan Terdaftar ({pClass.studentEnrollments.length})
            </TabsTrigger>
          )}
        </TabsList>

        <TabsContent value="sessions" className="space-y-4">
          <div className="flex items-center justify-between">
            <div>
              <h3 className="text-sm font-semibold text-foreground">Daftar Sesi Pertemuan Praktikum</h3>
              <p className="text-xs text-muted-foreground">Pilih sesi untuk membuka workspace presensi bulk, modul PDF, dan penugasan sesi.</p>
            </div>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
            {pClass.sessions.length === 0 ? (
              <div className="col-span-full py-12 text-center text-muted-foreground border border-dashed rounded-lg">
                <CalendarDays className="mx-auto h-7 w-7 mb-2 opacity-40 text-primary" />
                <p className="text-xs font-medium">Belum ada sesi pertemuan dijadwalkan.</p>
              </div>
            ) : (
              pClass.sessions.map((sess) => (
                <Card
                  key={sess.id}
                  className="flex flex-col justify-between hover:border-primary/50 transition-colors"
                >
                  <CardHeader className="pb-3">
                    <div className="flex items-center justify-between gap-2">
                      <Badge variant="outline" className="font-mono text-xs font-semibold text-primary">
                        Sesi {sess.sessionNumber}
                      </Badge>
                      <div className="flex items-center gap-1">
                        <Badge
                          variant={
                            sess.status === "COMPLETED"
                              ? "present"
                              : sess.status === "IN_PROGRESS"
                              ? "neonCyan"
                              : "secondary"
                          }
                          className="text-[10px]"
                        >
                          {sess.status}
                        </Badge>
                        {isStaff && (
                          <EditSessionScheduleDialog
                            compact
                            session={{
                              id: sess.id,
                              sessionNumber: sess.sessionNumber,
                              title: sess.title,
                              date: sess.date,
                              startTime: sess.startTime,
                              endTime: sess.endTime,
                              status: sess.status,
                            }}
                          />
                        )}
                      </div>
                    </div>
                    <CardTitle className="text-sm font-bold text-foreground mt-2">
                      {sess.title}
                    </CardTitle>
                    <CardDescription className="text-xs font-mono">
                      {formatDate(sess.date)} • {sess.startTime} - {sess.endTime}
                    </CardDescription>
                  </CardHeader>

                  <CardContent className="space-y-2 pt-0 text-xs">
                    <div className="flex items-center justify-between text-muted-foreground font-mono text-[11px] bg-muted/30 p-2 rounded">
                      <span>{sess.materials.length} Modul Materi</span>
                      <span>•</span>
                      <span>{sess.assignments.length} Tugas Sesi</span>
                    </div>
                    {pClass.practicum.allowPerSessionAssistant && (
                      <div className="rounded bg-surface-low border border-border/60 p-2 space-y-1">
                        <span className="text-[10px] font-mono uppercase text-muted-foreground flex items-center gap-1">
                          <ShieldCheck className="h-3 w-3 text-secondary" />
                          Asprak Pertemuan
                        </span>
                        {canManage ? (
                          <SessionAssistantSelect
                            sessionId={sess.id}
                            currentAssistantId={sess.assistantId}
                            assistants={practicumAssistantOptions}
                            compact
                            className="w-full"
                          />
                        ) : (
                          <div className="text-xs font-medium text-foreground truncate">
                            {sess.assistant?.fullName || "Belum ditentukan"}
                          </div>
                        )}
                      </div>
                    )}
                  </CardContent>

                  <CardFooter className="pt-3 border-t border-border/50">
                    <Button asChild variant="outline" size="sm" className="w-full text-xs justify-between">
                      <Link
                        href={`/practicums/${practicumId}/classes/${classId}/sessions/${sess.id}`}
                      >
                        <span>Workspace Sesi & Presensi</span>
                        <ArrowRight className="h-3.5 w-3.5" />
                      </Link>
                    </Button>
                  </CardFooter>
                </Card>
              ))
            )}
          </div>
        </TabsContent>

        {isStaff && (
        <TabsContent value="students" className="space-y-4">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div>
              <h3 className="text-sm font-semibold text-foreground">Daftar Praktikan di Kelompok Ini</h3>
              <p className="text-xs text-muted-foreground">
                Kapasitas terisi: {pClass.studentEnrollments.length} dari {pClass.maxStudents} kursi (diambil dari daftar Peserta Praktikum {pClass.practicum.code}).
              </p>
            </div>
            {canManage && (
              <EnrollStudentDialog
                practicumId={practicumId}
                practicumCode={pClass.practicum.code}
                practicumClassId={pClass.id}
                className={pClass.name}
                remainingSeats={pClass.maxStudents - pClass.studentEnrollments.length}
                students={availableStudents}
              />
            )}
          </div>

          <Card>
            <CardContent className="p-0">
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead className="w-12">No</TableHead>
                    <TableHead>NIM</TableHead>
                    <TableHead>Nama Mahasiswa</TableHead>
                    <TableHead>Email</TableHead>
                    <TableHead>No. HP / WhatsApp</TableHead>
                    {canManage && <TableHead className="text-right">Aksi</TableHead>}
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {pClass.studentEnrollments.length === 0 ? (
                    <TableRow>
                      <TableCell colSpan={canManage ? 6 : 5} className="text-center py-8 text-muted-foreground">
                        Belum ada praktikan ditempatkan di kelompok ini.
                      </TableCell>
                    </TableRow>
                  ) : (
                    pClass.studentEnrollments.map((enr, idx) => (
                      <TableRow key={enr.id}>
                        <TableCell className="font-mono text-xs text-muted-foreground">
                          {idx + 1}
                        </TableCell>
                        <TableCell className="font-mono font-bold text-xs text-primary">
                          {enr.student.nim || "-"}
                        </TableCell>
                        <TableCell className="font-medium text-xs text-foreground">
                          {enr.student.fullName}
                        </TableCell>
                        <TableCell className="text-xs text-muted-foreground">
                          {enr.student.email || "-"}
                        </TableCell>
                        <TableCell className="font-mono text-xs text-muted-foreground">
                          {enr.student.phone || "-"}
                        </TableCell>
                        {canManage && (
                          <TableCell className="text-right">
                            <RemoveClassStudentButton
                              practicumClassId={pClass.id}
                              studentId={enr.student.id}
                              studentName={enr.student.fullName}
                            />
                          </TableCell>
                        )}
                      </TableRow>
                    ))
                  )}
                </TableBody>
              </Table>
            </CardContent>
          </Card>
        </TabsContent>
        )}
      </Tabs>
    </div>
  );
}

export default function ClassWorkspacePage({
  params,
}: {
  params: Promise<{ practicumId: string; classId: string }>;
}) {
  return (
    <div className="space-y-6">
      <div className="border-b border-border/60 pb-3">
        <Badge variant="outline" className="text-[10px] font-mono">
          WORKSPACE KELOMPOK &amp; JADWAL SESI
        </Badge>
      </div>

      <Suspense fallback={<ClassWorkspaceSkeleton />}>
        <ClassWorkspaceContent params={params} />
      </Suspense>
    </div>
  );
}
