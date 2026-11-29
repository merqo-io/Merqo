"use client";

import { Timestamp } from "@merqo/ui";

/** Server pages import this instead of `Timestamp` from `@merqo/ui`: the
 *  package's server entry reaches the hook-using relative renderer through a
 *  chunk without the client directive, which throws during server render. */
export function RelativeTime(props: Parameters<typeof Timestamp>[0]) {
  return <Timestamp {...props} />;
}
