"use server";

import { updateTag, revalidateTag } from "next/cache";
import { auth } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { AnnouncementPriority } from "@prisma/client";

export async function createAnnouncementAction(formData: {
  title: string;
  content: string;
  priority: AnnouncementPriority;
  laboratoryId?: string;
  practicumId?: string;
  isPinned?: boolean;
}) {
  const session = await auth();
  if (
    !session?.user ||
    !["SYSTEM_ADMIN", "LAB_ADMIN", "ASSISTANT"].includes(session.user.role)
  ) {
    throw new Error("Akses ditolak.");
  }

  const title = formData.title.trim();
  const content = formData.content.trim();
  if (!title || !content) {
    throw new Error("Judul dan isi pengumuman wajib diisi.");
  }

  let resolvedLaboratoryId: string | null = formData.laboratoryId || null;
  const resolvedPracticumId: string | null = formData.practicumId || null;

  if (resolvedPracticumId) {
    const practicum = await prisma.practicum.findUnique({
      where: { id: resolvedPracticumId },
      include: {
        laboratory: { select: { id: true, adminId: true } },
        assistantAssignments: { select: { assistantId: true } },
      },
    });
    if (!practicum) {
      throw new Error("Praktikum tidak ditemukan.");
    }
    if (
      session.user.role === "LAB_ADMIN" &&
      practicum.laboratory.adminId !== session.user.id
    ) {
      throw new Error("Anda hanya dapat menyiarkan pengumuman untuk praktikum di laboratorium Anda.");
    }
    if (
      session.user.role === "ASSISTANT" &&
      !practicum.assistantAssignments.some((a) => a.assistantId === session.user.id)
    ) {
      throw new Error("Anda hanya dapat menyiarkan pengumuman untuk praktikum yang Anda ampu.");
    }
    resolvedLaboratoryId = practicum.laboratory.id;
  }

  if (session.user.role === "LAB_ADMIN") {
    if (!resolvedLaboratoryId) {
      throw new Error("Pilih laboratorium yang Anda kelola untuk menyiarkan pengumuman.");
    }
    const lab = await prisma.laboratory.findUnique({
      where: { id: resolvedLaboratoryId },
      select: { adminId: true },
    });
    if (!lab || lab.adminId !== session.user.id) {
      throw new Error("Anda hanya dapat menyiarkan pengumuman untuk laboratorium yang Anda kelola.");
    }
  }

  if (session.user.role === "ASSISTANT") {
    if (!resolvedLaboratoryId) {
      throw new Error("Asisten wajib memilih laboratorium tempat praktikum yang diampu.");
    }
    const assignedInLab = await prisma.practicum.findFirst({
      where: {
        laboratoryId: resolvedLaboratoryId,
        assistantAssignments: { some: { assistantId: session.user.id } },
      },
      select: { id: true },
    });
    if (!assignedInLab) {
      throw new Error("Anda hanya dapat menyiarkan pengumuman untuk laboratorium praktikum yang Anda ampu.");
    }
  }

  const ann = await prisma.announcement.create({
    data: {
      title,
      content,
      priority: formData.priority || "NORMAL",
      laboratoryId: resolvedLaboratoryId,
      practicumId: resolvedPracticumId,
      isPinned: !!formData.isPinned,
      publishedBy: session.user.id,
    },
  });

  await prisma.auditLog.create({
    data: {
      userId: session.user.id,
      action: "CREATE_ANNOUNCEMENT",
      entityType: "Announcement",
      entityId: ann.id,
      newValues: { title: ann.title, priority: ann.priority },
    },
  });

  updateTag("announcements");
  updateTag("audit-logs");
  updateTag("system-stats");
  if (resolvedLaboratoryId) {
    updateTag(`announcements-lab-${resolvedLaboratoryId}`);
    updateTag(`lab-${resolvedLaboratoryId}`);
  }
  revalidateTag("announcements", "max");
  revalidateTag("audit-logs", "max");

  return { success: true, data: ann };
}
