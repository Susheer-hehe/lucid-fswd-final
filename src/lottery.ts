import { Witness } from "./logic";
function gcd(a: bigint, b: bigint): bigint {
  return b ? gcd(b, a % b) : a < 0n ? -a : a;
}
export function rational(x: bigint, d: bigint) {
  const g = gcd(x, d);
  return d === g ? String(x / g) : x / g + "/" + d / g;
}
export function compare(a: string, b: string, subtract = false) {
  const [x, y = 1n] = a.split("/").map(BigInt),
    [u, v = 1n] = b.split("/").map(BigInt);
  return subtract
    ? rational(x * v - u * y, y * v)
    : x * v > u * y
      ? "greater"
      : "";
}
const dot = (pay: number[], q: bigint[]) =>
  pay.reduce((s, x, i) => s + BigInt(x) * q[i], 0n);
// Maximise sum x subject to (S+1)x <= 1. Last row holds reduced costs with reversed sign.
function simplex(rows: Witness[]) {
  const m = rows.length,
    n = rows[0].pay.length;
  const tab = rows.map((r) => [...r.pay.map((v) => BigInt(v + 1)), 1n]);
  tab.push([...Array(n).fill(-1n), 0n]);
  const basic = rows.map((_, i) => n + i),
    free = rows[0].pay.map((_, i) => i);
  let denominator = 1n;
  for (;;) {
    let c = -1,
      r = -1;
    for (let j = 0; j < n; j++)
      if (tab[m][j] < 0n && (c < 0 || free[j] < free[c])) c = j;
    if (c < 0) break;
    for (let i = 0; i < m; i++)
      if (tab[i][c] > 0n) {
        const diff =
          r < 0 ? -1n : tab[i][n] * tab[r][c] - tab[r][n] * tab[i][c];
        if (diff < 0n || (diff === 0n && basic[i] < basic[r])) r = i;
      }
    const pivot = tab[r][c];
    for (let i = 0; i <= m; i++)
      if (i !== r) {
        for (let j = 0; j <= n; j++)
          if (j !== c)
            tab[i][j] =
              (tab[i][j] * pivot - tab[i][c] * tab[r][j]) / denominator;
        tab[i][c] = -tab[i][c];
      }
    tab[r][c] = denominator;
    denominator = pivot;
    [basic[r], free[c]] = [free[c], basic[r]];
  }
  const q: bigint[] = Array(n).fill(0n),
    p: bigint[] = Array(m).fill(0n);
  basic.forEach((v, i) => {
    if (v < n) q[v] = tab[i][n];
  });
  free.forEach((v, j) => {
    if (v >= n) p[v - n] = tab[m][j];
  });
  return { q, p, d: tab[m][n], value: denominator - tab[m][n] };
}
export function lottery(vectors: Witness[], cases: string[]) {
  if (!vectors.length) return null;
  const rows = [vectors[0]];
  for (;;) {
    const { q, p, d, value } = simplex(rows);
    let worst = value,
      add: Witness | undefined;
    for (const v of vectors) {
      const s = dot(v.pay, q);
      if (s > worst) {
        worst = s;
        add = v;
      }
    }
    if (add) {
      rows.push(add);
      continue;
    }
    const g = p.reduce(gcd);
    const expected = cases.map((_, j) =>
      rows.reduce((s, v, i) => s + p[i] * BigInt(v.pay[j]), 0n),
    );
    if (
      expected.some((x) => x < value) ||
      [...q, ...p].some((x) => x < 0n) ||
      [p, q].some((arr) => arr.reduce((x, y) => x + y) !== d)
    )
      throw Error("Infeasible solution");
    const support = rows.flatMap((v, i) => {
      if (!p[i]) return [];
      if (dot(v.pay, q) !== value) throw Error("Slack support");
      return [
        {
          policy: v.policy,
          pay: v.pay,
          tickets: String(p[i] / g),
          probability: rational(p[i], d),
        },
      ];
    });
    return {
      value: rational(value, d),
      support,
      worldWeights: q.map((x) => rational(x, d)),
      expected: expected.map((x) => rational(x, d)),
      tight: cases.filter((_, i) => expected[i] === value),
      upper: vectors.map((v) => rational(dot(v.pay, q), d)),
    };
  }
}
