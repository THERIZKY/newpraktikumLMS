import { cacheLife, cacheTag } from "next/cache";
import { prisma } from "@/lib/prisma";
import { UserRole } from "@prisma/client";
import { sanitizeData } from "@/lib/serialize";

export async function getUsers(role?: string, search?: string) {
  "use cache";
  cacheLife("dashboard_stats");
  cacheTag("users-list");

  const validRole =
    role && Object.values(UserRole).includes(role as UserRole)
      ? (role as UserRole)
      : undefined;

  const users = await prisma.user.findMany({
    where: {
      ...(validRole && { role: validRole }),
      ...(search && {
        OR: [
          { fullName: { contains: search, mode: "insensitive" } },
          { username: { contains: search, mode: "insensitive" } },
          { nim: { contains: search, mode: "insensitive" } },
          { email: { contains: search, mode: "insensitive" } },
        ],
      }),
    },
    select: {
      id: true,
      username: true,
      fullName: true,
      nim: true,
      email: true,
      phone: true,
      role: true,
      isActive: true,
      lastLoginAt: true,
      createdAt: true,
    },
    orderBy: [{ role: "asc" }, { nim: "asc" }, { fullName: "asc" }],
  });

  return sanitizeData(users);
}

export async function getUserProfile(userId: string) {
  "use cache: private";
  cacheLife("dashboard_stats");
  cacheTag(`user-profile-${userId}`, `user-${userId}`);

  const user = await prisma.user.findUnique({
    where: { id: userId },
    select: {
      id: true,
      username: true,
      fullName: true,
      nim: true,
      email: true,
      phone: true,
      avatarUrl: true,
      role: true,
      isActive: true,
      lastLoginAt: true,
      createdAt: true,
    },
  });

  return sanitizeData(user);
}
