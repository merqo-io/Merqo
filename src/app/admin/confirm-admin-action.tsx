"use client";

import type { ReactNode } from "react";
import { toast } from "sonner";
import { ConfirmDialog } from "@merqo/ui";

type Result = { success: true } | { success: false; error: string };
interface Props {
  trigger: ReactNode;
  title: ReactNode;
  description: ReactNode;
  action: () => Promise<Result>;
  successMessage: string;
  confirmLabel: string;
  pendingLabel: string;
  /** Paints the confirm button red; turn off for actions that lose nothing. */
  destructive?: boolean;
  consequence?: ReactNode;
  body?: ReactNode;
  open?: boolean;
  onOpenChange?: (open: boolean) => void;
}

/**
 * Adapts the admin server actions' `{ success, error }` result to
 * `ConfirmDialog`, which signals failure by throwing and leaves the success
 * toast to the caller. Kept so the six call sites don't each repeat that glue.
 */
export function ConfirmAdminAction({
  trigger,
  title,
  description,
  action,
  successMessage,
  confirmLabel,
  pendingLabel,
  destructive = true,
  consequence,
  body,
  open,
  onOpenChange,
}: Props) {
  async function onConfirm() {
    const result = await action();
    if (!result.success) throw new Error(result.error);
    toast.success(successMessage);
  }
  return (
    <ConfirmDialog
      trigger={trigger}
      title={title}
      description={description}
      confirmLabel={confirmLabel}
      pendingLabel={pendingLabel}
      variant={destructive ? "destructive" : "default"}
      consequence={consequence}
      body={body}
      open={open}
      onOpenChange={onOpenChange}
      onConfirm={onConfirm}
    />
  );
}
