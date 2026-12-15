import { cacheLife, cacheTag } from "next/cache";
import { prisma } from "@/lib/prisma";
import { Semester } from "@prisma/client";
import { sanitizeData } from "@/lib/serialize";

export async function getPracticums(options?: {
  semester?: Semester;
  academicYear?: string;
  adminId?: string;
  assistantId?: string;
  studentId?: string;
}) {
  "use cache";
  cacheLife("practicum_catalog");
  cacheTag(
    "practicums",
    "labs",
    ...(options?.adminId ? [`lab-admin-stats-${options.adminId}`] : []),
    ...(options?.assistantId ? [`assistant-stats-${options.assistantId}`] : []),
    ...(options?.studentId
      ? [`student-dashboard-${options.studentId}`, `enrollments-${options.studentId}`]
      : [])
  );

  const practicums = await prisma.practicum.findMany({
    where: {
      ...(options?.semester && { semester: options.semester }),
      ...(options?.academicYear && { academicYear: options.academicYear }),
      ...(options?.adminId && { laboratory: { adminId: options.adminId } }),
      ...(options?.assistantId && {
        assistantAssignments: { some: { assistantId: options.assistantId } },
      }),
      ...(options?.studentId && {
        OR: [
          { participants: { some: { studentId: options.studentId } } },
          {
            classes: {
              some: {
                studentEnrollments: {
                  some: { studentId: options.studentId, status: "ACTIVE" },
                },
              },
            },
          },
        ],
      }),
      isActive: true,
    },
    include: {
      laboratory: { select: { id: true, name: true, code: true } },
      classes: {
        include: {
          _count: { select: { studentEnrollments: { where: { status: "ACTIVE" } } } },
        },
      },
      gradingComponents: {
        orderBy: { order: "asc" },
      },
      _count: {
        select: {
          assignments: true,
          classes: true,
          participants: true,
          assistantAssignments: true,
        },
      },
    },
    orderBy: { code: "asc" },
  });

  return sanitizeData(practicums);
}

export async function getPracticumById(practicumId: string) {
  "use cache";
  cacheLife("practicum_catalog");
  cacheTag(
    "practicums",
    `practicum-${practicumId}`,
    `practicum-participants-${practicumId}`,
    `practicum-assistants-${practicumId}`,
    `grading-schema-${practicumId}`,
    "users-list"
  );

  const practicum = await prisma.practicum.findUnique({
    where: { id: practicumId },
    include: {
      laboratory: true,
      participants: {
        include: {
          student: {
            select: {
              id: true,
              username: true,
              fullName: true,
              nim: true,
              email: true,
              phone: true,
              isActive: true,
            },
          },
        },
        orderBy: { student: { nim: "asc" } },
      },
      assistantAssignments: {
        include: {
          assistant: {
            select: {
              id: true,
              fullName: true,
              nim: true,
              email: true,
              phone: true,
              role: true,
            },
          },
        },
        orderBy: { assistant: { fullName: "asc" } },
      },
      gradingComponents: {
        orderBy: { order: "asc" },
      },
      gradeLetters: {
        orderBy: { order: "asc" },
      },
      classes: {
        include: {
          sessions: {
            orderBy: { sessionNumber: "asc" },
            select: {
              id: true,
              sessionNumber: true,
              title: true,
              date: true,
              startTime: true,
              endTime: true,
              status: true,
              assistantId: true,
              assistant: {
                select: { id: true, fullName: true, nim: true },
              },
            },
          },
          studentEnrollments: {
            where: { status: "ACTIVE" },
            select: { studentId: true },
          },
          _count: {
            select: {
              studentEnrollments: { where: { status: "ACTIVE" } },
              sessions: true,
            },
          },
        },
        orderBy: { name: "asc" },
      },
      assignments: {
        include: {
          session: { select: { sessionNumber: true, title: true } },
          _count: { select: { submissions: true } },
        },
        orderBy: { deadline: "asc" },
      },
    },
  });

  return sanitizeData(practicum);
}

/**
 * Students registered on the System Admin page (role=STUDENT, active)
 * who have NOT yet been added to this Practicum by the Lab Admin.
 */
export async function getSystemStudentsAvailableForPracticum(practicumId: string) {
  "use cache";
  cacheLife("dashboard_stats");
  cacheTag(`practicum-participants-${practicumId}`, `practicum-${practicumId}`, "users-list");

  const existing = await prisma.practicumParticipant.findMany({
    where: { practicumId },
    select: { studentId: true },
  });
  const existingIds = existing.map((p) => p.studentId);

  const students = await prisma.user.findMany({
    where: {
      role: "STUDENT",
      isActive: true,
      id: { notIn: existingIds },
    },
    select: {
      id: true,
      username: true,
      fullName: true,
      nim: true,
      email: true,
      phone: true,
    },
    orderBy: [{ nim: "asc" }, { fullName: "asc" }],
  });

  return sanitizeData(students);
}

/**
 * Students eligible for enrollment into a Class Shift:
 * ONLY students already added to this Practicum (PracticumParticipant)
 * who are NOT yet actively enrolled in any class shift of this Practicum.
 */
export async function getAvailableStudentsForClass(classId: string) {
  "use cache";
  cacheLife("dashboard_stats");
  cacheTag(`class-students-${classId}`, "users-list");

  const pClass = await prisma.practicumClass.findUnique({
    where: { id: classId },
    select: { id: true, practicumId: true },
  });

  if (!pClass) return [];

  cacheTag(
    `practicum-participants-${pClass.practicumId}`,
    `practicum-${pClass.practicumId}`
  );

  const activeInPracticum = await prisma.studentEnrollment.findMany({
    where: {
      practicumClass: { practicumId: pClass.practicumId },
      status: "ACTIVE",
    },
    select: { studentId: true },
  });
  const enrolledIds = activeInPracticum.map((e) => e.studentId);

  const participants = await prisma.practicumParticipant.findMany({
    where: {
      practicumId: pClass.practicumId,
      studentId: { notIn: enrolledIds },
      student: { role: "STUDENT", isActive: true },
    },
    include: {
      student: {
        select: { id: true, username: true, fullName: true, nim: true, email: true },
      },
    },
    orderBy: { student: { nim: "asc" } },
  });

  return sanitizeData(
    participants.map((p) => ({
      id: p.student.id,
      fullName: p.student.fullName,
      nim: p.student.nim || p.student.username,
      email: p.student.email,
    }))
  );
}

export async function getAvailableAssistantsForPracticum(practicumId: string) {
  "use cache";
  cacheLife("dashboard_stats");
  cacheTag(`practicum-assistants-${practicumId}`, `practicum-${practicumId}`, "users-list");

  const assigned = await prisma.assistantAssignment.findMany({
    where: { practicumId },
    select: { assistantId: true },
  });
  const assignedIds = assigned.map((a) => a.assistantId);

  const assistants = await prisma.user.findMany({
    where: {
      role: { in: ["ASSISTANT", "LAB_ADMIN"] },
      isActive: true,
      id: { notIn: assignedIds },
    },
    select: { id: true, fullName: true, nim: true, email: true, role: true },
    orderBy: { fullName: "asc" },
  });

  return sanitizeData(assistants);
}
