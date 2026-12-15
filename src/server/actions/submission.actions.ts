"use server";

import { updateTag, revalidateTag } from "next/cache";
import { auth } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { sanitizeData } from "@/lib/serialize";

export async function reviewSubmissionAction(formData: {
  submissionId: string;
  assignmentId?: string;
  status: "ACCEPTED" | "REVISION_REQUESTED" | "REJECTED" | "UNDER_REVIEW";
  reviewNotes: string;
}) {
  const session = await auth();
  if (
    !session?.user ||
    !["ASSISTANT", "LAB_ADMIN", "SYSTEM_ADMIN"].includes(session.user.role)
  ) {
    throw new Error("Hanya asisten atau admin yang memiliki hak memeriksa tugas.");
  }

  const existing = await prisma.submission.findUnique({
    where: { id: formData.submissionId },
    include: {
      assignment: {
        include: {
          practicum: {
            include: {
              laboratory: { select: { adminId: true } },
              assistantAssignments: { select: { assistantId: true } },
            },
          },
        },
      },
    },
  });
  if (!existing) {
    throw new Error("Data pengumpulan tugas tidak ditemukan.");
  }
  if (
    session.user.role === "LAB_ADMIN" &&
    existing.assignment.practicum.laboratory.adminId !== session.user.id
  ) {
    throw new Error("Anda hanya dapat memeriksa tugas pada laboratorium yang Anda kelola.");
  }
  if (
    session.user.role === "ASSISTANT" &&
    !existing.assignment.practicum.assistantAssignments.some(
      (a) => a.assistantId === session.user.id
    )
  ) {
    throw new Error("Anda hanya dapat memeriksa tugas pada praktikum yang Anda ampu.");
  }

  const updated = await prisma.submission.update({
    where: { id: formData.submissionId },
    data: {
      status: formData.status,
      reviewNotes: formData.reviewNotes,
      reviewedBy: session.user.id,
      reviewedAt: new Date(),
    },
    include: {
      studentEnrollment: true,
      assignment: true,
    },
  });

  // Create notification for student
  await prisma.notification.create({
    data: {
      userId: updated.studentEnrollment.studentId,
      title: `Tugas Telah Diperiksa: ${updated.assignment.title}`,
      message: `Status tugas Anda telah diperbarui menjadi ${formData.status}. Catatan reviewer: ${formData.reviewNotes || "Tidak ada catatan."}`,
      type: "SUBMISSION",
      referenceType: "submission",
      referenceId: updated.id,
    },
  });

  updateTag("submissions");
  updateTag(`submission-${formData.submissionId}`);
  updateTag(`submissions-assignment-${updated.assignmentId}`);
  updateTag(`submissions-practicum-${updated.assignment.practicumId}`);
  if (existing.assignment.practicum.laboratory.adminId) {
    revalidateTag(`lab-admin-stats-${existing.assignment.practicum.laboratory.adminId}`, "max");
  }
  for (const aa of existing.assignment.practicum.assistantAssignments) {
    revalidateTag(`assistant-stats-${aa.assistantId}`, "max");
  }
  revalidateTag(`submissions-student-${updated.studentEnrollment.studentId}`, "max");
  revalidateTag(`student-dashboard-${updated.studentEnrollment.studentId}`, "max");
  revalidateTag(`notifications-${updated.studentEnrollment.studentId}`, "max");

  return { success: true, data: sanitizeData(updated) };
}
