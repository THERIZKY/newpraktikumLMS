"use client";

import * as React from "react";
import { useRouter } from "next/navigation";
import { Button } from "@/components/ui/button";
import { deleteSessionMaterialAction } from "@/server/actions/session.actions";
import { toast } from "sonner";
import { Trash2, Loader2 } from "lucide-react";

export function DeleteMaterialButton({
  materialId,
  materialTitle,
}: {
  materialId: string;
  materialTitle: string;
}) {
  const router = useRouter();
  const [isDeleting, setIsDeleting] = React.useState(false);

  const handleDelete = async () => {
    if (
      !window.confirm(
        `Hapus materi "${materialTitle}"? File akan dihapus dari Supabase Storage dan database.`
      )
    ) {
      return;
    }

    setIsDeleting(true);
    try {
      await deleteSessionMaterialAction(materialId);
      toast.success("Materi berhasil dihapus", {
        description: `"${materialTitle}" telah dihapus dari sesi dan storage.`,
      });
      router.refresh();
    } catch (err: unknown) {
      toast.error((err as Error).message || "Gagal menghapus materi");
    } finally {
      setIsDeleting(false);
    }
  };

  return (
    <Button
      type="button"
      size="iconSm"
      variant="ghost"
      disabled={isDeleting}
      onClick={handleDelete}
      title={`Hapus materi ${materialTitle}`}
      aria-label={`Hapus materi ${materialTitle}`}
      className="h-7 w-7 text-muted-foreground hover:text-destructive hover:bg-destructive/10"
    >
      {isDeleting ? (
        <Loader2 className="h-3.5 w-3.5 animate-spin" />
      ) : (
        <Trash2 className="h-3.5 w-3.5" />
      )}
    </Button>
  );
}
