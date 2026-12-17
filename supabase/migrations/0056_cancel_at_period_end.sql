-- A chosen cancel keeps the plan to current_period_end, so the row stays
-- 'active' (every status reader, incl. trials_due_reminder, keeps working) and
-- only this flag tells the app not to grant past the paid period.
alter table merqo.subscriptions
  add column if not exists cancel_at_period_end boolean not null default false;
