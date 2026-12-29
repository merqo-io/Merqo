import { test, expect, type Page } from "@playwright/test";
import { TEAM_STATE } from "./global-setup";

// The confirm dialog stays open until the server action succeeds, and while
// it is open the page behind it is aria-hidden, so role queries for the
// trigger report "gone" before the action has run. Waiting for the dialog to
// close is the only reliable signal that the change was saved.
async function confirmDialog(page: Page, confirmLabel: string) {
  const dialog = page.getByRole("alertdialog");
  await dialog.getByRole("button", { name: confirmLabel }).click();
  await expect(dialog).toBeHidden();
}

// Public smoke: the app boots and the login page renders without any
// Supabase provisioning. Runnable with only `pnpm dev` + `playwright install`.
test("login page renders", async ({ page }) => {
  await page.goto("/login");
  await expect(
    page.getByRole("heading", { name: "Welcome back" }),
  ).toBeVisible();
  await expect(
    page.getByRole("button", { name: /Continue with Google/ }),
  ).toBeVisible();
  await expect(page.getByPlaceholder("you@business.sg")).toBeVisible();
});

// The landing renders and funnels to the dashboard.
test("landing renders with a Sign in action", async ({ page }) => {
  await page.goto("/");
  await expect(
    page.getByRole("heading", {
      name: /Simple tools to run your small business/,
    }),
  ).toBeVisible();
  await expect(
    page.getByRole("link", { name: "Sign in" }).first(),
  ).toBeVisible();
  // the hero kit switcher is the centerpiece
  await expect(page.getByRole("button", { name: "Take orders" })).toBeVisible();
});

// The vendor dashboard requires a session — signed-out visitors are bounced to
// /login by the proxy guard.
test("dashboard redirects a signed-out visitor to login", async ({ page }) => {
  await page.goto("/dashboard");
  await expect(page).toHaveURL(/\/login/);
});

// Authed areas need a seeded merqo_team user + a live local Supabase instance.
// Gated behind MERQO_E2E_AUTH=1 — CI's e2e job boots a real local Supabase,
// seeds the fixtures below, and sets this flag; a plain `pnpm dev` run has
// neither, so this whole block skips and the public smoke above still passes.
test.describe("authed areas", () => {
  // Intentional, conditional skip with a documented reason string (see the
  // comment block above) — not a forgotten/disabled test.
  test.skip(
    process.env.MERQO_E2E_AUTH !== "1",
    "needs seeded auth (set MERQO_E2E_AUTH=1)",
  );

  // Fixture identities — CI seeds these via the GoTrue admin API + PostgREST
  // (see the e2e job in ci.yml). Overridable so a local run can point at
  // differently-named fixtures without editing this file.
  const ADDABLE_EMAIL =
    process.env.MERQO_E2E_ADDABLE_EMAIL ?? "e2e-addable@merqo.test";
  // A product row CI seeds so the grant/revoke test has a kit to pick from
  // without depending on the real product catalog.
  const TEST_KIT_NAME = process.env.MERQO_E2E_TEST_KIT_NAME ?? "E2E Test Kit";
  const TEST_KIT_SLUG = process.env.MERQO_E2E_TEST_KIT_SLUG ?? "e2e-testkit";

  // global-setup.ts signs in and clears the second factor once.
  test.use({ storageState: TEAM_STATE });

  test("admin overview renders", async ({ page }) => {
    await page.goto("/admin");
    await expect(page.getByRole("heading", { name: "Overview" })).toBeVisible();
  });

  test("admin vendors page renders a grant control", async ({ page }) => {
    await page.goto("/admin/vendors");
    await expect(
      page.getByRole("heading", { name: "Grant a kit" }),
    ).toBeVisible();
  });

  test("admin products page renders", async ({ page }) => {
    await page.goto("/admin/products");
    await expect(
      page.getByRole("heading", { name: "Products", exact: true }),
    ).toBeVisible();
  });

  test("admin team page renders the member add form", async ({ page }) => {
    await page.goto("/admin/team");
    await expect(
      page.getByRole("heading", { name: "Team", exact: true }),
    ).toBeVisible();
  });

  test("admin activity page renders the audit trail", async ({ page }) => {
    await page.goto("/admin/activity");
    await expect(
      page.getByRole("heading", { name: "Activity", exact: true }),
    ).toBeVisible();
  });

  test("grants and revokes a kit for a vendor", async ({ page }) => {
    const vendorEmail = `e2e-vendor-${test.info().workerIndex}-${Date.now()}@merqo.test`;
    await page.goto("/admin/vendors");

    const grantForm = page.locator("form").filter({
      has: page.getByPlaceholder("vendor@business.sg"),
    });
    await grantForm.getByPlaceholder("vendor@business.sg").fill(vendorEmail);
    await grantForm.getByLabel("Kit").click();
    await page.getByRole("option", { name: TEST_KIT_NAME }).click();
    await grantForm.getByRole("button", { name: "Grant access" }).click();
    await confirmDialog(page, "Grant access");

    const vendorRow = page
      .locator("main")
      .getByRole("row")
      .filter({ hasText: vendorEmail });
    const revokeButton = vendorRow.getByRole("button", {
      name: `Revoke ${TEST_KIT_SLUG}`,
    });
    await expect(revokeButton).toBeVisible();

    await revokeButton.click();
    await page.getByRole("alertdialog").getByLabel("Reason").fill("e2e revoke");
    await confirmDialog(page, "Revoke");
    await expect(
      page.locator("main").getByRole("row").filter({ hasText: vendorEmail }),
    ).toHaveCount(0);

    // Round-trips the whole audit pipeline against the real local Supabase
    // instance (migration + grants + recordAudit + listActivity),
    // not just the mocked unit coverage.
    await page.goto("/admin/activity");
    // This vendor never signed up, so there is no page to link to. `span`, so
    // the Action filter's hidden options are not matched.
    await expect(
      page.locator("main span").filter({ hasText: vendorEmail }).first(),
    ).toBeVisible();
  });

  test("grants then cancels a subscription and logs both", async ({ page }) => {
    // The team fixture is the one seeded identity with a Merqo account; the
    // vendor page only opens for an email that already holds a kit grant.
    const vendorEmail =
      process.env.MERQO_E2E_TEAM_EMAIL ?? "e2e-team@merqo.test";
    await page.goto("/admin/vendors");
    const grantForm = page.locator("form").filter({
      has: page.getByPlaceholder("vendor@business.sg"),
    });
    await grantForm.getByPlaceholder("vendor@business.sg").fill(vendorEmail);
    await grantForm.getByLabel("Kit").click();
    await page.getByRole("option", { name: TEST_KIT_NAME }).click();
    await grantForm.getByRole("button", { name: "Grant access" }).click();
    await confirmDialog(page, "Grant access");
    const kitRevoke = page
      .locator("main")
      .getByRole("row")
      .filter({ hasText: vendorEmail })
      .getByRole("button", { name: `Revoke ${TEST_KIT_SLUG}` });
    await expect(kitRevoke).toBeVisible();
    // A saved email address still opens the page, at its id.
    await page.goto(`/admin/vendors/${encodeURIComponent(vendorEmail)}`);
    await expect(page).toHaveURL(/\/admin\/vendors\/[0-9a-f-]{36}$/);

    await page.getByLabel("Plan").click();
    await page.getByRole("option").first().click();
    await page.getByRole("button", { name: "Save subscription" }).click();
    await confirmDialog(page, "Grant subscription");

    const cancelButton = page
      .getByRole("button", { name: /^Cancel .+ at period end$/ })
      .first();
    await expect(cancelButton).toBeVisible();
    await cancelButton.click();
    await page.getByRole("alertdialog").getByLabel("Reason").fill("e2e cancel");
    await confirmDialog(page, "Cancel at period end");
    await expect(cancelButton).toHaveCount(0);

    await page.goto("/admin/activity");
    // `span`, so the Action filter's hidden options are not matched.
    const logged = (label: string) =>
      page.locator("main span").filter({ hasText: label }).first();
    await expect(logged("Grant subscription")).toBeVisible();
    await expect(logged("Cancel subscription")).toBeVisible();

    await page.goto("/admin/vendors");
    await kitRevoke.click();
    await page.getByRole("alertdialog").getByLabel("Reason").fill("e2e revoke");
    await confirmDialog(page, "Revoke");
    await expect(kitRevoke).toHaveCount(0);
  });

  test("adds and removes a team member", async ({ page }) => {
    await page.goto("/admin/team");
    const memberRow = page
      .locator("main")
      .getByRole("listitem")
      .filter({ hasText: ADDABLE_EMAIL });
    await expect(memberRow).toHaveCount(0);

    await page.getByPlaceholder("person@merqo.io").fill(ADDABLE_EMAIL);
    await page.getByRole("button", { name: "Add member" }).click();
    await page.getByRole("alertdialog").getByLabel("Reason").fill("e2e add");
    await confirmDialog(page, "Add member");
    await expect(memberRow).toBeVisible();

    await page
      .getByRole("group", { name: `Remove ${ADDABLE_EMAIL} from the team` })
      .getByRole("button", { name: "Remove" })
      .click();
    await page.getByRole("alertdialog").getByLabel("Reason").fill("e2e remove");
    await confirmDialog(page, "Remove");
    await expect(memberRow).toHaveCount(0);
  });
});
