"use server";

import { updateTag, revalidateTag } from "next/cache";
import { auth } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import bcrypt from "bcryptjs";
import { UserRole } from "@prisma/client";

export async function createUserAction(formData: {
  username: string;
  fullName: string;
  email?: string;
  nim?: string;
  phone?: string;
  role: UserRole;
  password?: string;
}) {
  const session = await auth();
  if (!session?.user || session.user.role !== "SYSTEM_ADMIN") {
    throw new Error("Hanya System Admin yang memiliki izin membuat akun baru.");
  }

  const username = formData.username.trim();
  const fullName = formData.fullName.trim();
  const nim = formData.nim ? formData.nim.trim() : null;
  const email = formData.email ? formData.email.trim() : null;
  const phone = formData.phone ? formData.phone.trim() : null;

  if (!username || !fullName) {
    throw new Error("Username dan Nama Lengkap wajib diisi.");
  }

  const existing = await prisma.user.findFirst({
    where: {
      OR: [
        { username },
        ...(nim ? [{ nim }] : []),
        ...(email ? [{ email }] : []),
      ],
    },
    select: { id: true },
  });

  if (existing) {
    throw new Error("Username, NIM, atau Email sudah terdaftar pada pengguna lain.");
  }

  const rawPassword = formData.password || "password123";
  if (rawPassword.length < 6) {
    throw new Error("Password minimal harus terdiri dari 6 karakter.");
  }
  const passwordHash = await bcrypt.hash(rawPassword, 10);

  const user = await prisma.user.create({
    data: {
      username,
      fullName,
      email,
      nim,
      phone,
      role: formData.role,
      passwordHash,
      isActive: true,
    },
    select: { id: true, username: true, role: true, nim: true },
  });

  await prisma.auditLog.create({
    data: {
      userId: session.user.id,
      action: "CREATE_USER",
      entityType: "User",
      entityId: user.id,
      newValues: { username: user.username, role: user.role, nim: user.nim },
    },
  });

  updateTag("users-list");
  updateTag("system-stats");
  updateTag("audit-logs");
  revalidateTag("users-list", "max");
  revalidateTag("admin-dashboard", "max");
  revalidateTag("audit-logs", "max");

  return { success: true, data: user };
}

export async function bulkImportUsersAction(payload: {
  role: UserRole;
  defaultPassword?: string;
  users: {
    identifier: string;
    fullName: string;
    nim?: string;
    email?: string;
    phone?: string;
  }[];
}) {
  const session = await auth();
  if (!session?.user || session.user.role !== "SYSTEM_ADMIN") {
    throw new Error("Akses ditolak: Hanya System Admin yang dapat melakukan impor massal.");
  }

  const rawPassword = payload.defaultPassword || "password123";
  if (rawPassword.length < 6) {
    throw new Error("Password default minimal harus terdiri dari 6 karakter.");
  }

  const passwordHash = await bcrypt.hash(rawPassword, 10);
  let createdCount = 0;
  let skippedCount = 0;

  for (const row of payload.users) {
    const identifier = row.identifier.trim();
    const fullName = row.fullName.trim();
    if (!identifier || !fullName) continue;

    const explicitNim = row.nim ? row.nim.trim() : undefined;
    const nim =
      explicitNim !== undefined
        ? explicitNim || null
        : payload.role === "STUDENT" || payload.role === "ASSISTANT"
        ? identifier
        : null;
    const email = row.email ? row.email.trim() : null;
    const phone = row.phone ? row.phone.trim() : null;

    const existing = await prisma.user.findFirst({
      where: {
        OR: [
          { username: identifier },
          ...(nim ? [{ nim }] : []),
          ...(email ? [{ email }] : []),
        ],
      },
      select: { id: true },
    });

    if (existing) {
      skippedCount++;
      continue;
    }

    await prisma.user.create({
      data: {
        username: identifier,
        nim,
        fullName,
        email,
        phone,
        role: payload.role,
        passwordHash,
        isActive: true,
      },
    });

    createdCount++;
  }

  await prisma.auditLog.create({
    data: {
      userId: session.user.id,
      action: "BULK_IMPORT_USERS",
      entityType: "User",
      newValues: {
        role: payload.role,
        totalImported: createdCount,
        skipped: skippedCount,
      },
    },
  });

  updateTag("users-list");
  updateTag("system-stats");
  updateTag("audit-logs");
  revalidateTag("users-list", "max");
  revalidateTag("admin-dashboard", "max");
  revalidateTag("audit-logs", "max");

  return { success: true, createdCount, skippedCount };
}

export async function bulkImportStudentsAction(
  students: {
    nim: string;
    fullName: string;
    email?: string;
    phone?: string;
  }[]
) {
  return bulkImportUsersAction({
    role: "STUDENT",
    users: students.map((s) => ({
      identifier: s.nim,
      fullName: s.fullName,
      nim: s.nim,
      email: s.email,
      phone: s.phone,
    })),
  });
}

export async function deleteUsersAction(userIds: string[]) {
  const session = await auth();
  if (!session?.user || session.user.role !== "SYSTEM_ADMIN") {
    throw new Error("Hanya System Admin yang memiliki izin menghapus akun pengguna.");
  }

  const uniqueIds = Array.from(new Set(userIds.map((id) => id.trim()).filter(Boolean)));
  if (uniqueIds.length === 0) {
    throw new Error("Pilih minimal satu pengguna untuk dihapus.");
  }

  if (uniqueIds.includes(session.user.id)) {
    throw new Error("Anda tidak dapat menghapus akun Anda sendiri yang sedang digunakan.");
  }

  const targetUsers = await prisma.user.findMany({
    where: { id: { in: uniqueIds } },
    select: { id: true, username: true, fullName: true, role: true },
  });

  if (targetUsers.length === 0) {
    throw new Error("Akun pengguna tidak ditemukan atau sudah dihapus.");
  }

  const validIds = targetUsers.map((u) => u.id);

  const deletedCount = await prisma.$transaction(async (tx) => {
    // 1. Delete student enrollments first so student submissions/versions cascade cleanly
    await tx.studentEnrollment.deleteMany({
      where: { studentId: { in: validIds } },
    });

    // 2. Preserve historical academic records created/graded by deleted staff by reassigning custodian to executing System Admin
    await tx.submissionVersion.updateMany({
      where: { uploadedBy: { in: validIds } },
      data: { uploadedBy: session.user.id },
    });
    await tx.sessionMaterial.updateMany({
      where: { uploadedById: { in: validIds } },
      data: { uploadedById: session.user.id },
    });
    await tx.grade.updateMany({
      where: { gradedBy: { in: validIds } },
      data: { gradedBy: session.user.id },
    });
    await tx.sessionGrade.updateMany({
      where: { gradedById: { in: validIds } },
      data: { gradedById: session.user.id },
    });
    await tx.attendance.updateMany({
      where: { recordedBy: { in: validIds } },
      data: { recordedBy: session.user.id },
    });
    await tx.publishedGrade.updateMany({
      where: { publishedBy: { in: validIds } },
      data: { publishedBy: session.user.id },
    });
    await tx.announcement.updateMany({
      where: { publishedBy: { in: validIds } },
      data: { publishedBy: session.user.id },
    });

    // 3. Delete users
    const res = await tx.user.deleteMany({
      where: { id: { in: validIds } },
    });

    // 4. Audit log
    await tx.auditLog.create({
      data: {
        userId: session.user.id,
        action: validIds.length === 1 ? "DELETE_USER" : "BULK_DELETE_USERS",
        entityType: "User",
        entityId: validIds.length === 1 ? validIds[0] : null,
        oldValues: {
          deletedCount: res.count,
          users: targetUsers.map((u) => ({
            username: u.username,
            fullName: u.fullName,
            role: u.role,
          })),
        },
      },
    });

    return res.count;
  });

  updateTag("users-list");
  updateTag("system-stats");
  updateTag("audit-logs");
  updateTag("labs");
  updateTag("practicums");
  updateTag("grades-overview");
  updateTag("announcements");
  updateTag("submissions");
  revalidateTag("users-list", "max");
  revalidateTag("admin-dashboard", "max");
  revalidateTag("audit-logs", "max");
  revalidateTag("labs", "max");
  revalidateTag("practicums", "max");

  return { success: true, deletedCount };
}

export async function toggleUserStatusAction(userId: string, isActive: boolean) {
  const session = await auth();
  if (!session?.user || session.user.role !== "SYSTEM_ADMIN") {
    throw new Error("Akses ditolak.");
  }

  if (userId === session.user.id && !isActive) {
    throw new Error("Anda tidak dapat menonaktifkan akun Anda sendiri.");
  }

  const updated = await prisma.user.update({
    where: { id: userId },
    data: { isActive },
    select: { id: true, isActive: true },
  });

  await prisma.auditLog.create({
    data: {
      userId: session.user.id,
      action: isActive ? "ACTIVATE_USER" : "DEACTIVATE_USER",
      entityType: "User",
      entityId: userId,
    },
  });

  updateTag("users-list");
  updateTag("system-stats");
  updateTag("audit-logs");
  revalidateTag("users-list", "max");
  revalidateTag(`user-${userId}`, "max");
  revalidateTag("audit-logs", "max");
  return { success: true, data: updated };
}
