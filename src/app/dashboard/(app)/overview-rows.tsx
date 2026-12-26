import type { ReactNode } from "react";
import { ElevatedCard } from "@merqo/ui";
import {
  Item,
  ItemActions,
  ItemContent,
  ItemDescription,
  ItemTitle,
} from "@merqo/ui/primitives";
import { CheckCircle2, ChevronRight, Circle } from "lucide-react";
import type { OverviewRow, SetupStep } from "@/lib/vendor-overview";

export function OverviewSection({
  title,
  className,
  children,
}: {
  title: string;
  className?: string;
  children: ReactNode;
}) {
  return (
    <ElevatedCard
      as="section"
      className={`rounded-xl px-5 pt-4 pb-2 ${className ?? ""}`}
    >
      <h2 className="font-display text-lg font-bold tracking-tight">{title}</h2>
      <ul className="divide-y">{children}</ul>
    </ElevatedCard>
  );
}

function Row({
  href,
  title,
  detail,
  action,
  icon,
  chevron = true,
}: {
  href: string | null;
  title: string;
  detail: string;
  action?: string;
  icon?: ReactNode;
  chevron?: boolean;
}) {
  const body = (
    <>
      {icon}
      <ItemContent className="min-w-0 gap-0">
        <ItemTitle>{title}</ItemTitle>
        <ItemDescription>{detail}</ItemDescription>
      </ItemContent>
      {href && (action || chevron) ? (
        <ItemActions>
          {action ? <span className="font-medium">{action}</span> : null}
          {chevron ? (
            <ChevronRight
              aria-hidden
              className="size-4 text-muted-foreground"
            />
          ) : null}
        </ItemActions>
      ) : null}
    </>
  );
  return (
    <li>
      <Item asChild className="min-h-11 flex-nowrap rounded-none px-0 py-3">
        {href ? (
          <a href={href} target="_blank" rel="noreferrer">
            {body}
          </a>
        ) : (
          <div>{body}</div>
        )}
      </Item>
    </li>
  );
}

export function LinkRow({ row }: { row: OverviewRow }) {
  return (
    <Row
      href={row.base ? `${row.base}${row.path}` : null}
      title={row.title}
      detail={row.detail}
      action={row.action}
    />
  );
}

const KIT_NAMES = { qkit: "QKit", paykit: "PayKit" };

export function StepRow({
  step,
  base,
}: {
  step: SetupStep;
  base: string | null;
}) {
  const Icon = step.done ? CheckCircle2 : Circle;
  return (
    <Row
      href={base ? `${base}${step.path}` : null}
      title={step.label}
      detail={step.done ? "Done" : `In ${KIT_NAMES[step.kit]}`}
      chevron={!step.done}
      icon={
        <Icon
          aria-hidden
          className={`size-5 shrink-0 ${step.done ? "text-success" : "text-muted-foreground"}`}
        />
      }
    />
  );
}
