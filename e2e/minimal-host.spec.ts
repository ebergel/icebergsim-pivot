import { test, expect } from "@playwright/test";

// Phase 7 gate: examples/minimal-host consumes the BUILT @icebergsim/pivot
// (dist bundle + rolled-up types) and renders BOTH tracks on a 20-row
// inline dataset — dropping tabulation into icebergsim-grt is an import.
test("minimal host renders both tracks from the packaged output", async ({
  page,
}) => {
  const pageErrors: string[] = [];
  page.on("pageerror", (err) => pageErrors.push(String(err)));

  await page.goto("/");
  await expect(page.locator("body[data-host-ready='true']")).toBeAttached({
    timeout: 60_000,
  });

  // Track 1: the real viewer is bound to the shared table
  await expect(async () => {
    const size = await page.evaluate(async () => {
      const viewer = document.querySelector("perspective-viewer") as unknown as {
        getTable(): Promise<{ size(): Promise<number> }>;
      };
      const table = await viewer.getTable();
      return table.size();
    });
    expect(size).toBe(20);
  }).toPass({ timeout: 30_000 });

  // Track 2: the locked report table renders engine numbers
  const table = page.getByTestId("table-grid");
  await expect(table).toBeVisible({ timeout: 30_000 });
  await expect(table).toContainText("Total");
  const text = await table.textContent();
  expect(text).toMatch(/\d/);
  expect(text).not.toMatch(/NaN|undefined/);

  expect(pageErrors).toEqual([]);
});
