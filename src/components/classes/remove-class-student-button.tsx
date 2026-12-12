"use client";

import * as React from "react";
import { useRouter } from "next/navigation";
import { Button } from "@/components/ui/button";
import { removeStudentFromClassAction } from "@/server/actions/session.actions";
import { toast } from "sonner";
import { UserMinus, Loader2 } from "lucide-react";

export function RemoveClassStudentButton({
  practicumClassId,
  studentId,
  studentName,
}: {
  practicumClassId: string;
  studentId: string;
  studentName: string;
}) {
  const router = useRouter();
  const [isRemoving, setIsRemoving] = React.useState(false);

  const handleRemove = async () => {
    if (
      !window.confirm(
        `Keluarkan ${studentName} dari kelas shift ini? (Mahasiswa tetap terdaftar di Peserta Praktikum dan dapat dipindahkan ke shift lain.)`
      )
    ) {
      return;
    }
    setIsRemoving(true);
    try {
      await removeStudentFromClassAction({ practicumClassId, studentId });
      toast.success(`${studentName} dikeluarkan dari kelas shift`);
      router.refresh();
    } catch (err: unknown) {
      toast.error((err as Error).message || "Gagal mengeluarkan dari kelas");
    } finally {
      setIsRemoving(false);
    }
  };

  return (
    <Button
      type="button"
      size="iconSm"
      variant="ghost"
      disabled={isRemoving}
      onClick={handleRemove}
      title={`Keluarkan ${studentName} dari shift ini`}
      className="text-muted-foreground hover:text-destructive hover:bg-destructive/10"
    >
      {isRemoving ? (
        <Loader2 className="h-3.5 w-3.5 animate-spin" />
      ) : (
        <UserMinus className="h-3.5 w-3.5" />
      )}
    </Button>
  );
}
