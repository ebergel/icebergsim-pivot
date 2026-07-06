import { test, expect } from "@playwright/test";

// Phase 0 gate: the WASM engine boots and <perspective-viewer> renders a
// 3-row table. This spec runs in both Playwright projects — "dev" (vite dev)
// and "build" (vite preview of the production build).
test("perspective viewer renders a 3-row table", async ({ page }) => {
  const pageErrors: string[] = [];
  page.on("pageerror", (err) => pageErrors.push(String(err)));

  await page.goto("/spike.html");

  // The spike sets data-spike-loaded once viewer.load(table) resolves.
  await expect(page.locator("body[data-spike-loaded='true']")).toBeAttached({
    timeout: 30_000,
  });

  // The engine really holds 3 rows (WASM arithmetic is alive, not just DOM).
  const size = await page.evaluate(async () => {
    const viewer = document.querySelector("perspective-viewer") as unknown as {
      getTable(): Promise<{ size(): Promise<number> }>;
    };
    const table = await viewer.getTable();
    return await table.size();
  });
  expect(size).toBe(3);

  // The datagrid plugin actually painted cell text (open shadow DOM).
  await expect(page.getByText("Gamma").first()).toBeVisible({
    timeout: 15_000,
  });

  expect(pageErrors).toEqual([]);
});
