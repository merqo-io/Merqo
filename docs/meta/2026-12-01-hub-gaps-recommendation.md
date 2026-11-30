# Hub gaps: research and recommendation (2026-12-01)

Gap evidence lives in [2026-11-30-competitor-gaps.md](2026-11-30-competitor-gaps.md) (hub gaps plus the 2026-12-01 additions). This doc does not repeat it. It turns the gaps into a recommendation for the decisions only the owner can make.

The kit freeze and "sell before build" are in force, and there are no pilot vendors as of 2026-12-01. Nothing here schedules work. Raise an item only when a paying vendor asks.

## 1. Summary

| Question                                     | Recommendation                                                                                          |
| -------------------------------------------- | ------------------------------------------------------------------------------------------------------- |
| Is there a buildable hub code gap?           | No. The gaps sit in shopkit and reachkit, which have no repo.                                           |
| Build shopkit now?                           | No. Wait for a paying vendor to ask. If one does, host preorder slots and discount codes in qkit first. |
| Build reachkit now?                          | No. A shared customer record and a WhatsApp cost model come first.                                      |
| Does the kit split cost onboarding?          | Possibly, but there is no direct evidence either way. Reduce it with framing, not a merge.              |
| Are kit statuses in `src/lib/kits.ts` right? | Yes. Leave unchanged.                                                                                   |

## 2. Kit status

`src/lib/kits.ts` marks qkit "piloting" and loopkit, paykit, stockkit and printkit "in-build". This is a deliberate readiness ladder (PR #108 "honest readiness ladder", PR #229 "drop unproven claims") and `AGENTS.md` agrees.

The local `PRODUCT.md` (gitignored, not in the repo) calls loopkit, paykit and stockkit "live". That is stale.

Conclusion: `kits.ts` is correct and unchanged. For the owner:

- Fix the local `PRODUCT.md` to match.
- Decide whether qkit stays "Piloting". It ran one real event on 2026-09-09, but there are no pilot vendors now.

## 3. One dashboard versus kit split

### Evidence

- Dinggo, Tabao Us, Take.app, Cococart and Rewardly each present one product and one price. Rewardly bundles QR ordering, queue display, loyalty and pre-order. Hawker POS bundles POS, customer display, self-ordering and a soundbox. A visitor compares one box against Merqo's several.
- Merqo already has one shared account across kits, a self-serve start, published pricing and a S$14 event pass. Rewardly is quote-priced, so it has no self-serve start.
- The tradeoff was first logged in `2026-07-27-competitor-scan-tabaous-dinggo.md` (Merqo Business folder, outside this repo).
- General SaaS research does not settle it. A search on 2026-12-01 found onboarding benchmarks but no study that compares bundled suites with modular products on time to value. The sources do support that faster time to value and early activation predict retention:
  - [SaaS Onboarding Benchmarks 2026 (Userflow)](https://www.userflow.com/blog/saas-onboarding-benchmarks-2026)
  - [Integrations and Time to Value in SaaS Onboarding (Albato)](https://albato.com/blog/publications/embedded-time-to-value-onboarding-saas)
- A practitioner post argues bundled pricing hides standalone demand for each product: [Suite Versus Standalone Packaging (SaasDash)](https://saasdash.ai/blog/suite-versus-standalone-packaging-decision). It is an opinion piece, not a study.

Read: the split is a risk for a first-time hawker who must pick a kit before seeing value. It is a strength for learning which kit vendors want. There is no Merqo data yet, because there are no vendors.

### Cheap ways to reduce the cost

Each is a suggestion and needs no new product or merged kit.

1. Bundle framing on the landing page: one headline price ("Free, or S$14 for an event") above the kit list, with kits shown as parts of one stall setup.
2. A single "start here" path for event carts: one button that creates the account and opens qkit, with loopkit and paykit offered after the first order.
3. One price table for all kits, so a visitor sees one price, not several.
4. Order the kit list by readiness (qkit first), so the "piloting" kit is the obvious start.
5. Measure first: once vendors exist, log which kit each signup opens first and where they stop. This is the missing evidence.

## 4. shopkit scope

shopkit is waitlist only, with no repo. Sizes: S is days, M is weeks, L is a quarter or more. They are rough estimates, not from a code review.

| Gap                                | Rival evidence                                                                                          | Size | Could live in                         | Order |
| ---------------------------------- | ------------------------------------------------------------------------------------------------------- | ---- | ------------------------------------- | ----- |
| Discount codes                     | Dinggo, Take.app (free plan), Cococart                                                                  | S    | qkit (shared)                         | 1     |
| Minimum order quantity             | Tabao Us                                                                                                | S    | qkit (shared)                         | 2     |
| Preorder pickup slots and capacity | Dinggo, Take.app, Cococart (15/30/60 min, per-slot and per-day limits)                                  | M    | qkit preorders                        | 3     |
| Always-on store link               | Dinggo, Tabao Us, Take.app, Cococart                                                                    | M    | qkit booth page kept live, or shopkit | 4     |
| Reviews and FAQ on store page      | Tabao Us                                                                                                | S    | Store page, after the link exists     | 5     |
| Custom domain                      | Take.app (paid)                                                                                         | M    | shopkit, paid tier                    | 6     |
| Delivery                           | Take.app (Lalamove, Ninja Van, Uber Direct), Cococart (Lalamove), Dinggo                                | L    | shopkit only                          | Last  |
| Entry price                        | Dinggo free (50 orders a month), Take.app free (50 orders per rolling 30 days), Tabao Us S$9.90 a month | None | Pricing decision                      | Owner |

Notes:

- Items 1 to 3 fit the event-cart segment, which comes first, and sit in a kit that exists. They need no new repo.
- The always-on link is the real shopkit trigger. Rivals sell the link, and Merqo's strength is the event booth, so it matters mostly for hawkers.
- Delivery needs courier integrations and support. It is the largest build and the least tied to event carts.
- Merqo Free is 1 booth and 6 items with no order cap. Rivals cap orders. A cap is a pricing choice, not a build gap, and the uncapped free tier is itself a selling point.

Recommendation: build nothing. If a paying vendor asks for slots or codes, do it in qkit. Open shopkit only when vendors ask for a store link or delivery.

## 5. reachkit scope

reachkit is planned, with no repo.

| Gap                                  | Rival evidence                                                                                        | Size | Could live in               | Order |
| ------------------------------------ | ----------------------------------------------------------------------------------------------------- | ---- | --------------------------- | ----- |
| Customer profiles                    | Dinggo (Plus), Take.app (tags, Business)                                                              | M    | A shared customer table     | 1     |
| Broadcasts                           | Take.app (Business)                                                                                   | M    | reachkit                    | 2     |
| WhatsApp or email marketing          | Tabao Us (WhatsApp S$0.11 a message), Cococart (email S$24, CRM S$24), Take.app (WhatsApp broadcasts) | M    | reachkit, with a cost model | 3     |
| Winback or abandoned-cart automation | Take.app (winback workflow, Business)                                                                 | L    | reachkit                    | 4     |

Notes:

- WhatsApp costs per message (Tabao Us charges S$0.11). A flat Pro price of S$19.90 a month cannot cover unlimited broadcasts. Options: pass the cost through as credits, or start with email only.
- loopkit already holds the customers who joined a stamp card, and qkit already collects a phone number at order time for pickup notifications. `2026-07-28-cross-kit-integration-and-retention-research.md` (Merqo Business folder) names a shared customer table keyed by phone as the highest-leverage integration gap. It is not started and touches qkit, loopkit and reachkit schemas and RLS.
- So the first reachkit step is not a new product. It is a shared customer record that loopkit and qkit both write. Profiles and broadcasts read from it.
- Consent matters before any broadcast (PDPA and DNC are on the roadmap). Do not send marketing without recorded consent.

Recommendation: build nothing yet. If vendors ask for repeat-customer tools, scope the shared customer table first.

## 6. What needs the owner

1. Confirm that neither shopkit nor reachkit is built before a paying vendor asks.
2. Pick the landing page changes from section 3 (framing, "start here" path, one price table), if any.
3. Fix the local `PRODUCT.md` so loopkit, paykit and stockkit are not "live".
4. Decide whether qkit stays "Piloting" with no pilot vendors now.
5. Decide whether the free tier gets an order cap (rivals use 50 a month) or stays uncapped.
6. If a vendor asks for repeat-customer tools, decide the WhatsApp cost model (credits, email first, or pass-through).
7. Decide whether the shared customer table gets its own brainstorm once the first vendors pay.

## Unverified

- Rival features and prices come from the 2026-11-30 and 2026-12-01 scans of their own sites. They were not rechecked here.
- No study was found that compares bundled and modular onboarding directly.
- Build sizes are estimates.
