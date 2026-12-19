# waitlist

## Purpose

Public waitlist page for the kits in early access.

## Contents

- `page.tsx` — `WaitlistPage`: reads `?kit=` (Zod-validated against the early-access kit slugs, leaving the select empty when missing or invalid) and renders the founding merchant offer block (free pilot, offer conditional on paid plans being introduced, first 20 founding merchants, every kit released in year one, setup done for them, price does not rise, no price figures, no payment taken, not-registered disclosure) and, when readable, a live "X of 20 founder spots left" line ("Founder spots are full" at zero, nothing if the count cannot be read) from `getFounderSpotsLeft()` above `WaitlistForm` inside the landing `Nav`/`Footer`.
- `page.test.tsx` — covers the preselect, the empty fallback, the offer block copy and the spots counter states.
- The page passes `await getLandingNavUser(user)` to `Nav`, so a signed-in visitor sees the account menu, labelled with the stall name, with Sign out.

## Connectivity

Submits through `../actions/waitlist.ts`. Kit landings link here with `/waitlist?kit=loopkit`.

The form has a separate, unticked general-updates checkbox, stored only when ticked (see `marketing_consents`).

## Parent

[app](../README.md)

The kit select includes PrintKit, since it is an early-access kit. The consent line under the email field reads "We may email you about this kit."; `page.test.tsx` asserts that wording. The kit select is the `@merqo/ui` Radix `Select`, so the tests read the picked slug and options from its hidden native `select[name=slug]`, and the opt-in is a Radix `Checkbox` (`aria-checked`).

The page title and intro are the shared `PageHeader`.

The founding-offer paragraph says to try Pro free for 30 days, that Free stays free, that the first 20 founders get a locked-for-life price for a limited time, and that nothing is due today.
