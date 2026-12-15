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
import { updateSessionScheduleAction } from "@/server/actions/session.actions";
import {
  toDateInputValue,
  toTimeInputValue,
  validateSessionScheduleInput,
} from "@/lib/session-schedule";
import type { SessionStatus } from "@prisma/client";
import { toast } from "sonner";
import { CalendarClock, Loader2, Pencil } from "lucide-react";

export interface EditableSessionSchedule {
  id: string;
  sessionNumber: number;
  title: string;
  date: Date | string;
  startTime: string;
  endTime: string;
  status: SessionStatus;
}

export function EditSessionScheduleDialog({
  session,
  compact = false,
}: {
  session: EditableSessionSchedule;
  compact?: boolean;
}) {
  const router = useRouter();
  const [open, setOpen] = React.useState(false);
  const [title, setTitle] = React.useState(session.title);
  const [date, setDate] = React.useState(() => toDateInputValue(session.date));
  const [startTime, setStartTime] = React.useState(() => toTimeInputValue(session.startTime));
  const [endTime, setEndTime] = React.useState(() => toTimeInputValue(session.endTime));
  const [status, setStatus] = React.useState<SessionStatus>(session.status);
  const [isSaving, setIsSaving] = React.useState(false);

  const handleOpenChange = (nextOpen: boolean) => {
    setOpen(nextOpen);
    if (nextOpen) {
      setTitle(session.title);
      setDate(toDateInputValue(session.date));
      setStartTime(toTimeInputValue(session.startTime));
      setEndTime(toTimeInputValue(session.endTime));
      setStatus(session.status);
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const check = validateSessionScheduleInput({
      date,
      startTime,
      endTime,
      title,
    });
    if ("error" in check) {
      toast.error(check.error);
      return;
    }

    setIsSaving(true);
    try {
      await updateSessionScheduleAction({
        sessionId: session.id,
        date,
        startTime: check.startTime,
        endTime: check.endTime,
        title: check.title,
        status,
      });

      toast.success("Jadwal Sesi Berhasil Diperbarui", {
        description: `Sesi ${session.sessionNumber}: ${date} • ${check.startTime} - ${check.endTime}`,
      });
      setOpen(false);
      router.refresh();
    } catch (err: unknown) {
      toast.error((err as Error).message || "Gagal memperbarui jadwal sesi");
    } finally {
      setIsSaving(false);
    }
  };

  return (
    <Dialog open={open} onOpenChange={handleOpenChange}>
      <DialogTrigger asChild>
        {compact ? (
          <Button
            type="button"
            variant="ghost"
            size="iconSm"
            title={`Edit jadwal Sesi ${session.sessionNumber}`}
            aria-label={`Edit jadwal Sesi ${session.sessionNumber}`}
            className="h-7 w-7 text-muted-foreground hover:text-secondary hover:bg-secondary/10"
          >
            <Pencil className="h-3.5 w-3.5" />
          </Button>
        ) : (
          <Button
            type="button"
            variant="outline"
            size="sm"
            className="text-xs border-secondary/40 text-foreground hover:border-secondary hover:text-secondary"
          >
            <Pencil className="h-3.5 w-3.5 mr-1.5 text-secondary" />
            Edit Jadwal
          </Button>
        )}
      </DialogTrigger>
      <DialogContent className="max-w-md">
        <form onSubmit={handleSubmit}>
          <DialogHeader>
            <div className="flex items-center gap-2 mb-1">
              <Badge variant="outline" className="font-mono text-[10px] text-primary">
                SESI PERTEMUAN {session.sessionNumber}
              </Badge>
            </div>
            <DialogTitle className="flex items-center gap-2 text-base">
              <CalendarClock className="h-4 w-4 text-secondary" />
              Edit Jadwal Sesi Pertemuan
            </DialogTitle>
            <DialogDescription className="text-xs">
              Perbarui tanggal, jam pelaksanaan, topik, atau status pertemuan. Data presensi, modul materi, dan tugas sesi tetap terjaga.
            </DialogDescription>
          </DialogHeader>

          <div className="space-y-4 py-4 text-xs">
            <div className="space-y-1.5">
              <Label htmlFor={`session-title-${session.id}`}>Judul / Topik Pertemuan</Label>
              <Input
                id={`session-title-${session.id}`}
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                placeholder="Contoh: Pertemuan 1: Gerbang Logika Dasar"
                required
                className="bg-surface-low"
              />
            </div>

            <div className="space-y-1.5">
              <Label htmlFor={`session-date-${session.id}`}>Tanggal Pertemuan</Label>
              <Input
                id={`session-date-${session.id}`}
                type="date"
                value={date}
                onChange={(e) => setDate(e.target.value)}
                required
                className="font-mono bg-surface-low"
              />
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-1.5">
                <Label htmlFor={`session-start-${session.id}`}>Jam Mulai</Label>
                <Input
                  id={`session-start-${session.id}`}
                  type="time"
                  value={startTime}
                  onChange={(e) => setStartTime(e.target.value)}
                  required
                  className="font-mono bg-surface-low"
                />
              </div>

              <div className="space-y-1.5">
                <Label htmlFor={`session-end-${session.id}`}>Jam Selesai</Label>
                <Input
                  id={`session-end-${session.id}`}
                  type="time"
                  value={endTime}
                  onChange={(e) => setEndTime(e.target.value)}
                  required
                  className="font-mono bg-surface-low"
                />
              </div>
            </div>

            <div className="space-y-1.5">
              <Label htmlFor={`session-status-${session.id}`}>Status Sesi</Label>
              <select
                id={`session-status-${session.id}`}
                value={status}
                onChange={(e) => setStatus(e.target.value as SessionStatus)}
                className="w-full h-9 rounded border border-border bg-surface-low px-3 py-1.5 text-xs font-mono text-foreground focus:border-primary focus:outline-none"
              >
                <option value="SCHEDULED">SCHEDULED — Terjadwal</option>
                <option value="IN_PROGRESS">IN_PROGRESS — Sedang Berlangsung</option>
                <option value="COMPLETED">COMPLETED — Selesai</option>
                <option value="CANCELLED">CANCELLED — Dibatalkan</option>
              </select>
            </div>
          </div>

          <DialogFooter className="pt-2 border-t border-border/60">
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() => setOpen(false)}
              disabled={isSaving}
            >
              Batal
            </Button>
            <Button type="submit" size="sm" disabled={isSaving}>
              {isSaving ? (
                <>
                  <Loader2 className="mr-1.5 h-3.5 w-3.5 animate-spin" />
                  Menyimpan...
                </>
              ) : (
                "Simpan Jadwal"
              )}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
