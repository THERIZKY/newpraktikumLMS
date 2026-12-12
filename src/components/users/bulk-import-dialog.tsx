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
import { Badge } from "@/components/ui/badge";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { bulkImportUsersAction } from "@/server/actions/user.actions";
import { getBatchCsvTemplate, parseBatchUsersText } from "@/lib/csv-users";
import { toast } from "sonner";
import { FileSpreadsheet, Loader2, Upload, Download } from "lucide-react";
import { UserRole } from "@prisma/client";

const SAMPLE_BY_ROLE: Record<UserRole, string> = {
  STUDENT:
    "21120120140010, Ahmad Fauzan, ahmad@kampus.ac.id, 08123456789\n21120120140011, Budi Santoso, budi@kampus.ac.id, 08123456780\n21120120140012, Citra Dewi, citra@kampus.ac.id, 08123456781",
  ASSISTANT:
    "21120121130081, Nadya Putri (Asprak), nadya@student.ac.id, 08129876541\n21120121130082, Rizky Pratama (Asprak), rizky@student.ac.id, 08129876542",
  LAB_ADMIN:
    "kalab.jarkom, Dr. Andi Wijaya M.Kom., andi@lab.ac.id, 08112233445\nkalab.ai, Prof. Sari Utami Ph.D., sari@lab.ac.id, 08112233446",
  SYSTEM_ADMIN:
    "sysadmin2, Administrator Cadangan, sysadmin2@lms-praktikum.ac.id, 08110000001",
};

const ROLE_TITLE: Record<UserRole, string> = {
  STUDENT: "Praktikan / Mahasiswa",
  ASSISTANT: "Asisten Praktikum",
  LAB_ADMIN: "Admin Laboratorium",
  SYSTEM_ADMIN: "System Admin",
};

export function BulkImportDialog({
  defaultRole = "STUDENT",
  buttonLabel = "Batch Import",
}: {
  defaultRole?: UserRole;
  buttonLabel?: string;
}) {
  const router = useRouter();
  const [open, setOpen] = React.useState(false);
  const [role, setRole] = React.useState<UserRole>(defaultRole);
  const [prevDefaultRole, setPrevDefaultRole] = React.useState<UserRole>(defaultRole);
  const [inputText, setInputText] = React.useState(SAMPLE_BY_ROLE[defaultRole]);
  const [defaultPassword, setDefaultPassword] = React.useState("password123");
  const [isImporting, setIsImporting] = React.useState(false);

  if (defaultRole !== prevDefaultRole) {
    setPrevDefaultRole(defaultRole);
    setRole(defaultRole);
    setInputText(SAMPLE_BY_ROLE[defaultRole]);
  }

  const handleRoleChange = (nextRole: UserRole) => {
    const wasUsingSample = Object.values(SAMPLE_BY_ROLE).includes(inputText.trim());
    setRole(nextRole);
    if (wasUsingSample || !inputText.trim()) {
      setInputText(SAMPLE_BY_ROLE[nextRole]);
    }
  };

  const handleFileUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const content = await file.text();
      setInputText(content);
      toast.info(`Berkas ${file.name} berhasil dimuat ke preview`);
    } catch {
      toast.error("Gagal membaca berkas CSV/TXT");
    } finally {
      e.target.value = "";
    }
  };

  const handleDownloadTemplate = () => {
    const targetRole =
      role === "ASSISTANT" || role === "LAB_ADMIN" ? role : "STUDENT";
    const { fileName, content } = getBatchCsvTemplate(targetRole);
    const blob = new Blob([content], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = fileName;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
    toast.success(`Template ${fileName} berhasil diunduh`);
  };

  const parsedUsers = parseBatchUsersText(inputText);

  const handleImport = async () => {
    if (parsedUsers.length === 0) {
      toast.error("Tidak ada baris data pengguna valid untuk diimpor");
      return;
    }
    if (defaultPassword.length < 6) {
      toast.error("Password default minimal 6 karakter");
      return;
    }

    setIsImporting(true);
    try {
      const res = await bulkImportUsersAction({
        role,
        defaultPassword,
        users: parsedUsers,
      });
      toast.success(`Batch Import ${ROLE_TITLE[role]} Selesai`, {
        description: `Berhasil menambahkan ${res.createdCount} akun baru (${res.skippedCount} duplikat dilewati).`,
      });
      setOpen(false);
      router.refresh();
    } catch (err: unknown) {
      toast.error((err as Error).message || "Gagal mengimpor data pengguna");
    } finally {
      setIsImporting(false);
    }
  };

  const idLabel =
    role === "STUDENT" || role === "ASSISTANT" ? "NIM / Username" : "Username";

  return (
    <Dialog
      open={open}
      onOpenChange={(nextOpen) => {
        setOpen(nextOpen);
        if (nextOpen) {
          handleRoleChange(defaultRole);
        }
      }}
    >
      <DialogTrigger asChild>
        <Button size="sm" variant="outline" className="text-xs">
          <FileSpreadsheet className="h-3.5 w-3.5 mr-1 text-emerald-500" />
          {buttonLabel}
        </Button>
      </DialogTrigger>
      <DialogContent className="max-w-2xl max-h-[90vh] overflow-y-auto">
        <DialogHeader>
          <div className="flex items-center gap-2 mb-1">
            <Badge variant="neonCyan" className="text-[10px] font-mono">
              BATCH IMPORT CSV / EXCEL
            </Badge>
          </div>
          <DialogTitle className="flex items-center gap-2">
            <FileSpreadsheet className="h-4 w-4 text-emerald-500" />
            Batch Import {ROLE_TITLE[role]}
          </DialogTitle>
          <DialogDescription>
            Tambahkan banyak akun {ROLE_TITLE[role].toLowerCase()} sekaligus lewat tempel langsung dari Excel/Spreadsheet (Tab/CSV) atau unggah file `.csv`.
          </DialogDescription>
        </DialogHeader>

        <div className="space-y-4 py-3 text-xs">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div className="space-y-1.5">
              <Label htmlFor="batch-role">Target Role Akun</Label>
              <select
                id="batch-role"
                value={role}
                onChange={(e) => handleRoleChange(e.target.value as UserRole)}
                className="w-full h-9 rounded border border-border bg-background px-3 py-1.5 text-xs font-mono"
              >
                <option value="STUDENT">STUDENT — Praktikan / Mahasiswa</option>
                <option value="ASSISTANT">ASSISTANT — Asisten Praktikum</option>
                <option value="LAB_ADMIN">LAB_ADMIN — Admin Laboratorium</option>
              </select>
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="batch-pass">Password Default Massal</Label>
              <Input
                id="batch-pass"
                type="text"
                minLength={6}
                value={defaultPassword}
                onChange={(e) => setDefaultPassword(e.target.value)}
                className="font-mono text-xs"
              />
            </div>
          </div>

          <div className="space-y-1.5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <Label htmlFor="csv-input">
                Data Baris ({idLabel}, Nama Lengkap, Email, No. HP)
              </Label>
              <div className="flex items-center gap-3">
                <button
                  type="button"
                  onClick={handleDownloadTemplate}
                  className="inline-flex items-center gap-1 text-[11px] font-mono text-emerald-500 hover:underline cursor-pointer"
                >
                  <Download className="h-3 w-3" />
                  <span>Unduh Template .CSV</span>
                </button>
                <label className="inline-flex items-center gap-1 text-[11px] font-mono text-secondary hover:underline cursor-pointer">
                  <Upload className="h-3 w-3" />
                  <span>Muat File .CSV / .TXT</span>
                  <input
                    type="file"
                    accept=".csv,.txt,.tsv"
                    onChange={handleFileUpload}
                    className="hidden"
                  />
                </label>
              </div>
            </div>
            <textarea
              id="csv-input"
              rows={5}
              value={inputText}
              onChange={(e) => setInputText(e.target.value)}
              placeholder={`${idLabel}, Nama Lengkap, email@kampus.ac.id, 08123456789`}
              className="w-full rounded border border-border bg-background p-2.5 font-mono text-[11px] text-foreground focus:outline-none focus:ring-1 focus:ring-primary"
            />
          </div>

          <div className="space-y-1.5">
            <div className="flex items-center justify-between text-muted-foreground font-mono text-[11px]">
              <span>
                Preview Terdeteksi:{" "}
                <strong className="text-foreground">{parsedUsers.length}</strong>{" "}
                {ROLE_TITLE[role]}
              </span>
              <button
                type="button"
                onClick={() => setInputText("")}
                className="text-muted-foreground hover:text-destructive cursor-pointer"
              >
                Bersihkan Teks
              </button>
            </div>

            <div className="rounded border border-border/70 max-h-44 overflow-y-auto">
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead className="w-10">No</TableHead>
                    <TableHead>{idLabel}</TableHead>
                    <TableHead>Nama Lengkap</TableHead>
                    <TableHead>Email</TableHead>
                    <TableHead>No. HP</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {parsedUsers.length === 0 ? (
                    <TableRow>
                      <TableCell colSpan={5} className="text-center py-6 text-muted-foreground">
                        Belum ada baris valid terdeteksi.
                      </TableCell>
                    </TableRow>
                  ) : (
                    parsedUsers.map((u, idx) => (
                      <TableRow key={`${u.identifier}-${idx}`}>
                        <TableCell className="font-mono text-[11px] text-muted-foreground">
                          {idx + 1}
                        </TableCell>
                        <TableCell className="font-mono text-[11px] font-semibold text-primary">
                          {u.identifier}
                        </TableCell>
                        <TableCell className="text-xs font-medium">{u.fullName}</TableCell>
                        <TableCell className="text-xs text-muted-foreground">
                          {u.email || "-"}
                        </TableCell>
                        <TableCell className="font-mono text-[11px] text-muted-foreground">
                          {u.phone || "-"}
                        </TableCell>
                      </TableRow>
                    ))
                  )}
                </TableBody>
              </Table>
            </div>
          </div>
        </div>

        <DialogFooter>
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={() => setOpen(false)}
            disabled={isImporting}
          >
            Batal
          </Button>
          <Button
            type="button"
            size="sm"
            onClick={handleImport}
            disabled={isImporting || parsedUsers.length === 0}
          >
            {isImporting ? (
              <>
                <Loader2 className="mr-2 h-3.5 w-3.5 animate-spin" />
                Mengimpor...
              </>
            ) : (
              `Impor ${parsedUsers.length} ${ROLE_TITLE[role]}`
            )}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
