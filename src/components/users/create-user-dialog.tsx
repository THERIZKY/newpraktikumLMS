"use client";

import * as React from "react";
import { useRouter } from "next/navigation";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { createUserAction } from "@/server/actions/user.actions";
import { toast } from "sonner";
import { UserPlus, Loader2 } from "lucide-react";
import { UserRole } from "@prisma/client";

export function CreateUserDialog({
  defaultRole = "STUDENT",
  buttonLabel = "Tambah Pengguna",
}: {
  defaultRole?: UserRole;
  buttonLabel?: string;
}) {
  const router = useRouter();
  const [open, setOpen] = React.useState(false);
  const [role, setRole] = React.useState<UserRole>(defaultRole);
  const [prevDefaultRole, setPrevDefaultRole] = React.useState<UserRole>(defaultRole);
  const [username, setUsername] = React.useState("");
  const [fullName, setFullName] = React.useState("");
  const [nim, setNim] = React.useState("");
  const [email, setEmail] = React.useState("");
  const [phone, setPhone] = React.useState("");
  const [password, setPassword] = React.useState("password123");
  const [isLoading, setIsLoading] = React.useState(false);

  if (defaultRole !== prevDefaultRole) {
    setPrevDefaultRole(defaultRole);
    setRole(defaultRole);
  }

  const resetForm = () => {
    setUsername("");
    setFullName("");
    setNim("");
    setEmail("");
    setPhone("");
    setRole(defaultRole);
    setPassword("password123");
  };

  const handleNimChange = (val: string) => {
    setNim(val);
    if (role === "STUDENT" && (!username || username === nim)) {
      setUsername(val);
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const resolvedUsername = username.trim() || nim.trim();
    if (!resolvedUsername || !fullName.trim()) {
      toast.error("Username/NIM dan Nama Lengkap wajib diisi");
      return;
    }

    setIsLoading(true);
    try {
      await createUserAction({
        username: resolvedUsername,
        fullName,
        nim: nim || (role === "STUDENT" ? resolvedUsername : undefined),
        email: email || undefined,
        phone: phone || undefined,
        role,
        password,
      });

      toast.success("Pengguna Berhasil Ditambahkan", {
        description: `Akun ${fullName} (${role}) telah aktif.`,
      });
      setOpen(false);
      resetForm();
      router.refresh();
    } catch (err: unknown) {
      toast.error((err as Error).message || "Gagal membuat pengguna");
    } finally {
      setIsLoading(false);
    }
  };

  const showNimField = role === "STUDENT" || role === "ASSISTANT";

  return (
    <Dialog
      open={open}
      onOpenChange={(nextOpen) => {
        setOpen(nextOpen);
        if (nextOpen) setRole(defaultRole);
      }}
    >
      <DialogTrigger asChild>
        <Button size="sm" className="text-xs">
          <UserPlus className="h-3.5 w-3.5 mr-1" />
          {buttonLabel}
        </Button>
      </DialogTrigger>
      <DialogContent>
        <form onSubmit={handleSubmit}>
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2">
              <UserPlus className="h-4 w-4 text-primary" />
              Tambah Akun Pengguna Baru (Satuan)
            </DialogTitle>
            <DialogDescription>
              Buat akun tunggal untuk Praktikan, Asisten Praktikum, Admin Lab, atau System Admin.
            </DialogDescription>
          </DialogHeader>

          <div className="space-y-4 py-4 text-xs">
            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-1.5">
                <Label htmlFor="user-role">Role / Peran Sistem</Label>
                <select
                  id="user-role"
                  value={role}
                  onChange={(e) => setRole(e.target.value as UserRole)}
                  className="w-full h-9 rounded border border-border bg-background px-3 py-1.5 text-xs font-mono"
                >
                  <option value="STUDENT">STUDENT (Praktikan)</option>
                  <option value="ASSISTANT">ASSISTANT (Asisten Lab)</option>
                  <option value="LAB_ADMIN">LAB_ADMIN (Admin Lab)</option>
                  <option value="SYSTEM_ADMIN">SYSTEM_ADMIN (Super Admin)</option>
                </select>
              </div>

              <div className="space-y-1.5">
                <Label htmlFor="user-username">Username Login</Label>
                <Input
                  id="user-username"
                  placeholder={role === "STUDENT" ? "Otomatis dari NIM / isi manual" : "Contoh: asprak2 / labadmin2"}
                  value={username}
                  onChange={(e) => setUsername(e.target.value)}
                  required={!showNimField || !nim}
                  className="font-mono text-xs"
                />
              </div>
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="user-name">Nama Lengkap</Label>
              <Input
                id="user-name"
                placeholder="Contoh: Ahmad Fauzan"
                value={fullName}
                onChange={(e) => setFullName(e.target.value)}
                required
              />
            </div>

            <div className={showNimField ? "grid grid-cols-2 gap-3" : "space-y-1.5"}>
              {showNimField && (
                <div className="space-y-1.5">
                  <Label htmlFor="user-nim">
                    NIM {role === "STUDENT" ? "(Wajib)" : "(NIM Mahasiswa Asprak)"}
                  </Label>
                  <Input
                    id="user-nim"
                    placeholder="21120120140001"
                    value={nim}
                    onChange={(e) => handleNimChange(e.target.value)}
                    required={role === "STUDENT"}
                    className="font-mono text-xs"
                  />
                </div>
              )}

              <div className="space-y-1.5">
                <Label htmlFor="user-phone">Nomor Telepon / WhatsApp</Label>
                <Input
                  id="user-phone"
                  placeholder="08123456789"
                  value={phone}
                  onChange={(e) => setPhone(e.target.value)}
                  className="font-mono text-xs"
                />
              </div>
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="user-email">Alamat Email</Label>
              <Input
                id="user-email"
                type="email"
                placeholder="ahmad@kampus.ac.id"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
              />
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="user-pass">Password Sementara</Label>
              <Input
                id="user-pass"
                type="text"
                minLength={6}
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                required
                className="font-mono text-xs"
              />
            </div>
          </div>

          <DialogFooter>
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() => setOpen(false)}
              disabled={isLoading}
            >
              Batal
            </Button>
            <Button type="submit" size="sm" disabled={isLoading}>
              {isLoading ? (
                <>
                  <Loader2 className="mr-2 h-3.5 w-3.5 animate-spin" />
                  Menyimpan...
                </>
              ) : (
                "Simpan Pengguna"
              )}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
