# security

Security records for merqo.

## Contents

- `2026-10-24-data-inventory.md` — personal-data columns, who reads them, retention and a proposed drop list. Nothing is dropped until the owner approves it.
- `incident-response.md` - runbook for detecting, containing and reporting an incident, with PDPA breach notification steps, secret rotation, restore from the database backups, contacts and a log template. Its health checks point at `/admin/products`.
- `subprocessors.md` - third parties that process personal data, with purpose, data categories, region and DPA status. Its GitHub entry covers the encrypted database backups that the privacy policy (version 2026-12-27) discloses.
- `dnc.md` - Do Not Call statement and the policy requirement before any marketing call or SMS.

The data inventory lists `marketing_consents` (general-updates opt-in from `/waitlist`, kept as consent evidence, withdrawal recorded in `withdrawn_at`).
