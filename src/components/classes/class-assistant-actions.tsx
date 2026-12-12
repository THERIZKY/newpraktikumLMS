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
import { Label } from "@/components/ui/label";
import {
  assignAssistantAction,
  removeAssistantFromClassAction,
  replaceAssistantInClassAction,
} from "@/server/actions/session.actions";
import { toast } from "sonner";
import { Loader2, RefreshCw, UserMinus } from "lucide-react";

export function ClassAssistantActions({
  practicumClassId,
  assistantId,
  assistantName,
  availableAssistants,
}: {
  practicumClassId: string;
  assistantId: string;
  assistantName: string;
  availableAssistants: { id: string; fullName: string; nim?: string | null }[];
}) {
  const router = useRouter();
  const [isRemoving, setIsRemoving] = React.useState(false);
  const [replaceOpen, setReplaceOpen] = React.useState(false);
  const [newAssistantId, setNewAssistantId] = React.useState("");
  const [isReplacing, setIsReplacing] = React.useState(false);

  const handleRemove = async () => {
    if (
      !window.confirm(
        `Hapus ${assistantName} dari daftar asisten kelas ini? Anda dapat menugaskannya kembali kapan saja melalui Assign Asisten.`
      )
    ) {
      return;
    }

    setIsRemoving(true);
    try {
      await removeAssistantFromClassAction({ practicumClassId, assistantId });
      router.refresh();
      toast.success(`${assistantName} dihapus dari asisten kelas`, {
        description: "Hak presensi & penilaian untuk kelas ini telah dicabut.",
        action: {
          label: "Re-enroll",
          onClick: async () => {
            try {
              await assignAssistantAction({ practicumClassId, assistantId });
              toast.success(`${assistantName} ditugaskan kembali ke kelas`);
              router.refresh();
            } catch (err: unknown) {
              toast.error((err as Error).message || "Gagal menugaskan kembali asisten");
            }
          },
        },
      });
    } catch (err: unknown) {
      toast.error((err as Error).message || "Gagal menghapus asisten dari kelas");
    } finally {
      setIsRemoving(false);
    }
  };

  const handleReplace = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newAssistantId) {
      toast.error("Pilih asisten pengganti terlebih dahulu");
      return;
    }

    setIsReplacing(true);
    try {
      await replaceAssistantInClassAction({
        practicumClassId,
        currentAssistantId: assistantId,
        newAssistantId,
      });
      toast.success("Asisten kelas berhasil diganti");
      setReplaceOpen(false);
      setNewAssistantId("");
      router.refresh();
    } catch (err: unknown) {
      toast.error((err as Error).message || "Gagal mengganti asisten");
    } finally {
      setIsReplacing(false);
    }
  };

  return (
    <div className="flex items-center gap-1">
      <Dialog
        open={replaceOpen}
        onOpenChange={(open) => {
          setReplaceOpen(open);
          if (!open) setNewAssistantId("");
        }}
      >
        <DialogTrigger asChild>
          <Button
            type="button"
            size="iconSm"
            variant="ghost"
            disabled={isRemoving}
            aria-label={`Ganti asisten ${assistantName}`}
            title={`Ganti / re-enroll asisten pengganti untuk ${assistantName}`}
            className="text-muted-foreground hover:text-primary hover:bg-primary/10"
          >
            <RefreshCw className="h-3.5 w-3.5" />
          </Button>
        </DialogTrigger>
        <DialogContent>
          <form onSubmit={handleReplace}>
            <DialogHeader>
              <DialogTitle className="flex items-center gap-2">
                <RefreshCw className="h-4 w-4 text-primary" />
                Ganti Asisten Kelas
              </DialogTitle>
              <DialogDescription>
                Gantikan <span className="font-semibold text-foreground">{assistantName}</span>{" "}
                dengan asisten lain untuk kelas ini. {assistantName} akan kembali tersedia di daftar
                Assign Asisten.
              </DialogDescription>
            </DialogHeader>

            <div className="space-y-4 py-4 text-xs">
              {availableAssistants.length === 0 ? (
                <p className="rounded border border-dashed border-border p-3 text-muted-foreground">
                  Tidak ada asisten lain yang tersedia saat ini. Tambahkan akun Asisten baru di
                  menu Kelola Pengguna atau hapus asisten lain terlebih dahulu.
                </p>
              ) : (
                <div className="space-y-1.5">
                  <Label htmlFor={`replace-assistant-${assistantId}`}>Pilih Asisten Pengganti</Label>
                  <select
                    id={`replace-assistant-${assistantId}`}
                    value={newAssistantId}
                    onChange={(e) => setNewAssistantId(e.target.value)}
                    className="w-full rounded border border-border bg-background px-3 py-2 text-xs"
                    required
                  >
                    <option value="">Pilih Asisten...</option>
                    {availableAssistants.map((a) => (
                      <option key={a.id} value={a.id}>
                        {a.fullName} {a.nim ? `(${a.nim})` : ""}
                      </option>
                    ))}
                  </select>
                </div>
              )}
            </div>

            <DialogFooter>
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() => setReplaceOpen(false)}
                disabled={isReplacing}
              >
                Batal
              </Button>
              <Button
                type="submit"
                size="sm"
                disabled={isReplacing || availableAssistants.length === 0}
              >
                {isReplacing ? (
                  <>
                    <Loader2 className="mr-2 h-3.5 w-3.5 animate-spin" />
                    Mengganti...
                  </>
                ) : (
                  "Simpan Pengganti"
                )}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      <Button
        type="button"
        size="iconSm"
        variant="ghost"
        disabled={isRemoving}
        onClick={handleRemove}
        aria-label={`Hapus ${assistantName} dari kelas ini`}
        title={`Hapus ${assistantName} dari kelas ini`}
        className="text-muted-foreground hover:text-destructive hover:bg-destructive/10"
      >
        {isRemoving ? (
          <Loader2 className="h-3.5 w-3.5 animate-spin" />
        ) : (
          <UserMinus className="h-3.5 w-3.5" />
        )}
      </Button>
    </div>
  );
}
