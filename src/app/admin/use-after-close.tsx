"use client";
import { useEffect, useRef, type ReactNode } from "react";

function UnmountSignal({ onUnmount }: { onUnmount: () => void }) {
  const latest = useRef(onUnmount);
  useEffect(() => {
    latest.current = onUnmount;
  });
  useEffect(() => () => latest.current(), []);
  return null;
}

/**
 * Holds a form's clean-up after a successful action until its
 * `AdminActionDialog` has left the page. A form emptied sooner disables the
 * dialog while it is still closing, which then says the action that just worked
 * is no longer available. The dialog reports no close, so this watches its
 * description unmount, which happens after the exit animation.
 */
export function useAfterClose(cleanUp: () => void) {
  const done = useRef(false);
  return {
    /** Wrap the dialog's description in this. */
    wrap: (description: ReactNode) => (
      <>
        {description}
        <UnmountSignal
          onUnmount={() => {
            if (!done.current) return;
            done.current = false;
            cleanUp();
          }}
        />
      </>
    ),
    /** Call once the action has succeeded. */
    succeed: () => {
      done.current = true;
    },
    /**
     * True from success until the dialog is gone. Its confirm button can still
     * be pressed while it closes, so the action must not run again.
     */
    hasSucceeded: () => done.current,
  };
}
