import fc from "fast-check";

// BUILD_PLAN defaults: fast-check 25 runs locally / 100 in CI, fixed seed so the
// loop is deterministic (Part 1.4, Appendix B).
fc.configureGlobal({
  numRuns: process.env["CI"] ? 100 : 25,
  seed: 20260706,
});
