# migration-checks

Rollback-only data-migration checks that need rows from before a migration, so
they cannot run in `supabase test db` (which sees only the final schema).

- `run-0050.sh`: applies `0001`..`0049` to a local Supabase container inside a
  transaction, runs `0050_starter_data.test.sql` (seeds Starter subscriptions,
  orders and requests, applies `0050`, asserts the result) and rolls back.

## Parent

[supabase](../README.md)
