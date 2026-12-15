"use server";

import { updateTag, revalidateTag, revalidatePath } from "next/cache";
import { auth } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { sanitizeData } from "@/lib/serialize";
import { isValidUuid } from "@/lib/utils";
import { validateSessionScheduleInput } from "@/lib/session-schedule";
import { getSupabaseAdmin, isSupabaseConfigured, MATERIAL_BUCKET } from "@/lib/supabase";
import { AttendanceStatus, SessionStatus, AssignmentType } from "@prisma/client";

export async function createClassAction(formData: {
  practicumId: string;
  name: string;
  scheduleDay: string;
  scheduleTime: string;
  room?: string;
  maxStudents?: number;
  autoGenerateSessions?: boolean;
}) {
  const session = await auth();
  if (!session?.user || !["SYSTEM_ADMIN", "LAB_ADMIN"].includes(session.user.role)) {
    throw new Error("Akses ditolak.");
  }

  const practicum = await prisma.practicum.findUnique({
    where: { id: formData.practicumId },
    include: { laboratory: { select: { adminId: true } } },
  });
  if (!practicum) throw new Error("Praktikum tidak ditemukan.");
  if (
    session.user.role === "LAB_ADMIN" &&
    practicum.laboratory.adminId !== session.user.id
  ) {
    throw new Error("Anda hanya dapat membuka kelas pada laboratorium yang Anda kelola.");
  }

  const newClass = await prisma.practicumClass.create({
    data: {
      practicumId: formData.practicumId,
      name: formData.name.trim(),
      scheduleDay: formData.scheduleDay,
      scheduleTime: formData.scheduleTime.trim(),
      room: formData.room?.trim() || "Lab Utama",
      maxStudents: Math.max(1, Number(formData.maxStudents) || 40),
    },
  });

  // Auto-generate 1..N sessions if chosen
  if (formData.autoGenerateSessions) {
    const sessionsData = [];
    const baseDate = new Date();
    for (let i = 1; i <= practicum.totalSessions; i++) {
      const sessionDate = new Date(baseDate);
      sessionDate.setDate(sessionDate.getDate() + (i - 1) * 7);

      sessionsData.push({
        practicumClassId: newClass.id,
        sessionNumber: i,
        title: `Pertemuan ${i}: Modul ${i}`,
        description: `Sesi praktikum ${formData.name} pertemuan ke-${i}`,
        date: sessionDate,
        startTime: formData.scheduleTime.split("-")[0]?.trim() || "08:00",
        endTime: formData.scheduleTime.split("-")[1]?.trim() || "10:30",
        status: i === 1 ? SessionStatus.IN_PROGRESS : SessionStatus.SCHEDULED,
      });
    }

    await prisma.session.createMany({
      data: sessionsData,
    });
  }

  // Audit Log
  await prisma.auditLog.create({
    data: {
      userId: session.user.id,
      action: "CREATE_CLASS",
      entityType: "PracticumClass",
      entityId: newClass.id,
      newValues: { name: newClass.name, day: newClass.scheduleDay, room: newClass.room },
    },
  });

  updateTag(`classes-${formData.practicumId}`);
  updateTag(`practicum-${formData.practicumId}`);
  updateTag("practicums");
  updateTag("grades-overview");
  updateTag(`lab-${practicum.laboratoryId}`);
  updateTag("audit-logs");
  if (practicum.laboratory.adminId) {
    updateTag(`lab-admin-stats-${practicum.laboratory.adminId}`);
  }
  revalidateTag(`practicum-${formData.practicumId}`, "max");
  revalidateTag("audit-logs", "max");

  return { success: true, data: newClass };
}

export async function enrollStudentsToClassAction(formData: {
  practicumClassId: string;
  studentIds: string[];
}) {
  const session = await auth();
  if (!session?.user || !["SYSTEM_ADMIN", "LAB_ADMIN"].includes(session.user.role)) {
    throw new Error("Akses ditolak.");
  }

  const uniqueStudentIds = Array.from(
    new Set(formData.studentIds.map((id) => id.trim()).filter(Boolean))
  );
  if (uniqueStudentIds.length === 0) {
    throw new Error("Pilih minimal satu peserta praktikum untuk dimasukkan ke kelas.");
  }

  const pClass = await prisma.practicumClass.findUnique({
    where: { id: formData.practicumClassId },
    include: {
      practicum: {
        include: {
          laboratory: { select: { adminId: true } },
          assistantAssignments: { select: { assistantId: true } },
        },
      },
      _count: { select: { studentEnrollments: { where: { status: "ACTIVE" } } } },
    },
  });

  if (!pClass) throw new Error("Kelas tidak ditemukan.");
  if (
    session.user.role === "LAB_ADMIN" &&
    pClass.practicum.laboratory.adminId !== session.user.id
  ) {
    throw new Error(
      "Anda hanya dapat mendaftarkan praktikan pada laboratorium yang Anda kelola."
    );
  }

  // Enforce strict rule: ONLY students already registered in PracticumParticipant of this practicum
  const validParticipants = await prisma.practicumParticipant.findMany({
    where: {
      practicumId: pClass.practicumId,
      studentId: { in: uniqueStudentIds },
      student: { role: "STUDENT", isActive: true },
    },
    select: { studentId: true },
  });

  if (validParticipants.length !== uniqueStudentIds.length) {
    throw new Error(
      "Hanya mahasiswa yang sudah terdaftar di Peserta Praktikum ini yang dapat dimasukkan ke kelompok."
    );
  }

  // Check if any are already actively enrolled in any shift of this practicum
  const alreadyEnrolledInPracticum = await prisma.studentEnrollment.findMany({
    where: {
      studentId: { in: uniqueStudentIds },
      practicumClass: { practicumId: pClass.practicumId },
      status: "ACTIVE",
    },
    include: { practicumClass: { select: { name: true } } },
  });

  if (alreadyEnrolledInPracticum.length > 0) {
    throw new Error(
      `Mahasiswa sudah terdaftar aktif pada kelompok (${alreadyEnrolledInPracticum[0].practicumClass.name}) di praktikum ini.`
    );
  }

  const remainingSeats = pClass.maxStudents - pClass._count.studentEnrollments;
  if (uniqueStudentIds.length > remainingSeats) {
    throw new Error(
      `Kapasitas kelas tidak mencukupi (tersisa ${Math.max(
        0,
        remainingSeats
      )} kursi dari maksimal ${pClass.maxStudents} praktikan).`
    );
  }

  await prisma.$transaction(
    uniqueStudentIds.map((studentId) =>
      prisma.studentEnrollment.upsert({
        where: {
          studentId_practicumClassId: {
            studentId,
            practicumClassId: formData.practicumClassId,
          },
        },
        update: { status: "ACTIVE" },
        create: {
          studentId,
          practicumClassId: formData.practicumClassId,
          status: "ACTIVE",
        },
      })
    )
  );

  updateTag(`class-${formData.practicumClassId}`);
  updateTag(`class-students-${formData.practicumClassId}`);
  updateTag(`practicum-${pClass.practicumId}`);
  updateTag(`practicum-participants-${pClass.practicumId}`);
  updateTag(`grading-matrix-${pClass.practicumId}`);
  updateTag(`grades-class-${formData.practicumClassId}`);
  updateTag("grades-overview");
  updateTag("practicums");
  revalidateTag(`class-${formData.practicumClassId}`, "max");
  revalidateTag(`practicum-${pClass.practicumId}`, "max");
  revalidateTag("practicums", "max");
  if (pClass.practicum.laboratory.adminId) {
    revalidateTag(`lab-admin-stats-${pClass.practicum.laboratory.adminId}`, "max");
  }
  for (const aa of pClass.practicum.assistantAssignments) {
    revalidateTag(`assistant-stats-${aa.assistantId}`, "max");
  }
  for (const studentId of uniqueStudentIds) {
    revalidateTag(`student-dashboard-${studentId}`, "max");
    revalidateTag(`student-grades-${studentId}`, "max");
    revalidateTag(`enrollments-${studentId}`, "max");
  }

  return { success: true, enrolledCount: uniqueStudentIds.length };
}

export async function enrollStudentAction(formData: {
  practicumClassId: string;
  studentId: string;
}) {
  return enrollStudentsToClassAction({
    practicumClassId: formData.practicumClassId,
    studentIds: [formData.studentId],
  });
}

export async function removeStudentFromClassAction(formData: {
  practicumClassId: string;
  studentId: string;
}) {
  const session = await auth();
  if (!session?.user || !["SYSTEM_ADMIN", "LAB_ADMIN"].includes(session.user.role)) {
    throw new Error("Akses ditolak.");
  }

  const pClass = await prisma.practicumClass.findUnique({
    where: { id: formData.practicumClassId },
    include: {
      practicum: {
        include: {
          laboratory: { select: { adminId: true } },
          assistantAssignments: { select: { assistantId: true } },
        },
      },
    },
  });
  if (!pClass) throw new Error("Kelas tidak ditemukan.");
  if (
    session.user.role === "LAB_ADMIN" &&
    pClass.practicum.laboratory.adminId !== session.user.id
  ) {
    throw new Error("Anda hanya dapat mengelola kelas pada laboratorium Anda.");
  }

  await prisma.studentEnrollment.deleteMany({
    where: {
      practicumClassId: formData.practicumClassId,
      studentId: formData.studentId,
    },
  });

  updateTag(`class-${formData.practicumClassId}`);
  updateTag(`class-students-${formData.practicumClassId}`);
  updateTag(`practicum-${pClass.practicumId}`);
  updateTag(`practicum-participants-${pClass.practicumId}`);
  updateTag(`grading-matrix-${pClass.practicumId}`);
  updateTag(`grades-class-${formData.practicumClassId}`);
  updateTag("grades-overview");
  updateTag("practicums");
  revalidateTag(`class-${formData.practicumClassId}`, "max");
  revalidateTag(`practicum-${pClass.practicumId}`, "max");
  if (pClass.practicum.laboratory.adminId) {
    revalidateTag(`lab-admin-stats-${pClass.practicum.laboratory.adminId}`, "max");
  }
  for (const aa of pClass.practicum.assistantAssignments) {
    revalidateTag(`assistant-stats-${aa.assistantId}`, "max");
  }
  revalidateTag(`student-dashboard-${formData.studentId}`, "max");
  revalidateTag(`student-grades-${formData.studentId}`, "max");
  revalidateTag(`enrollments-${formData.studentId}`, "max");

  return { success: true };
}

export async function saveBulkAttendanceAction(formData: {
  sessionId: string;
  records: {
    studentEnrollmentId: string;
    status: AttendanceStatus;
    notes?: string;
  }[];
}) {
  const session = await auth();
  if (!session?.user || !["SYSTEM_ADMIN", "LAB_ADMIN", "ASSISTANT"].includes(session.user.role)) {
    throw new Error("Akses ditolak.");
  }

  const sess = await prisma.session.findUnique({
    where: { id: formData.sessionId },
    include: {
      practicumClass: {
        include: {
          practicum: {
            include: {
              laboratory: { select: { adminId: true } },
              assistantAssignments: { select: { assistantId: true } },
            },
          },
          studentEnrollments: {
            where: { status: "ACTIVE" },
            select: { id: true, studentId: true },
          },
        },
      },
    },
  });
  if (!sess) throw new Error("Sesi pertemuan tidak ditemukan.");

  if (
    session.user.role === "LAB_ADMIN" &&
    sess.practicumClass.practicum.laboratory.adminId !== session.user.id
  ) {
    throw new Error("Anda hanya dapat mencatat presensi pada laboratorium yang Anda kelola.");
  }
  if (
    session.user.role === "ASSISTANT" &&
    !sess.practicumClass.practicum.assistantAssignments.some(
      (a) => a.assistantId === session.user.id
    )
  ) {
    throw new Error("Anda hanya dapat mencatat presensi pada praktikum yang Anda ampu.");
  }

  const classEnrollmentMap = new Map(
    sess.practicumClass.studentEnrollments.map((e) => [e.id, e.studentId])
  );
  const validRecords = formData.records.filter((r) =>
    classEnrollmentMap.has(r.studentEnrollmentId)
  );

  // Bulk upsert attendances
  await Promise.all(
    validRecords.map((rec) =>
      prisma.attendance.upsert({
        where: {
          sessionId_studentEnrollmentId: {
            sessionId: formData.sessionId,
            studentEnrollmentId: rec.studentEnrollmentId,
          },
        },
        update: {
          status: rec.status,
          notes: rec.notes || null,
          recordedBy: session.user.id,
          checkInTime: new Date(),
        },
        create: {
          sessionId: formData.sessionId,
          studentEnrollmentId: rec.studentEnrollmentId,
          status: rec.status,
          notes: rec.notes || null,
          recordedBy: session.user.id,
          checkInTime: new Date(),
        },
      })
    )
  );

  updateTag(`attendance-session-${formData.sessionId}`);
  updateTag(`session-${formData.sessionId}`);
  revalidateTag(`session-${formData.sessionId}`, "max");
  for (const rec of validRecords) {
    const studentId = classEnrollmentMap.get(rec.studentEnrollmentId);
    if (studentId) {
      revalidateTag(`student-dashboard-${studentId}`, "max");
      revalidateTag(`student-grades-${studentId}`, "max");
    }
  }

  return { success: true, count: validRecords.length };
}

export async function deleteSessionMaterialAction(materialId: string) {
  const session = await auth();
  if (
    !session?.user ||
    !["SYSTEM_ADMIN", "LAB_ADMIN", "ASSISTANT"].includes(session.user.role)
  ) {
    throw new Error("Akses ditolak.");
  }
  if (!isValidUuid(materialId)) {
    throw new Error("ID materi tidak valid.");
  }

  const material = await prisma.sessionMaterial.findUnique({
    where: { id: materialId },
    include: {
      session: {
        include: {
          practicumClass: {
            include: {
              practicum: {
                include: {
                  laboratory: { select: { adminId: true } },
                  assistantAssignments: { select: { assistantId: true } },
                },
              },
              studentEnrollments: {
                where: { status: "ACTIVE" },
                select: { studentId: true },
              },
            },
          },
        },
      },
    },
  });
  if (!material) throw new Error("Materi tidak ditemukan.");

  const practicum = material.session.practicumClass.practicum;
  if (
    session.user.role === "LAB_ADMIN" &&
    practicum.laboratory.adminId !== session.user.id
  ) {
    throw new Error(
      "Anda hanya dapat menghapus materi pada laboratorium yang Anda kelola."
    );
  }
  if (
    session.user.role === "ASSISTANT" &&
    !practicum.assistantAssignments.some(
      (a) => a.assistantId === session.user.id
    )
  ) {
    throw new Error(
      "Anda hanya dapat menghapus materi pada praktikum yang Anda ampu."
    );
  }

  if (
    isSupabaseConfigured() &&
    material.filePath &&
    !material.filePath.startsWith("http://") &&
    !material.filePath.startsWith("https://")
  ) {
    const { error: removeError } = await getSupabaseAdmin().storage
      .from(MATERIAL_BUCKET)
      .remove([material.filePath]);

    if (removeError) {
      const msg = removeError.message.toLowerCase();
      // Ignore missing bucket/object so legacy seeded placeholders can still be cleaned up
      if (!msg.includes("not found") && !msg.includes("bucket")) {
        throw new Error(
          `Gagal menghapus berkas dari Supabase Storage: ${removeError.message}`
        );
      }
    }
  }

  await prisma.$transaction([
    prisma.sessionMaterial.delete({ where: { id: material.id } }),
    prisma.auditLog.create({
      data: {
        userId: session.user.id,
        action: "DELETE_SESSION_MATERIAL",
        entityType: "SessionMaterial",
        entityId: material.id,
        oldValues: {
          sessionId: material.sessionId,
          title: material.title,
          fileName: material.fileName,
          filePath: material.filePath,
        },
      },
    }),
  ]);

  const classId = material.session.practicumClassId;
  const practicumId = material.session.practicumClass.practicumId;
  updateTag(`materials-${material.sessionId}`);
  updateTag(`session-${material.sessionId}`);
  updateTag(`class-${classId}`);
  updateTag(`sessions-${classId}`);
  updateTag("audit-logs");
  revalidateTag(`session-${material.sessionId}`, "max");
  revalidateTag(`class-${classId}`, "max");
  revalidateTag("audit-logs", "max");
  for (const enr of material.session.practicumClass.studentEnrollments) {
    revalidateTag(`student-dashboard-${enr.studentId}`, "max");
  }

  revalidatePath(`/practicums/${practicumId}/classes/${classId}`);
  revalidatePath(
    `/practicums/${practicumId}/classes/${classId}/sessions/${material.sessionId}`
  );

  return { success: true };
}

export async function createAssignmentAction(formData: {
  practicumId: string;
  sessionId?: string;
  title: string;
  description?: string;
  type: AssignmentType;
  deadline: Date | string;
  latePenaltyPercentage?: number;
  maxFileSizeMb?: number;
}) {
  const session = await auth();
  if (!session?.user || !["SYSTEM_ADMIN", "LAB_ADMIN", "ASSISTANT"].includes(session.user.role)) {
    throw new Error("Akses ditolak.");
  }

  const deadlineDate = new Date(formData.deadline);
  if (Number.isNaN(deadlineDate.getTime())) {
    throw new Error("Batas waktu pengumpulan tidak valid.");
  }

  const practicum = await prisma.practicum.findUnique({
    where: { id: formData.practicumId },
    include: {
      laboratory: { select: { adminId: true } },
      assistantAssignments: { select: { assistantId: true } },
      classes: {
        select: {
          id: true,
          studentEnrollments: {
            where: { status: "ACTIVE" },
            select: { studentId: true },
          },
        },
      },
    },
  });
  if (!practicum) throw new Error("Praktikum tidak ditemukan.");
  if (
    session.user.role === "LAB_ADMIN" &&
    practicum.laboratory.adminId !== session.user.id
  ) {
    throw new Error("Anda hanya dapat membuat tugas pada laboratorium yang Anda kelola.");
  }
  if (
    session.user.role === "ASSISTANT" &&
    !practicum.assistantAssignments.some((a) => a.assistantId === session.user.id)
  ) {
    throw new Error("Anda hanya dapat membuat tugas pada praktikum yang Anda ampu.");
  }

  let validSessionId: string | null = null;
  let targetClassId: string | null = null;
  if (formData.sessionId) {
    const targetSession = await prisma.session.findUnique({
      where: { id: formData.sessionId },
      include: { practicumClass: { select: { id: true, practicumId: true } } },
    });
    if (!targetSession || targetSession.practicumClass.practicumId !== formData.practicumId) {
      throw new Error("Sesi pertemuan tidak sesuai dengan praktikum ini.");
    }
    validSessionId = targetSession.id;
    targetClassId = targetSession.practicumClass.id;
  }

  const assignment = await prisma.assignment.create({
    data: {
      practicumId: formData.practicumId,
      sessionId: validSessionId,
      title: formData.title.trim(),
      description: formData.description?.trim() || null,
      type: formData.type,
      deadline: deadlineDate,
      latePenaltyPercentage: formData.latePenaltyPercentage ?? 10,
      maxFileSizeMb: formData.maxFileSizeMb || 1,
      allowedFileTypes: ["pdf", "zip", "tar.gz", "ipynb"],
    },
  });

  updateTag(`practicum-${formData.practicumId}`);
  updateTag("submissions");
  updateTag(`submissions-practicum-${formData.practicumId}`);
  if (validSessionId) {
    updateTag(`session-${validSessionId}`);
  }
  if (targetClassId) {
    updateTag(`class-${targetClassId}`);
  }
  revalidateTag(`practicum-${formData.practicumId}`, "max");
  for (const cls of practicum.classes) {
    for (const enr of cls.studentEnrollments) {
      revalidateTag(`student-dashboard-${enr.studentId}`, "max");
      revalidateTag(`submissions-student-${enr.studentId}`, "max");
    }
  }

  return { success: true, data: sanitizeData(assignment) };
}

export async function updateSessionScheduleAction(formData: {
  sessionId: string;
  date: string;
  startTime: string;
  endTime: string;
  title: string;
  status?: SessionStatus;
}) {
  const session = await auth();
  if (
    !session?.user ||
    !["SYSTEM_ADMIN", "LAB_ADMIN", "ASSISTANT"].includes(session.user.role)
  ) {
    throw new Error("Akses ditolak.");
  }
  if (!isValidUuid(formData.sessionId)) {
    throw new Error("ID sesi pertemuan tidak valid.");
  }

  const validated = validateSessionScheduleInput({
    date: formData.date,
    startTime: formData.startTime,
    endTime: formData.endTime,
    title: formData.title,
  });
  if ("error" in validated) {
    throw new Error(validated.error);
  }

  const nextStatus =
    formData.status && Object.values(SessionStatus).includes(formData.status)
      ? formData.status
      : undefined;

  const sess = await prisma.session.findUnique({
    where: { id: formData.sessionId },
    include: {
      practicumClass: {
        include: {
          practicum: {
            include: {
              laboratory: { select: { adminId: true } },
              assistantAssignments: { select: { assistantId: true } },
            },
          },
          studentEnrollments: {
            where: { status: "ACTIVE" },
            select: { studentId: true },
          },
        },
      },
    },
  });
  if (!sess) {
    throw new Error("Sesi pertemuan tidak ditemukan.");
  }

  if (
    session.user.role === "LAB_ADMIN" &&
    sess.practicumClass.practicum.laboratory.adminId !== session.user.id
  ) {
    throw new Error("Anda hanya dapat mengubah jadwal sesi pada laboratorium yang Anda kelola.");
  }
  if (
    session.user.role === "ASSISTANT" &&
    !sess.practicumClass.practicum.assistantAssignments.some(
      (a) => a.assistantId === session.user.id
    )
  ) {
    throw new Error("Anda hanya dapat mengubah jadwal sesi pada praktikum yang Anda ampu.");
  }

  const updated = await prisma.session.update({
    where: { id: sess.id },
    data: {
      date: validated.parsedDate,
      startTime: validated.startTime,
      endTime: validated.endTime,
      title: validated.title,
      ...(nextStatus ? { status: nextStatus } : {}),
    },
  });

  await prisma.auditLog.create({
    data: {
      userId: session.user.id,
      action: "UPDATE_SESSION_SCHEDULE",
      entityType: "Session",
      entityId: sess.id,
      oldValues: {
        date: sess.date.toISOString().slice(0, 10),
        startTime: sess.startTime,
        endTime: sess.endTime,
        title: sess.title,
        status: sess.status,
      },
      newValues: {
        date: validated.parsedDate.toISOString().slice(0, 10),
        startTime: validated.startTime,
        endTime: validated.endTime,
        title: validated.title,
        status: updated.status,
      },
    },
  });

  const practicumId = sess.practicumClass.practicumId;
  const classId = sess.practicumClassId;
  updateTag(`session-${sess.id}`);
  updateTag(`class-${classId}`);
  updateTag(`sessions-${classId}`);
  updateTag(`practicum-${practicumId}`);
  updateTag("audit-logs");
  revalidateTag(`session-${sess.id}`, "max");
  revalidateTag(`class-${classId}`, "max");
  revalidateTag(`practicum-${practicumId}`, "max");
  revalidateTag("audit-logs", "max");

  for (const enr of sess.practicumClass.studentEnrollments) {
    revalidateTag(`student-dashboard-${enr.studentId}`, "max");
  }
  for (const aa of sess.practicumClass.practicum.assistantAssignments) {
    revalidateTag(`assistant-stats-${aa.assistantId}`, "max");
  }

  revalidatePath(`/practicums/${practicumId}/classes/${classId}`);
  revalidatePath(`/practicums/${practicumId}/classes/${classId}/sessions/${sess.id}`);

  return { success: true, data: sanitizeData(updated) };
}
