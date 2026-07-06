// Canonical demo scenarios D2-D4 (BUILD_PLAN Part 5). D1 (Explore presets)
// lives in explorer-presets.spec.ts. Assertions are anchored to the frozen
// B3 goldens where possible.
import { readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { test, expect, type Page } from "@playwright/test";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");

interface GoldenCell {
  v: number | null;
  n?: number;
  N?: number;
}
interface Golden {
  rowPaths: unknown[][];
  colPaths: unknown[][];
  cells: GoldenCell[][][];
}

function loadGolden(name: string): Golden {
  return JSON.parse(
    readFileSync(path.join(ROOT, "spec/goldens", name), "utf-8"),
  ) as Golden;
}

async function openApp(page: Page): Promise<void> {
  await page.goto("/");
  await expect(page.locator("body[data-app-ready='true']")).toBeAttached({
    timeout: 90_000,
  });
}

test("D2 — Outcomes (%): clinic × (intervention, step) heatmap, null cells white", async ({
  page,
}) => {
  test.setTimeout(120_000);
  await openApp(page);
  await page.getByTestId("nav-reports").click();
  await page
    .getByTestId("outcome-select")
    .selectOption("Screening: Proteinuria");
  // visit defaults to First (Yes) — the R1 spec == golden b3_anc_r1

  const golden = loadGolden("b3_anc_r1.json");
  let nulls = 0;
  let painted = 0;
  for (const row of golden.cells) {
    for (const col of row) {
      if (col[0]?.v === null) nulls++;
      else painted++;
    }
  }

  const heatmap = page.getByTestId("heatmap");
  await expect(heatmap).toBeVisible({ timeout: 30_000 });
  await expect(heatmap).toHaveAttribute("data-heatmap-cells", String(painted));
  await expect(heatmap).toHaveAttribute("data-heatmap-nulls", String(nulls));
  await expect(page.locator("[data-testid=heatmap] svg")).toBeVisible();

  // every export carries the SPEC 2.9 manifest
  const readDownload = async (
    trigger: () => Promise<void>,
  ): Promise<string> => {
    const [download] = await Promise.all([
      page.waitForEvent("download"),
      trigger(),
    ]);
    const stream = await download.createReadStream();
    const chunks: Buffer[] = [];
    for await (const chunk of stream) chunks.push(chunk as Buffer);
    return Buffer.concat(chunks).toString("utf-8");
  };

  const csv = await readDownload(() => page.getByTestId("export-csv").click());
  expect(csv).toContain("# ism.pivot.manifest/1");
  expect(csv).toContain('"engine":"@finos/perspective@3.8.0"');

  const svg = await readDownload(() => page.getByTestId("export-svg").click());
  expect(svg).toContain('<metadata id="ism-pivot-manifest">');
  expect(svg).toContain("ism.pivot.manifest/1");

  const json = await readDownload(() =>
    page.getByTestId("export-json").click(),
  );
  expect(json).toContain('"schema": "ism.pivot.manifest/1"');
});

test("D3 — Outcomes (n/N): same parameterization, table renderer", async ({
  page,
}) => {
  test.setTimeout(120_000);
  await openApp(page);
  await page.getByTestId("nav-reports").click();
  await page
    .getByTestId("outcome-select")
    .selectOption("Screening: Proteinuria");
  await page.getByTestId("mode-table").click();

  const golden = loadGolden("b3_anc_r2.json");
  const first = golden.cells
    .flat()
    .find((cells) => cells[0] && cells[0].v !== null) as GoldenCell[];
  const cell = first[0] as GoldenCell;
  const fmtInt = (x: number) => x.toLocaleString("en-US");
  const expected = `${fmtInt(cell.n ?? 0)}/${fmtInt(cell.N ?? 0)} (${(cell.v as number).toFixed(1)} %)`;

  const table = page.getByTestId("table-grid");
  await expect(table).toBeVisible({ timeout: 30_000 });
  await expect(table).toContainText(expected);
});

test("D4 — Bring your own data: upload, inference report, rate view, permalink", async ({
  page,
}) => {
  test.setTimeout(120_000);
  await openApp(page);

  // upload messy.csv
  await page.getByTestId("nav-upload").click();
  await page
    .getByTestId("file-input")
    .setInputFiles(path.join(ROOT, "spec/fixtures/messy.csv"));
  const report = page.getByTestId("upload-report");
  await expect(report).toBeVisible();
  await expect(page.getByTestId("col-consent")).toContainText("yes/no");
  await expect(page.getByTestId("upload-warnings")).toContainText(
    "W_MIXED_TYPES",
  );

  // confirm -> Reports on the uploaded dataset, rate view on `consent`
  await page.getByTestId("confirm-upload").click();
  await expect(
    page.locator("[data-testid=dataset-select] option:checked"),
  ).toHaveText("messy.csv");
  await expect(page.getByTestId("outcome-select")).toHaveValue("consent");
  await expect(page.getByTestId("heatmap")).toBeVisible({ timeout: 30_000 });

  // permalink for the uploaded dataset: after reload the dataset is gone,
  // so the app must WARN, never silently apply (SPEC 2.9)
  await page.getByTestId("copy-permalink").click();
  const link = await page
    .getByTestId("copy-permalink")
    .getAttribute("data-permalink");
  expect(link).toBeTruthy();
  // fragment-only navigation doesn't reload — force it so the boot runs
  await page.goto(link as string);
  await page.reload();
  await expect(page.locator("body[data-app-ready='true']")).toBeAttached({
    timeout: 90_000,
  });
  await expect(page.getByTestId("permalink-mismatch")).toBeVisible();

  // positive round-trip on the bundled dataset (hash matches -> applies)
  await page.goto("/");
  await expect(page.locator("body[data-app-ready='true']")).toBeAttached({
    timeout: 90_000,
  });
  await page.getByTestId("explore-permalink").click();
  const ancLink = await page
    .getByTestId("explore-permalink")
    .getAttribute("data-permalink");
  expect(ancLink).toBeTruthy();
  await page.goto(ancLink as string);
  await page.reload();
  await expect(page.locator("body[data-app-ready='true']")).toBeAttached({
    timeout: 90_000,
  });
  await expect(page.getByTestId("permalink-mismatch")).not.toBeVisible();
  await expect(async () => {
    const cfg = await page.evaluate(async () => {
      const v = document.querySelector("perspective-viewer") as unknown as {
        save(): Promise<Record<string, unknown>>;
      };
      return v.save();
    });
    expect(cfg["group_by"]).toEqual(["Is First Visit", "Clinics"]);
    expect(cfg["plugin"]).toBe("Heatmap");
  }).toPass({ timeout: 30_000 });
});
