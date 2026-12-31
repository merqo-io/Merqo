"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { VendorTelegramSection } from "@merqo/ui";
import { Button } from "@merqo/ui/primitives";
import {
  mintVendorTelegramConnectToken,
  disconnectVendorTelegram,
  sendVendorTelegramTest,
} from "./vendor-telegram-actions";

const TEST_RESULTS = {
  sent: "Test message sent. Check Telegram.",
  not_linked: "Telegram is not connected, so no test message was sent.",
  rejected:
    "Could not confirm the test message was sent. Check Telegram. If you blocked the bot, unblock it, or disconnect and connect again.",
  failed:
    "Could not confirm the test message was sent. Check Telegram before trying again.",
} as const;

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
  const [testing, startTest] = useTransition();
  const [testResult, setTestResult] = useState<string | null>(null);

  function sendTest() {
    setTestResult(null);
    startTest(async () => {
      try {
        const res = await sendVendorTelegramTest();
        setTestResult(res.success ? TEST_RESULTS[res.result] : res.error);
        // The card still says Connected, so the status needs reading again.
        if (res.success && res.result === "not_linked") router.refresh();
      } catch {
        setTestResult(TEST_RESULTS.failed);
      }
    });
  }

  const state = connected
    ? {
        connected: true as const,
        disconnectConsequence:
          "You stop getting alerts about your shop on Telegram. You can connect again later.",
        onDisconnect: async () => {
          const res = await disconnectVendorTelegram();
          if (!res.success) throw new Error(res.error);
          setTestResult(null);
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
          setTestResult(null);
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
      actions={
        <Button
          type="button"
          variant="outline"
          disabled={testing}
          onClick={sendTest}
        >
          {testing ? "Sending…" : "Send test"}
        </Button>
      }
    >
      {(connected || testResult) && (
        <p role="status" className="text-sm empty:sr-only">
          {testResult}
        </p>
      )}
    </VendorTelegramSection>
  );
}
