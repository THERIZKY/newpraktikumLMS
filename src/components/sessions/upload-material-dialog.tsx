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
import {
  formatFileSize,
  MATERIAL_ACCEPT_ATTR,
  MATERIAL_MAX_FILE_SIZE_MB,
  validateMaterialFile,
} from "@/lib/materials";
import { toast } from "sonner";
import { Upload, FileText, Loader2, AlertCircle, X } from "lucide-react";

function deriveTitleFromFileName(fileName: string): string {
  return fileName
    .replace(/\.tar\.gz$/i, "")
    .replace(/\.[^.]+$/, "")
    .replace(/[_-]+/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

export function UploadMaterialDialog({
  sessionId,
}: {
  sessionId: string;
}) {
  const router = useRouter();
  const [open, setOpen] = React.useState(false);
  const [title, setTitle] = React.useState("");
  const [file, setFile] = React.useState<File | null>(null);
  const [errorMsg, setErrorMsg] = React.useState<string | null>(null);
  const [isLoading, setIsLoading] = React.useState(false);
  const fileInputRef = React.useRef<HTMLInputElement>(null);

  const resetForm = () => {
    setTitle("");
    setFile(null);
    setErrorMsg(null);
    if (fileInputRef.current) {
      fileInputRef.current.value = "";
    }
  };

  const handleOpenChange = (nextOpen: boolean) => {
    setOpen(nextOpen);
    if (!nextOpen && !isLoading) {
      resetForm();
    }
  };

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    setErrorMsg(null);
    const selected = e.target.files?.[0];
    if (!selected) {
      setFile(null);
      return;
    }

    const check = validateMaterialFile({
      name: selected.name,
      size: selected.size,
    });
    if ("error" in check) {
      setErrorMsg(check.error);
      toast.error(check.error);
      if (fileInputRef.current) {
        fileInputRef.current.value = "";
      }
      setFile(null);
      return;
    }

    setFile(selected);
    if (!title.trim()) {
      setTitle(deriveTitleFromFileName(selected.name));
    }
  };

  const handleClearFile = () => {
    setFile(null);
    setErrorMsg(null);
    if (fileInputRef.current) {
      fileInputRef.current.value = "";
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);

    const trimmedTitle = title.trim();
    if (!trimmedTitle) {
      const msg = "Judul materi / modul wajib diisi.";
      setErrorMsg(msg);
      toast.error(msg);
      return;
    }
    if (!file) {
      const msg = "Pilih berkas materi terlebih dahulu.";
      setErrorMsg(msg);
      toast.error(msg);
      return;
    }

    const check = validateMaterialFile({ name: file.name, size: file.size });
    if ("error" in check) {
      setErrorMsg(check.error);
      toast.error(check.error);
      return;
    }

    setIsLoading(true);
    try {
      const formData = new FormData();
      formData.append("file", file);
      formData.append("sessionId", sessionId);
      formData.append("title", trimmedTitle);

      const res = await fetch("/api/materials/upload", {
        method: "POST",
        body: formData,
      });

      const json = await res.json().catch(() => ({}));
      if (!res.ok) {
        throw new Error(json.error || "Gagal mengunggah materi ke storage.");
      }

      toast.success("Materi Berhasil Diunggah", {
        description: `Modul "${trimmedTitle}" (${formatFileSize(file.size)}) telah tersimpan di Supabase Storage.`,
      });
      resetForm();
      setOpen(false);
      router.refresh();
    } catch (err: unknown) {
      const msg = (err as Error).message || "Gagal mengunggah materi";
      setErrorMsg(msg);
      toast.error(msg);
    } finally {
      setIsLoading(false);
    }
  };

  return (
    <Dialog open={open} onOpenChange={handleOpenChange}>
      <DialogTrigger asChild>
        <Button size="sm" className="text-xs">
          <Upload className="h-3.5 w-3.5 mr-1" />
          Unggah Modul / Materi
        </Button>
      </DialogTrigger>
      <DialogContent className="max-w-md">
        <form onSubmit={handleSubmit}>
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2 text-base">
              <FileText className="h-4 w-4 text-primary" />
              Unggah Modul Sesi Pertemuan
            </DialogTitle>
            <DialogDescription className="text-xs">
              Unggah file pedoman praktikum, slide presentasi, gambar, atau starter code ke Supabase Storage.
            </DialogDescription>
          </DialogHeader>

          <div className="space-y-4 py-4 text-xs">
            <div className="space-y-1.5">
              <div className="flex items-center justify-between">
                <Label htmlFor={`mat-file-${sessionId}`}>Pilih Berkas Materi</Label>
                <span className="text-[10px] text-muted-foreground font-mono">
                  Maksimal: {MATERIAL_MAX_FILE_SIZE_MB} MB
                </span>
              </div>
              <Input
                id={`mat-file-${sessionId}`}
                ref={fileInputRef}
                type="file"
                accept={MATERIAL_ACCEPT_ATTR}
                onChange={handleFileChange}
                disabled={isLoading}
                required
                className="text-xs bg-surface-low cursor-pointer file:cursor-pointer file:text-xs file:font-semibold file:text-primary"
              />
              {file && (
                <div className="flex items-center justify-between gap-2 p-2 rounded bg-surface-low border border-border text-[11px] font-mono">
                  <span className="truncate text-foreground">{file.name}</span>
                  <div className="flex items-center gap-2 shrink-0">
                    <span className="text-secondary">{formatFileSize(file.size)}</span>
                    <button
                      type="button"
                      onClick={handleClearFile}
                      disabled={isLoading}
                      aria-label="Hapus file terpilih"
                      className="text-muted-foreground hover:text-destructive"
                    >
                      <X className="h-3.5 w-3.5" />
                    </button>
                  </div>
                </div>
              )}
              <p className="text-[11px] text-muted-foreground">
                Format didukung: PDF, DOCX, PPTX, XLSX, ZIP/RAR/7Z, IPYNB, TXT/MD, PNG/JPG/WEBP.
              </p>
            </div>

            <div className="space-y-1.5">
              <Label htmlFor={`mat-title-${sessionId}`}>Judul Materi / Modul</Label>
              <Input
                id={`mat-title-${sessionId}`}
                placeholder="Contoh: Modul 01: Pengenalan Gerbang Logika"
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                disabled={isLoading}
                maxLength={255}
                required
                className="bg-surface-low"
              />
            </div>

            {errorMsg && (
              <div className="flex items-start gap-2 p-2.5 rounded-lg border border-destructive/40 bg-destructive/10 text-destructive text-[11px]">
                <AlertCircle className="h-3.5 w-3.5 shrink-0 mt-0.5" />
                <span>{errorMsg}</span>
              </div>
            )}
          </div>

          <DialogFooter className="pt-2 border-t border-border/60">
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() => handleOpenChange(false)}
              disabled={isLoading}
            >
              Batal
            </Button>
            <Button type="submit" size="sm" disabled={isLoading || !file}>
              {isLoading ? (
                <>
                  <Loader2 className="mr-2 h-3.5 w-3.5 animate-spin" />
                  Mengunggah...
                </>
              ) : (
                "Unggah Materi"
              )}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
