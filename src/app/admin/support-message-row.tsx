import type { OpenSupportMessage } from "@/lib/support";
import { ResolveSupportMessageButton } from "./resolve-support-message-button";

/**
 * What an open support message says, with its resolve button. `kit_slug`
 * null means a hub-level message, shown as "Merqo"; `category` is free text
 * because each kit writes its own vocabulary through the shared RPC.
 * Phrasing content only: the overview puts it inside a paragraph.
 */
export function SupportMessageRow({
  message,
}: {
  message: OpenSupportMessage;
}) {
  return (
    <>
      <span className="block wrap-anywhere">
        <span className="font-mono text-xs uppercase tracking-wide">
          {message.kit_slug ?? "Merqo"}
        </span>{" "}
        · {message.category}, {message.body}
      </span>
      <span className="mt-2 block [&>button]:h-11 [&>button]:px-4">
        <ResolveSupportMessageButton id={message.id} />
      </span>
    </>
  );
}
