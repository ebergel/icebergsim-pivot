import { test, expect } from "@playwright/test";

// L5 (spec v1.1): Explore is self-describing with the config panel closed —
// legend + auto-title answer "what am I looking at"; no edit affordance.
const E2_LEGEND =
  "Rows: Is First Visit › Clinics › Screening: Proteinuria · Columns: Steps · Measure: Count";
const E2_TITLE =
  "Count — Is First Visit › Clinics › Screening: Proteinuria × Steps";
const E1_LEGEND =
  "Rows: Is First Visit › Clinics · Columns: Steps · Measure: Rate of Screening: Proteinuria · Filter: Is First Visit = Yes";
const E1_TITLE =
  "Rate of Screening: Proteinuria — Is First Visit › Clinics × Steps";

test("L5: legend + auto-title track presets; no Edit affordance", async ({
  page,
}) => {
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

  // the status bar renders the title as a visible <input value=...> in the
  // viewer's shadow DOM (verified against 3.8.0 — ENGINE_NOTES.md)
  const visibleTitleValues = () =>
    page.evaluate(() => {
      const viewer = document.querySelector("perspective-viewer");
      if (!viewer?.shadowRoot) return [];
      return [...viewer.shadowRoot.querySelectorAll("input")]
        .filter((i) => i.offsetParent !== null)
        .map((i) => i.value);
    });

  // header-region text of the datagrid: the plugin element lives in the
  // viewer's LIGHT DOM and hosts regular-table in its own shadow root, so
  // walk the element subtree piercing every open shadow root
  const headerText = () =>
    page.evaluate(() => {
      const collect = (root: Element | ShadowRoot): string => {
        let out = "";
        for (const th of root.querySelectorAll("thead")) {
          out += ` ${th.textContent ?? ""}`;
        }
        for (const el of root.querySelectorAll("*")) {
          if (el.shadowRoot) out += collect(el.shadowRoot);
        }
        return out;
      };
      const viewer = document.querySelector("perspective-viewer");
      if (!viewer) return "";
      const shadow = viewer.shadowRoot ? collect(viewer.shadowRoot) : "";
      return `${collect(viewer)}${shadow}`;
    });

  // ---- E2 active (datagrid)
  await page.getByRole("button", { name: "E2 Explore (counts)" }).click();

  const legend = page.getByTestId("spec-legend");
  await expect(legend).toHaveText(E2_LEGEND, { timeout: 30_000 });

  await expect(async () => {
    const cfg = await saveConfig();
    expect(cfg["plugin"]).toBe("Datagrid");
    expect(cfg["title"]).toBe(E2_TITLE);
  }).toPass({ timeout: 30_000 });

  // the status bar visibly shows the auto-title
  await expect(async () => {
    expect(await visibleTitleValues()).toContain(E2_TITLE);
  }).toPass({ timeout: 15_000 });

  // no Edit affordance anywhere in the grid header region
  await expect(async () => {
    const header = await headerText();
    expect(header.length).toBeGreaterThan(0); // grid actually rendered
    expect(header).not.toContain("Edit");
  }).toPass({ timeout: 15_000 });
  const cfgE2 = await saveConfig();
  expect(
    (cfgE2["plugin_config"] as Record<string, unknown> | undefined)?.[
      "editable"
    ],
  ).not.toBe(true);

  // ---- switching to E1 updates legend and title
  await page.getByRole("button", { name: "E1 Explore (rates)" }).click();
  await expect(legend).toHaveText(E1_LEGEND, { timeout: 30_000 });
  await expect(async () => {
    const cfg = await saveConfig();
    expect(cfg["title"]).toBe(E1_TITLE);
  }).toPass({ timeout: 30_000 });
});
