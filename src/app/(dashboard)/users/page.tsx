import { Suspense } from "react";
import { redirect } from "next/navigation";
import { connection } from "next/server";
import { auth } from "@/lib/auth";
import { getUsers } from "@/server/queries/user.queries";
import { Badge } from "@/components/ui/badge";
import { Skeleton } from "@/components/ui/skeleton";
import { UsersManagementClient } from "@/components/users/users-management-client";
import { UserRole } from "@prisma/client";

function UsersSkeleton() {
  return (
    <div className="space-y-4">
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
        <Skeleton className="h-24 rounded-xl" />
        <Skeleton className="h-24 rounded-xl" />
        <Skeleton className="h-24 rounded-xl" />
        <Skeleton className="h-24 rounded-xl" />
      </div>
      <Skeleton className="h-14 w-full rounded-xl" />
      <Skeleton className="h-96 w-full rounded-lg" />
    </div>
  );
}

async function UsersContent({
  searchParams,
}: {
  searchParams: Promise<{ role?: string; search?: string }>;
}) {
  await connection();
  const { role, search } = await searchParams;
  const session = await auth();

  if (!session?.user || session.user.role !== "SYSTEM_ADMIN") {
    redirect("/dashboard");
  }

  const validInitialRole =
    role && Object.values(UserRole).includes(role as UserRole)
      ? (role as UserRole)
      : undefined;

  const users = await getUsers(undefined, search);

  return (
    <UsersManagementClient
      users={users}
      currentUserId={session.user.id}
      initialRole={validInitialRole}
    />
  );
}

export default function UsersPage({
  searchParams,
}: {
  searchParams: Promise<{ role?: string; search?: string }>;
}) {
  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 border-b border-border/60 pb-4">
        <div>
          <div className="flex items-center gap-2 mb-1">
            <Badge variant="outline" className="text-[10px] font-mono">
              MANAJEMEN PENGGUNA TERPADU
            </Badge>
          </div>
          <h1 className="text-xl font-bold tracking-tight text-foreground font-sans">
            Kelola Akun Pengguna
          </h1>
          <p className="text-xs text-muted-foreground mt-0.5">
            Manajemen terpisah untuk praktikan, asisten praktikum, dan admin laboratorium (mendukung tambah & hapus satuan maupun batch).
          </p>
        </div>
      </div>

      <Suspense fallback={<UsersSkeleton />}>
        <UsersContent searchParams={searchParams} />
      </Suspense>
    </div>
  );
}
