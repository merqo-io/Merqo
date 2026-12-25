import { use } from "react";
import { ListSkeleton, PageHeader, sgDayKey } from "@merqo/ui";
import { Skeleton } from "@merqo/ui/primitives";
import type { KitTile } from "@/lib/vendor";
import type { VendorMetricsResult } from "@/lib/vendor-metrics-client";
import {
  buildComingUp,
  buildHeadline,
  buildTodo,
  readSalesAnswers,
} from "@/lib/vendor-overview";
import { LinkRow, OverviewSection, StepRow } from "./overview-rows";
import { TryAgainButton } from "./try-again-button";

type Results = Promise<ReadonlyMap<string, VendorMetricsResult>>;

export function OverviewHeadline({
  active,
  results,
}: {
  active: KitTile[];
  results: Results;
}) {
  const headline = buildHeadline(
    readSalesAnswers(
      active.map((t) => t.slug),
      use(results),
    ),
  );
  return (
    <PageHeader
      title={headline.kind === "none" ? "Overview" : headline.title}
      description={"detail" in headline ? headline.detail : undefined}
      className="mb-0 text-balance"
    />
  );
}

export function HeadlineSkeleton() {
  return (
    <div role="status" aria-busy="true">
      <span className="sr-only">Loading</span>
      <Skeleton className="h-9 w-3/4 max-w-full" />
      <Skeleton className="mt-3 h-5 w-1/2" />
    </div>
  );
}

export function OverviewLists({
  active,
  pending,
  needsSetup,
  results,
  now,
}: {
  active: KitTile[];
  pending: KitTile[];
  needsSetup: KitTile[];
  results: Results;
  now: number;
}) {
  const byKit = use(results);
  const answers = readSalesAnswers(
    active.map((t) => t.slug),
    byKit,
  );
  const headline = buildHeadline(answers);
  const baseOf = (slug: string) =>
    active.find((t) => t.slug === slug)?.href ?? null;
  const todo = buildTodo({
    answers,
    results: byKit,
    active,
    pending,
    needsSetup,
    today: sgDayKey(now),
  });
  const comingUp = buildComingUp(answers, baseOf("paykit"));
  const retry = answers.missing.length > 0;
  if (
    headline.kind !== "setup" &&
    todo.length === 0 &&
    comingUp.length === 0 &&
    !retry
  )
    return null;

  return (
    <div className="mt-6 flex flex-col gap-5">
      {headline.kind === "setup" && (
        <OverviewSection title="Set up">
          {headline.steps.map((step) => (
            <StepRow key={step.label} step={step} base={baseOf(step.kit)} />
          ))}
        </OverviewSection>
      )}
      {(todo.length > 0 || comingUp.length > 0) && (
        <div className="flex flex-wrap items-start gap-5">
          {todo.length > 0 && (
            <OverviewSection title="To do" className="min-w-0 flex-[3_1_20rem]">
              {todo.map((row) => (
                <LinkRow key={row.key} row={row} />
              ))}
            </OverviewSection>
          )}
          {comingUp.length > 0 && (
            <OverviewSection
              title="Coming up"
              className="min-w-0 flex-[2_1_17rem]"
            >
              {comingUp.map((row) => (
                <LinkRow key={row.key} row={row} />
              ))}
            </OverviewSection>
          )}
        </div>
      )}
      {retry && <TryAgainButton />}
    </div>
  );
}

export function ListsSkeleton() {
  return <ListSkeleton className="mt-6" rows={3} />;
}
