import { test, expect } from "@playwright/test";

// Phase 5 gate: each ANC preset restores in the REAL viewer (dev + build).
test("E1 restores on mount; E2 toggles the real viewer", async ({ page }) => {
  test.setTimeout(120_000);
  await page.goto("/");
  await expect(page.locator("body[data-app-ready='true']")).toBeAttached({
    timeout: 90_000,
  });

  const saveConfig = () =>
    page.evaluate(async () => {
      const viewer = document.querySelector("perspective-viewer") as unknown as {
        save(): Promise<Record<string, unknown>>;
      };
      return viewer.save();
    });

  // E1 (rates) is the default preset; the drag-and-drop config panel is OPEN
  await expect(async () => {
    const cfg = await saveConfig();
    expect(cfg["plugin"]).toBe("Heatmap");
    expect(cfg["group_by"]).toEqual(["Is First Visit", "Clinics"]);
    expect(cfg["split_by"]).toEqual(["Steps"]);
    expect(cfg["filter"]).toEqual([["Is First Visit", "==", "Yes"]]);
    expect(cfg["settings"]).toBe(true);
  }).toPass({ timeout: 30_000 });

  // the pivot side panel actually renders (drag-and-drop config UI)
  await expect(
    page.locator("perspective-viewer #settings_panel"),
  ).toBeVisible({ timeout: 15_000 });

  // toggle to E2 (counts)
  await page.getByRole("button", { name: "E2 Explore (counts)" }).click();
  await expect(async () => {
    const cfg = await saveConfig();
    expect(cfg["plugin"]).toBe("Datagrid");
    expect(cfg["group_by"]).toEqual([
      "Is First Visit",
      "Clinics",
      "Screening: Proteinuria",
    ]);
  }).toPass({ timeout: 30_000 });

  // the engine truly holds the full ANC dataset (getTable settles after the
  // remounted element finishes loading)
  await expect(async () => {
    const size = await page.evaluate(async () => {
      const viewer = document.querySelector("perspective-viewer") as unknown as {
        getTable(): Promise<{ size(): Promise<number> }>;
      };
      const table = await viewer.getTable();
      return table.size();
    });
    expect(size).toBe(218277);
  }).toPass({ timeout: 20_000 });
});
