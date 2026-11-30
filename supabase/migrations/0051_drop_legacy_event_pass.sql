-- Event Pass is a flat price for up to a few days, so the per-cup shape is
-- removed. Apply in the Supabase SQL Editor right after the matching merqo
-- deploy: the rename breaks any code still reading plans.min_cents.
begin;

alter table merqo.plans drop constraint if exists plans_event_pass_terms;
alter table merqo.plans drop constraint if exists plans_event_pass_flat;
alter table merqo.plans drop constraint if exists plans_per_cup_cents_check;

alter table merqo.plans drop column if exists per_cup_cents;
alter table merqo.plans drop column if exists cap_cents;

do $$
begin
  if exists (
    select 1 from information_schema.columns
    where table_schema = 'merqo' and table_name = 'plans' and column_name = 'min_cents'
  ) then
    alter table merqo.plans rename column min_cents to price_cents;
  end if;
end $$;

do $$
begin
  if exists (
    select 1 from pg_constraint
    where conrelid = 'merqo.plans'::regclass and conname = 'plans_min_cents_check'
  ) then
    alter table merqo.plans rename constraint plans_min_cents_check to plans_price_cents_check;
  end if;
end $$;

alter table merqo.plans drop constraint if exists plans_event_pass_terms;
alter table merqo.plans add constraint plans_event_pass_terms check (
  (kind = 'event_pass' and price_cents is not null and duration_days is not null)
  or (kind <> 'event_pass' and price_cents is null and duration_days is null)
);

commit;
