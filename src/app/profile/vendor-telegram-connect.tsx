"use client";

import { useTransition } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { VendorTelegramSection } from "@merqo/ui";
import {
  mintVendorTelegramConnectToken,
  disconnectVendorTelegram,
} from "./vendor-telegram-actions";

interface Props {
  connected: boolean;
}

// Name only: server error messages can carry user data, so they never reach the console.
function errorTag(err: unknown): string {
  return err instanceof Error ? err.name : "unknown";
}

export function VendorTelegramConnect({ connected }: Props) {
  const router = useRouter();
  const [checking, startCheck] = useTransition();

  const state = connected
    ? {
        connected: true as const,
        disconnectConsequence:
          "You stop getting alerts about your shop on Telegram. You can connect again later.",
        onDisconnect: async () => {
          const res = await disconnectVendorTelegram();
          if (!res.success) throw new Error(res.error);
          router.refresh();
        },
        onError: (err: unknown) => {
          console.error("telegram disconnect failed", errorTag(err));
          toast.error("Could not disconnect Telegram. Try again.");
        },
      }
    : {
        connected: false as const,
        onConnect: async () => {
          const res = await mintVendorTelegramConnectToken();
          if (!res.success) throw new Error(res.error);
          return { deepLink: res.deepLink, qrSvgMarkup: res.qrSvgMarkup };
        },
        onError: (err: unknown) => {
          console.error("telegram link failed", errorTag(err));
          toast.error("Could not create a Telegram link. Try again.");
        },
      };

  return (
    <VendorTelegramSection
      {...state}
      checking={checking}
      onCheckConnection={() => startCheck(() => router.refresh())}
    />
  );
}
