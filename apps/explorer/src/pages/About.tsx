// About page (VIEWS 6.4): provenance, citation, reproducibility story.
import type { ReactElement } from "react";
import { ENGINE_VERSION, theme } from "@icebergsim/pivot";

export function About(): ReactElement {
  return (
    <div style={{ padding: 24, maxWidth: 760, lineHeight: 1.55 }}>
      <h2>icebergsim-pivot</h2>
      <p>
        A fully static, client-side data explorer for interactive tabulation
        and visualization. Free pivot exploration (drag-and-drop grouping,
        splitting, filtering) and locked report views — rate heatmaps and
        n/N (p %) tables — over uploaded or bundled datasets. Every displayed
        number is computed by the {ENGINE_VERSION} WebAssembly engine and
        verified in CI against an independent pandas oracle.
      </p>
      <h3>The ANC Mozambique demo</h3>
      <p>
        The bundled dataset (218,277 antenatal-care visits × 16 variables)
        comes from a stepped-wedge cluster-randomized trial of an intervention
        package for antenatal care screening in Mozambique (Betrán et al.;
        original Shiny application:{" "}
        <a href="https://github.com/ebergel/ANCMozambique">
          github.com/ebergel/ANCMozambique
        </a>
        ). The report views reproduce and generalize the trial publication's
        clinic × step outcome figures, including the "no data ⇒ white cell"
        convention.
      </p>
      <h3>Reproducibility</h3>
      <p style={{ color: theme.muted }}>
        Every export embeds a manifest (dataset hash, spec hash, engine
        version, app version). Permalinks carry the spec plus the dataset
        hash — never the data — and the app warns when a permalink targets a
        dataset other than the one loaded.
      </p>
    </div>
  );
}
