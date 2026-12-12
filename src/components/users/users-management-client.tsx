"use client";

import * as React from "react";
import { useRouter } from "next/navigation";
import { UserRole } from "@prisma/client";
import { Card, CardContent } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { CreateUserDialog } from "@/components/users/create-user-dialog";
import { BulkImportDialog } from "@/components/users/bulk-import-dialog";
import {
  deleteUsersAction,
  toggleUserStatusAction,
} from "@/server/actions/user.actions";
import { formatDateTime } from "@/lib/utils";
import { toast } from "sonner";
import {
  GraduationCap,
  ShieldCheck,
  Building2,
  Shield,
  Search,
  Trash2,
  Power,
  Loader2,
  AlertTriangle,
} from "lucide-react";

export interface ManagedUserItem {
  id: string;
  username: string;
  fullName: string;
  nim: string | null;
  email: string | null;
  phone: string | null;
  role: UserRole;
  isActive: boolean;
  lastLoginAt: Date | string | null;
}

const ROLE_SECTIONS: {
  role: UserRole;
  label: string;
  shortLabel: string;
  description: string;
  allowBatchImport: boolean;
  icon: React.ComponentType<{ className?: string }>;
  badgeVariant: "present" | "neonCyan" | "default" | "neonPink";
}[] = [
  {
    role: "STUDENT",
    label: "Praktikan / Mahasiswa",
    shortLabel: "Praktikan",
    description: "Peserta praktikum aktif per shift kelas laboratorium.",
    allowBatchImport: true,
    icon: GraduationCap,
    badgeVariant: "present",
  },
  {
    role: "ASSISTANT",
    label: "Asisten Praktikum",
    shortLabel: "Asisten",
    description: "Asisten laboratorium pengampu sesi, presensi, review tugas, & nilai.",
    allowBatchImport: true,
    icon: ShieldCheck,
    badgeVariant: "neonCyan",
  },
  {
    role: "LAB_ADMIN",
    label: "Admin Laboratorium",
    shortLabel: "Admin Lab",
    description: "Kepala / koordinator laboratorium pengelola kurikulum & publikasi nilai.",
    allowBatchImport: true,
    icon: Building2,
    badgeVariant: "default",
  },
  {
    role: "SYSTEM_ADMIN",
    label: "System Admin",
    shortLabel: "SysAdmin",
    description: "Administrator utama dengan hak akses penuh seluruh modul sistem.",
    allowBatchImport: false,
    icon: Shield,
    badgeVariant: "neonPink",
  },
];

export function UsersManagementClient({
  users,
  currentUserId,
  initialRole,
}: {
  users: ManagedUserItem[];
  currentUserId: string;
  initialRole?: UserRole;
}) {
  const router = useRouter();
  const [activeRole, setActiveRole] = React.useState<UserRole>(
    initialRole || "STUDENT"
  );
  const [search, setSearch] = React.useState("");
  const [selectedIds, setSelectedIds] = React.useState<Set<string>>(new Set());
  const [togglingId, setTogglingId] = React.useState<string | null>(null);

  // Delete confirmation dialog state (supports both single [id] and batch [id1, id2...])
  const [pendingDeleteUsers, setPendingDeleteUsers] = React.useState<
    ManagedUserItem[] | null
  >(null);
  const [isDeleting, setIsDeleting] = React.useState(false);

  const countsByRole = React.useMemo(() => {
    const counts: Record<UserRole, number> = {
      STUDENT: 0,
      ASSISTANT: 0,
      LAB_ADMIN: 0,
      SYSTEM_ADMIN: 0,
    };
    for (const u of users) {
      counts[u.role] = (counts[u.role] || 0) + 1;
    }
    return counts;
  }, [users]);

  const activeSection =
    ROLE_SECTIONS.find((s) => s.role === activeRole) || ROLE_SECTIONS[0];

  const roleUsers = users.filter((u) => {
    if (u.role !== activeRole) return false;
    if (!search.trim()) return true;
    const q = search.toLowerCase();
    return (
      u.fullName.toLowerCase().includes(q) ||
      u.username.toLowerCase().includes(q) ||
      (u.nim && u.nim.toLowerCase().includes(q)) ||
      (u.email && u.email.toLowerCase().includes(q)) ||
      (u.phone && u.phone.toLowerCase().includes(q))
    );
  });

  // Selectable rows exclude the currently logged-in System Admin
  const selectableVisibleUsers = roleUsers.filter((u) => u.id !== currentUserId);
  const selectedInView = selectableVisibleUsers.filter((u) =>
    selectedIds.has(u.id)
  );
  const allVisibleSelected =
    selectableVisibleUsers.length > 0 &&
    selectedInView.length === selectableVisibleUsers.length;

  const handleTabChange = (nextRole: UserRole) => {
    setActiveRole(nextRole);
    setSelectedIds(new Set());
  };

  const toggleSelectAllVisible = () => {
    setSelectedIds((prev) => {
      const next = new Set(prev);
      if (allVisibleSelected) {
        selectableVisibleUsers.forEach((u) => next.delete(u.id));
      } else {
        selectableVisibleUsers.forEach((u) => next.add(u.id));
      }
      return next;
    });
  };

  const toggleSelectOne = (userId: string) => {
    if (userId === currentUserId) return;
    setSelectedIds((prev) => {
      const next = new Set(prev);
      if (next.has(userId)) next.delete(userId);
      else next.add(userId);
      return next;
    });
  };

  const handleToggleStatus = async (user: ManagedUserItem) => {
    if (user.id === currentUserId) return;
    setTogglingId(user.id);
    try {
      const nextActive = !user.isActive;
      await toggleUserStatusAction(user.id, nextActive);
      toast.success(nextActive ? "Akun Diaktifkan" : "Akun Dinonaktifkan", {
        description: `${user.fullName} kini berstatus ${nextActive ? "Aktif" : "Nonaktif"}.`,
      });
      router.refresh();
    } catch (err: unknown) {
      toast.error((err as Error).message || "Gagal mengubah status akun");
    } finally {
      setTogglingId(null);
    }
  };

  const confirmDelete = async () => {
    if (!pendingDeleteUsers || pendingDeleteUsers.length === 0) return;
    setIsDeleting(true);
    try {
      const ids = pendingDeleteUsers.map((u) => u.id);
      const res = await deleteUsersAction(ids);
      toast.success(
        ids.length === 1
          ? "Akun Berhasil Dihapus"
          : `${res.deletedCount} Akun Berhasil Dihapus`,
        {
          description:
            ids.length === 1
              ? `${pendingDeleteUsers[0].fullName} telah dihapus dari sistem.`
              : `Penghapusan massal selesai dieksekusi.`,
        }
      );
      setSelectedIds((prev) => {
        const next = new Set(prev);
        ids.forEach((id) => next.delete(id));
        return next;
      });
      setPendingDeleteUsers(null);
      router.refresh();
    } catch (err: unknown) {
      toast.error((err as Error).message || "Gagal menghapus pengguna");
    } finally {
      setIsDeleting(false);
    }
  };

  const showNimColumn = activeRole === "STUDENT" || activeRole === "ASSISTANT";

  return (
    <div className="space-y-5">
      {/* 1. Separated Role Selector Cards / Tabs */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
        {ROLE_SECTIONS.map((sec) => {
          const Icon = sec.icon;
          const isActive = activeRole === sec.role;
          const count = countsByRole[sec.role] || 0;

          return (
            <button
              key={sec.role}
              type="button"
              onClick={() => handleTabChange(sec.role)}
              className={`text-left rounded-xl p-4 border transition-all cursor-pointer flex flex-col justify-between gap-2 ${
                isActive
                  ? "bg-primary/10 border-primary shadow-[0_0_18px_rgba(255,45,120,0.16)]"
                  : "bg-card border-border hover:border-primary/40 hover:bg-muted/30"
              }`}
            >
              <div className="flex items-center justify-between w-full">
                <div
                  className={`p-2 rounded-lg border ${
                    isActive
                      ? "bg-primary/20 border-primary/50 text-primary"
                      : "bg-muted/50 border-border text-muted-foreground"
                  }`}
                >
                  <Icon className="h-4 w-4" />
                </div>
                <Badge variant={sec.badgeVariant} className="font-mono text-[10px]">
                  {count} Akun
                </Badge>
              </div>
              <div>
                <div className="text-xs font-bold text-foreground font-sans">
                  {sec.label}
                </div>
                <div className="text-[11px] text-muted-foreground line-clamp-1 mt-0.5">
                  {sec.description}
                </div>
              </div>
            </button>
          );
        })}
      </div>

      {/* 2. Toolbar: Search + Batch Delete + Batch Add + Single Add */}
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3 rounded-xl border border-border bg-card p-3.5">
        <div className="flex flex-1 flex-col sm:flex-row sm:items-center gap-3">
          <div className="relative w-full sm:max-w-xs">
            <Search className="absolute left-3 top-2.5 h-3.5 w-3.5 text-muted-foreground" />
            <Input
              placeholder={`Cari ${activeSection.shortLabel.toLowerCase()} (nama, ${
                showNimColumn ? "NIM, " : ""
              }username, email)...`}
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              className="pl-8 h-8 text-xs bg-surface-low"
            />
          </div>
          <span className="text-xs font-mono text-muted-foreground shrink-0">
            Menampilkan <strong className="text-foreground">{roleUsers.length}</strong>{" "}
            {activeSection.label}
          </span>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {selectedInView.length > 0 && (
            <>
              <Button
                type="button"
                size="sm"
                variant="destructive"
                onClick={() => setPendingDeleteUsers(selectedInView)}
                className="text-xs h-8"
              >
                <Trash2 className="h-3.5 w-3.5 mr-1" />
                Hapus Terpilih ({selectedInView.length})
              </Button>
              <Button
                type="button"
                size="sm"
                variant="ghost"
                onClick={() => setSelectedIds(new Set())}
                className="text-xs h-8 text-muted-foreground"
              >
                Batal Pilih
              </Button>
            </>
          )}

          {activeSection.allowBatchImport && (
            <BulkImportDialog
              defaultRole={activeRole}
              buttonLabel={`Batch Import ${activeSection.shortLabel}`}
            />
          )}

          <CreateUserDialog
            defaultRole={activeRole}
            buttonLabel={`Tambah ${activeSection.shortLabel}`}
          />
        </div>
      </div>

      {/* 3. Separated Data Table for Active Role */}
      <Card>
        <CardContent className="p-0">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead className="w-10 text-center">
                  <input
                    type="checkbox"
                    aria-label={`Pilih semua ${activeSection.shortLabel}`}
                    checked={allVisibleSelected}
                    disabled={selectableVisibleUsers.length === 0}
                    onChange={toggleSelectAllVisible}
                    className="h-3.5 w-3.5 rounded border-border accent-primary cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed"
                  />
                </TableHead>
                <TableHead className="w-12">No</TableHead>
                <TableHead>{showNimColumn ? "NIM / Username" : "Username"}</TableHead>
                <TableHead>Nama Lengkap</TableHead>
                <TableHead>Role</TableHead>
                <TableHead>Kontak Email / HP</TableHead>
                <TableHead>Login Terakhir</TableHead>
                <TableHead className="text-center">Status</TableHead>
                <TableHead className="text-right">Aksi</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {roleUsers.length === 0 ? (
                <TableRow>
                  <TableCell colSpan={9} className="text-center py-12 text-muted-foreground">
                    Tidak ada akun <strong className="text-foreground">{activeSection.label}</strong>{" "}
                    {search ? "yang cocok dengan pencarian." : "terdaftar saat ini."}
                  </TableCell>
                </TableRow>
              ) : (
                roleUsers.map((u, idx) => {
                  const isSelf = u.id === currentUserId;
                  const isSelected = selectedIds.has(u.id);
                  const isToggling = togglingId === u.id;

                  return (
                    <TableRow
                      key={u.id}
                      data-state={isSelected ? "selected" : undefined}
                      className={isSelected ? "bg-primary/5" : undefined}
                    >
                      <TableCell className="text-center">
                        <input
                          type="checkbox"
                          aria-label={`Pilih ${u.fullName}`}
                          checked={isSelected}
                          disabled={isSelf}
                          onChange={() => toggleSelectOne(u.id)}
                          title={isSelf ? "Akun Anda yang sedang login tidak dapat dihapus" : undefined}
                          className="h-3.5 w-3.5 rounded border-border accent-primary cursor-pointer disabled:opacity-30 disabled:cursor-not-allowed"
                        />
                      </TableCell>
                      <TableCell className="font-mono text-xs text-muted-foreground">
                        {idx + 1}
                      </TableCell>
                      <TableCell className="font-mono text-xs">
                        <div className="font-bold text-primary">
                          {showNimColumn ? u.nim || u.username : u.username}
                        </div>
                        {showNimColumn && u.nim && u.username !== u.nim && (
                          <div className="text-[10px] text-muted-foreground">
                            @{u.username}
                          </div>
                        )}
                      </TableCell>
                      <TableCell className="font-medium text-xs text-foreground">
                        <div className="flex items-center gap-1.5">
                          <span>{u.fullName}</span>
                          {isSelf && (
                            <Badge variant="outline" className="text-[9px] px-1.5 py-0 font-mono">
                              Anda
                            </Badge>
                          )}
                        </div>
                      </TableCell>
                      <TableCell>
                        <Badge variant={activeSection.badgeVariant} className="text-[10px] font-mono">
                          {u.role}
                        </Badge>
                      </TableCell>
                      <TableCell className="text-xs text-muted-foreground">
                        <div>{u.email || "-"}</div>
                        {u.phone && <div className="text-[10px] font-mono">{u.phone}</div>}
                      </TableCell>
                      <TableCell className="font-mono text-[11px] text-muted-foreground">
                        {formatDateTime(u.lastLoginAt)}
                      </TableCell>
                      <TableCell className="text-center">
                        <Badge variant={u.isActive ? "present" : "absent"} className="text-[10px]">
                          {u.isActive ? "Aktif" : "Nonaktif"}
                        </Badge>
                      </TableCell>
                      <TableCell className="text-right">
                        <div className="inline-flex items-center justify-end gap-1">
                          <Button
                            type="button"
                            size="iconSm"
                            variant="ghost"
                            disabled={isSelf || isToggling}
                            onClick={() => handleToggleStatus(u)}
                            title={
                              isSelf
                                ? "Tidak dapat menonaktifkan akun sendiri"
                                : u.isActive
                                ? "Nonaktifkan Akun"
                                : "Aktifkan Akun"
                            }
                            className="text-muted-foreground hover:text-foreground"
                          >
                            {isToggling ? (
                              <Loader2 className="h-3.5 w-3.5 animate-spin" />
                            ) : (
                              <Power className="h-3.5 w-3.5" />
                            )}
                          </Button>
                          <Button
                            type="button"
                            size="iconSm"
                            variant="ghost"
                            disabled={isSelf}
                            onClick={() => setPendingDeleteUsers([u])}
                            title={
                              isSelf
                                ? "Tidak dapat menghapus akun sendiri"
                                : `Hapus ${u.fullName}`
                            }
                            className="text-muted-foreground hover:text-destructive hover:bg-destructive/10"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </Button>
                        </div>
                      </TableCell>
                    </TableRow>
                  );
                })
              )}
            </TableBody>
          </Table>
        </CardContent>
      </Card>

      {/* 4. Single & Batch Delete Confirmation Dialog */}
      <Dialog
        open={Boolean(pendingDeleteUsers && pendingDeleteUsers.length > 0)}
        onOpenChange={(open) => {
          if (!open && !isDeleting) setPendingDeleteUsers(null);
        }}
      >
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2 text-destructive">
              <AlertTriangle className="h-4 w-4" />
              {pendingDeleteUsers && pendingDeleteUsers.length > 1
                ? `Hapus ${pendingDeleteUsers.length} Akun Pengguna?`
                : "Hapus Akun Pengguna?"}
            </DialogTitle>
            <DialogDescription>
              {pendingDeleteUsers && pendingDeleteUsers.length === 1 ? (
                <>
                  Akun{" "}
                  <strong className="text-foreground">
                    {pendingDeleteUsers[0].fullName}
                  </strong>{" "}
                  ({pendingDeleteUsers[0].nim || pendingDeleteUsers[0].username}) akan
                  dihapus permanen dari sistem.
                </>
              ) : (
                <>
                  Sebanyak{" "}
                  <strong className="text-foreground">
                    {pendingDeleteUsers?.length || 0} akun terpilih
                  </strong>{" "}
                  akan dihapus permanen dari sistem.
                </>
              )}
            </DialogDescription>
          </DialogHeader>

          {pendingDeleteUsers && pendingDeleteUsers.length > 1 && (
            <div className="rounded-lg border border-border bg-surface-low p-3 max-h-40 overflow-y-auto space-y-1 text-xs font-mono">
              {pendingDeleteUsers.slice(0, 8).map((u) => (
                <div key={u.id} className="flex items-center justify-between gap-2">
                  <span className="truncate text-foreground">{u.fullName}</span>
                  <span className="text-muted-foreground shrink-0">
                    {u.nim || u.username}
                  </span>
                </div>
              ))}
              {pendingDeleteUsers.length > 8 && (
                <div className="text-muted-foreground pt-1 border-t border-border/50">
                  ...dan {pendingDeleteUsers.length - 8} akun lainnya
                </div>
              )}
            </div>
          )}

          <DialogFooter>
            <Button
              type="button"
              variant="outline"
              size="sm"
              disabled={isDeleting}
              onClick={() => setPendingDeleteUsers(null)}
            >
              Batal
            </Button>
            <Button
              type="button"
              variant="destructive"
              size="sm"
              disabled={isDeleting}
              onClick={confirmDelete}
            >
              {isDeleting ? (
                <>
                  <Loader2 className="mr-2 h-3.5 w-3.5 animate-spin" />
                  Menghapus...
                </>
              ) : pendingDeleteUsers && pendingDeleteUsers.length > 1 ? (
                `Ya, Hapus ${pendingDeleteUsers.length} Akun`
              ) : (
                "Ya, Hapus Permanen"
              )}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
