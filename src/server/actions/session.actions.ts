"use server";

import { updateTag, revalidateTag } from "next/cache";
import { auth } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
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
        include: { laboratory: { select: { adminId: true } } },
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
      "Hanya mahasiswa yang sudah terdaftar di Peserta Praktikum ini yang dapat dimasukkan ke kelas shift."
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
      `Mahasiswa sudah terdaftar aktif pada kelas shift (${alreadyEnrolledInPracticum[0].practicumClass.name}) di praktikum ini.`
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
        include: { laboratory: { select: { adminId: true } } },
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
  revalidateTag(`student-dashboard-${formData.studentId}`, "max");
  revalidateTag(`student-grades-${formData.studentId}`, "max");
  revalidateTag(`enrollments-${formData.studentId}`, "max");

  return { success: true };
}

async function getManagedClassForAssistantChange(practicumClassId: string) {
  const session = await auth();
  if (!session?.user || !["SYSTEM_ADMIN", "LAB_ADMIN"].includes(session.user.role)) {
    throw new Error("Akses ditolak.");
  }

  const pClass = await prisma.practicumClass.findUnique({
    where: { id: practicumClassId },
    include: {
      practicum: { include: { laboratory: { select: { id: true, adminId: true } } } },
      sessions: { select: { id: true } },
      studentEnrollments: { where: { status: "ACTIVE" }, select: { studentId: true } },
    },
  });
  if (!pClass) throw new Error("Kelas tidak ditemukan.");
  if (
    session.user.role === "LAB_ADMIN" &&
    pClass.practicum.laboratory.adminId !== session.user.id
  ) {
    throw new Error("Anda hanya dapat mengelola asisten pada laboratorium yang Anda kelola.");
  }

  return pClass;
}

function invalidateClassAssistantTags(
  pClass: Awaited<ReturnType<typeof getManagedClassForAssistantChange>>,
  assistantIds: string[]
) {
  updateTag(`class-${pClass.id}`);
  updateTag(`class-assistants-${pClass.id}`);
  updateTag(`practicum-${pClass.practicumId}`);
  updateTag(`grading-matrix-${pClass.practicumId}`);
  updateTag(`lab-${pClass.practicum.laboratory.id}`);
  updateTag("labs");
  updateTag("practicums");
  updateTag("grades-overview");
  updateTag("submissions");
  updateTag(`submissions-practicum-${pClass.practicumId}`);

  revalidateTag(`class-${pClass.id}`, "max");
  revalidateTag(`practicum-${pClass.practicumId}`, "max");
  revalidateTag("practicums", "max");
  revalidateTag("submissions", "max");
  for (const s of pClass.sessions) {
    revalidateTag(`session-${s.id}`, "max");
  }
  for (const assistantId of new Set(assistantIds)) {
    revalidateTag(`assistant-stats-${assistantId}`, "max");
  }
  for (const enr of pClass.studentEnrollments) {
    revalidateTag(`student-dashboard-${enr.studentId}`, "max");
  }
}

export async function assignAssistantAction(formData: {
  practicumClassId: string;
  assistantId: string;
}) {
  const pClass = await getManagedClassForAssistantChange(formData.practicumClassId);

  const assistant = await prisma.user.findFirst({
    where: {
      id: formData.assistantId,
      role: { in: ["ASSISTANT", "LAB_ADMIN"] },
      isActive: true,
    },
    select: { id: true },
  });
  if (!assistant) {
    throw new Error("Akun asisten tidak ditemukan atau tidak aktif.");
  }

  await prisma.assistantAssignment.upsert({
    where: {
      assistantId_practicumClassId: {
        assistantId: formData.assistantId,
        practicumClassId: formData.practicumClassId,
      },
    },
    update: { assignedAt: new Date() },
    create: {
      assistantId: formData.assistantId,
      practicumClassId: formData.practicumClassId,
    },
  });

  invalidateClassAssistantTags(pClass, [formData.assistantId]);

  return { success: true };
}

export async function removeAssistantFromClassAction(formData: {
  practicumClassId: string;
  assistantId: string;
}) {
  const pClass = await getManagedClassForAssistantChange(formData.practicumClassId);

  const deleted = await prisma.assistantAssignment.deleteMany({
    where: {
      practicumClassId: formData.practicumClassId,
      assistantId: formData.assistantId,
    },
  });
  if (deleted.count === 0) {
    throw new Error("Penugasan asisten tidak ditemukan pada kelas ini.");
  }

  invalidateClassAssistantTags(pClass, [formData.assistantId]);

  return { success: true };
}

export async function replaceAssistantInClassAction(formData: {
  practicumClassId: string;
  currentAssistantId: string;
  newAssistantId: string;
}) {
  if (!formData.newAssistantId || formData.newAssistantId === formData.currentAssistantId) {
    throw new Error("Pilih asisten pengganti yang berbeda.");
  }

  const pClass = await getManagedClassForAssistantChange(formData.practicumClassId);

  const newAssistant = await prisma.user.findFirst({
    where: {
      id: formData.newAssistantId,
      role: { in: ["ASSISTANT", "LAB_ADMIN"] },
      isActive: true,
    },
    select: { id: true },
  });
  if (!newAssistant) {
    throw new Error("Akun asisten pengganti tidak ditemukan atau tidak aktif.");
  }

  await prisma.$transaction(async (tx) => {
    const deleted = await tx.assistantAssignment.deleteMany({
      where: {
        practicumClassId: formData.practicumClassId,
        assistantId: formData.currentAssistantId,
      },
    });
    if (deleted.count === 0) {
      throw new Error("Penugasan asisten saat ini tidak ditemukan pada kelas ini.");
    }

    await tx.assistantAssignment.upsert({
      where: {
        assistantId_practicumClassId: {
          assistantId: formData.newAssistantId,
          practicumClassId: formData.practicumClassId,
        },
      },
      update: { assignedAt: new Date() },
      create: {
        assistantId: formData.newAssistantId,
        practicumClassId: formData.practicumClassId,
      },
    });
  });

  invalidateClassAssistantTags(pClass, [
    formData.currentAssistantId,
    formData.newAssistantId,
  ]);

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
          practicum: { include: { laboratory: { select: { adminId: true } } } },
          assistantAssignments: { select: { assistantId: true } },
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
    !sess.practicumClass.assistantAssignments.some((a) => a.assistantId === session.user.id)
  ) {
    throw new Error("Anda hanya dapat mencatat presensi pada kelas yang Anda ampu.");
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

export async function uploadSessionMaterialAction(formData: {
  sessionId: string;
  title: string;
  fileName: string;
  filePath: string;
  fileSize: number;
  mimeType: string;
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
          practicum: { include: { laboratory: { select: { adminId: true } } } },
          assistantAssignments: { select: { assistantId: true } },
        },
      },
    },
  });
  if (!sess) throw new Error("Sesi pertemuan tidak ditemukan.");
  if (
    session.user.role === "LAB_ADMIN" &&
    sess.practicumClass.practicum.laboratory.adminId !== session.user.id
  ) {
    throw new Error("Anda hanya dapat mengunggah materi pada laboratorium yang Anda kelola.");
  }
  if (
    session.user.role === "ASSISTANT" &&
    !sess.practicumClass.assistantAssignments.some((a) => a.assistantId === session.user.id)
  ) {
    throw new Error("Anda hanya dapat mengunggah materi pada kelas yang Anda ampu.");
  }

  const material = await prisma.sessionMaterial.create({
    data: {
      sessionId: formData.sessionId,
      title: formData.title.trim(),
      fileName: formData.fileName.trim(),
      filePath: formData.filePath.trim(),
      fileSize: Math.max(1, formData.fileSize),
      mimeType: formData.mimeType,
      uploadedById: session.user.id,
    },
  });

  updateTag(`materials-${formData.sessionId}`);
  updateTag(`session-${formData.sessionId}`);
  updateTag(`class-${sess.practicumClassId}`);
  revalidateTag(`session-${formData.sessionId}`, "max");

  return { success: true, data: material };
}

export async function createAssignmentAction(formData: {
  practicumId: string;
  sessionId?: string;
  title: string;
  description?: string;
  type: AssignmentType;
  deadline: Date;
  latePenaltyPercentage?: number;
  maxFileSizeMb?: number;
}) {
  const session = await auth();
  if (!session?.user || !["SYSTEM_ADMIN", "LAB_ADMIN", "ASSISTANT"].includes(session.user.role)) {
    throw new Error("Akses ditolak.");
  }

  const practicum = await prisma.practicum.findUnique({
    where: { id: formData.practicumId },
    include: {
      laboratory: { select: { adminId: true } },
      classes: {
        include: { assistantAssignments: { select: { assistantId: true } } },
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
    !practicum.classes.some((c) =>
      c.assistantAssignments.some((a) => a.assistantId === session.user.id)
    )
  ) {
    throw new Error("Anda hanya dapat membuat tugas pada praktikum yang Anda ampu.");
  }

  const assignment = await prisma.assignment.create({
    data: {
      practicumId: formData.practicumId,
      sessionId: formData.sessionId || null,
      title: formData.title.trim(),
      description: formData.description?.trim() || null,
      type: formData.type,
      deadline: formData.deadline,
      latePenaltyPercentage: formData.latePenaltyPercentage ?? 10,
      maxFileSizeMb: formData.maxFileSizeMb || 1,
      allowedFileTypes: ["pdf", "zip", "tar.gz", "ipynb"],
    },
  });

  updateTag(`practicum-${formData.practicumId}`);
  updateTag("submissions");
  if (formData.sessionId) {
    updateTag(`session-${formData.sessionId}`);
  }
  revalidateTag(`practicum-${formData.practicumId}`, "max");

  return { success: true, data: assignment };
}
