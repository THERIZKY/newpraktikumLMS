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

  if (session.user.role === "LAB_ADMIN" && formData.laboratoryId) {
    const lab = await prisma.laboratory.findUnique({
      where: { id: formData.laboratoryId },
      select: { adminId: true },
    });
    if (!lab || lab.adminId !== session.user.id) {
      throw new Error("Anda hanya dapat menyiarkan pengumuman untuk laboratorium yang Anda kelola.");
    }
  }

  const ann = await prisma.announcement.create({
    data: {
      title,
      content,
      priority: formData.priority || "NORMAL",
      laboratoryId: formData.laboratoryId || null,
      practicumId: formData.practicumId || null,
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
  if (formData.laboratoryId) {
    updateTag(`announcements-lab-${formData.laboratoryId}`);
    updateTag(`lab-${formData.laboratoryId}`);
  }
  revalidateTag("announcements", "max");
  revalidateTag("audit-logs", "max");

  return { success: true, data: ann };
}
