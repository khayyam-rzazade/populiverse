// Batch 6, Part E, E6: the agreement scores against the shared file of cases.
// The expected numbers in it were worked out in R, Cohen's kappa by
// psych::cohen.kappa and Krippendorff's alpha from the paper, whose three
// printed examples are checked here too. scripts/check_agreement.R reads the
// very same file with R's irr package, on the editor's Mac.
import { describe, it, expect } from "vitest";
import cases from "./agreement-cases.csv?raw";
import { agreement, alphaNominal } from "../src/agreement.js";

function byCase() {
  const out = {};
  cases.trim().split(/\r?\n/).slice(1).forEach((l) => {
    const [name, a, b, kappa, alpha] = l.split(",");
    const c = (out[name] = out[name] || { pairs: [], kappa: null, alpha: null });
    c.pairs.push([a, b]);
    if (kappa !== "") c.kappa = kappa === "NA" ? null : Number(kappa);
    if (alpha !== "") c.alpha = alpha === "NA" ? null : Number(alpha);
  });
  return out;
}

describe("E6. The scores agree with R on every shared case", () => {
  const all = byCase();
  it("holds twelve cases, with the two two-observer examples of Krippendorff's paper", () => {
    expect(Object.keys(all).length).toBe(12);
    expect(all["krippendorff-2011-example-A"].pairs.length).toBe(10);
    expect(all["krippendorff-2011-example-B"].pairs.length).toBe(12);
  });
  for (const [name, c] of Object.entries(byCase())) {
    it(name, () => {
      const cats = [...new Set(c.pairs.flat())].sort();
      const got = agreement(cats, c.pairs);
      if (c.kappa === null) expect(got.kappa).toBeNull();
      else expect(Math.abs(got.kappa - c.kappa)).toBeLessThan(1e-9);
      if (c.alpha === null) expect(got.alpha).toBeNull();
      else expect(Math.abs(got.alpha - c.alpha)).toBeLessThan(1e-9);
      expect(got.works).toBe(c.pairs.length);
      expect(got.table.flat().reduce((s, v) => s + v, 0)).toBe(c.pairs.length);
    });
  }
  it("Krippendorff's printed values: 0.095, 0.692 and, with four observers and missing values, 0.743", () => {
    expect(agreement(["0", "1"], all["krippendorff-2011-example-A"].pairs).alpha.toFixed(3)).toBe("0.095");
    expect(agreement(["a", "b", "c", "d", "e"], all["krippendorff-2011-example-B"].pairs).alpha.toFixed(3)).toBe("0.692");
    const C = [[1, 1, null, 1], [2, 2, 3, 2], [3, 3, 3, 3], [3, 3, 3, 3], [2, 2, 2, 2], [1, 2, 3, 4], [4, 4, 4, 4], [1, 1, 2, 1],
      [2, 2, 2, 2], [null, 5, 5, 5], [null, null, 1, 1], [null, 3, null, null]];
    expect(alphaNominal(C).toFixed(3)).toBe("0.743");
  });
});
