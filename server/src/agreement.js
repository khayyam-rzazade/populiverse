// The agreement of two screeners (master plan, section 18, stage 2, batch 6,
// Part E, E4). Worked out by the server once, when both have decided every work
// of a round, and kept in the owner's Research Log as numbers.
//
// Three numbers, each the textbook one, with nothing added:
//   - the share of works on which the two give the same verdict;
//   - Cohen's kappa (Cohen 1960), unweighted: (po - pe) / (1 - pe);
//   - Krippendorff's alpha for nominal data (Krippendorff 2011, "Computing
//     Krippendorff's Alpha-Reliability"), from the coincidence matrix.
// They were checked against R's psych::cohen.kappa and against the worked
// examples of Krippendorff's paper with their printed values, and the editor
// checks them once more with R's irr package (scripts/check_agreement.R), on
// the same cases as the server's test (server/test/agreement-cases.csv).
//
// A number that cannot be worked out (both screeners gave one same verdict to
// every work, so that no disagreement could be expected) is given as null,
// never as 0 or 1.

// Krippendorff's alpha for nominal data, for any number of coders and with
// missing values (null). `units` is a list of units, each the list of values
// the coders gave it. A unit with fewer than two values cannot be paired and
// is left out, as the paper says.
export function alphaNominal(units) {
  const o = new Map(); // "c\u0000k" -> coincidences
  const nc = new Map();
  let n = 0;
  for (const unit of units) {
    const vals = unit.filter((v) => v !== null && v !== undefined);
    const m = vals.length;
    if (m < 2) continue;
    for (let i = 0; i < m; i++) {
      for (let j = 0; j < m; j++) {
        if (i === j) continue;
        const key = vals[i] + "\u0000" + vals[j];
        o.set(key, (o.get(key) || 0) + 1 / (m - 1));
      }
    }
    for (const v of vals) nc.set(v, (nc.get(v) || 0) + 1);
    n += m;
  }
  if (n < 2) return null;
  let disagree = 0;
  for (const [key, count] of o) {
    const [c, k] = key.split("\u0000");
    if (c !== k) disagree += count;
  }
  let sumSq = 0;
  for (const v of nc.values()) sumSq += v * v;
  const expected = n * n - sumSq;
  if (expected <= 0) return null;
  return 1 - ((n - 1) * disagree) / expected;
}

// Two screeners' verdicts on the same works. `cats` names the verdicts of the
// round in a fixed order; `pairs` is a list of [first, second].
export function agreement(cats, pairs) {
  const at = Object.fromEntries(cats.map((c, i) => [c, i]));
  const table = cats.map(() => cats.map(() => 0));
  for (const [a, b] of pairs) table[at[a]][at[b]]++;
  const total = pairs.length;
  let same = 0;
  cats.forEach((_, i) => { same += table[i][i]; });
  if (!total) return { cats, table, works: 0, same: 0, share: null, kappa: null, alpha: null };
  const po = same / total;
  // The chance agreement, counted in whole numbers first, so that "every work
  // the same verdict" is found exactly and never hidden by rounding.
  let chance = 0;
  cats.forEach((_, i) => {
    const row = table[i].reduce((s, v) => s + v, 0);
    const col = table.reduce((s, r) => s + r[i], 0);
    chance += row * col;
  });
  const kappa = chance === total * total ? null : (same * total - chance) / (total * total - chance);
  const alpha = alphaNominal(pairs.map((p) => [p[0], p[1]]));
  return { cats, table, works: total, same, share: po, kappa, alpha };
}
