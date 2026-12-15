"use server";

import { updateTag, revalidateTag } from "next/cache";
import { auth } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import bcrypt from "bcryptjs";

export async function updateProfileAction(formData: {
  fullName: string;
  email?: string;
  phone?: string;
}) {
  const session = await auth();
  if (!session?.user) throw new Error("Unauthorized");

  const fullName = formData.fullName.trim();
  const email = formData.email ? formData.email.trim() : null;
  const phone = formData.phone ? formData.phone.trim() : null;

  if (!fullName) {
    throw new Error("Nama lengkap tidak boleh kosong.");
  }

  if (email) {
    const existing = await prisma.user.findFirst({
      where: { email, NOT: { id: session.user.id } },
      select: { id: true },
    });
    if (existing) {
      throw new Error("Alamat email sudah digunakan oleh akun lain.");
    }
  }

  const updated = await prisma.user.update({
    where: { id: session.user.id },
    data: { fullName, email, phone },
    select: {
      id: true,
      username: true,
      fullName: true,
      nim: true,
      email: true,
      phone: true,
      role: true,
      isActive: true,
    },
  });

  updateTag(`user-${session.user.id}`);
  updateTag(`user-profile-${session.user.id}`);
  revalidateTag("users-list", "max");
  return { success: true, data: updated };
}

export async function changePasswordAction(formData: {
  oldPass: string;
  newPass: string;
}) {
  const session = await auth();
  if (!session?.user) throw new Error("Unauthorized");

  if (!formData.newPass || formData.newPass.length < 6) {
    throw new Error("Password baru minimal harus terdiri dari 6 karakter.");
  }

  const user = await prisma.user.findUnique({
    where: { id: session.user.id },
  });

  if (!user || !user.passwordHash) {
    throw new Error("Pengguna tidak ditemukan.");
  }

  const isValid = await bcrypt.compare(formData.oldPass, user.passwordHash);
  if (!isValid) {
    throw new Error("Password lama salah.");
  }

  const newHash = await bcrypt.hash(formData.newPass, 10);

  await prisma.user.update({
    where: { id: user.id },
    data: { passwordHash: newHash },
  });

  await prisma.auditLog.create({
    data: {
      userId: user.id,
      action: "CHANGE_PASSWORD",
      entityType: "User",
      entityId: user.id,
    },
  });

  revalidateTag("audit-logs", "max");
  return { success: true };
}
