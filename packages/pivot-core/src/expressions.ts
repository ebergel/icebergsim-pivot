// Perspective expression builders (SPEC 2.4). Exact text is implementation,
// verified by the differential goldens; the semantics are S-3/S-4.
//
// Engine facts (ENGINE_NOTES.md): float('nan') is the reliable expression
// null; `match(col, 'regex')` uses Rust regex ((?i) works; `\s` must be
// written `\\s` inside the ExprTK single-quoted literal); a null condition in
// if() takes the TRUE branch, so is_null() guards come first.

/** Quote a column reference for ExprTK; ANC names contain spaces and ':'. */
export function quoteColumn(name: string): string {
  if (name.includes('"')) {
    throw new Error(
      `column name with embedded double quote not supported in expressions: ${name}`,
    );
  }
  return `"${name}"`;
}

const YES_RE = "'(?i)^\\\\s*yes\\\\s*$'";
const NO_RE = "'(?i)^\\\\s*no\\\\s*$'";
const NULLF = "float('nan')";

/** S-3: 'yes' → 100, 'no' → 0, null → null (lowercase+trim via regex). */
export function rate100Expression(column: string): string {
  const q = quoteColumn(column);
  return `if(is_null(${q}), ${NULLF}, if(match(${q}, ${YES_RE}), 100.0, if(match(${q}, ${NO_RE}), 0.0, ${NULLF})))`;
}

/** S-4: the 1/0/null yes indicator (n = sum(yes01)). */
export function yes01Expression(column: string): string {
  const q = quoteColumn(column);
  return `if(is_null(${q}), ${NULLF}, if(match(${q}, ${YES_RE}), 1.0, if(match(${q}, ${NO_RE}), 0.0, ${NULLF})))`;
}

/** S-4: the non-null indicator (N = sum(notNull01)). */
export function notNull01Expression(column: string): string {
  const q = quoteColumn(column);
  return `if(is_null(${q}), ${NULLF}, 1.0)`;
}

/** Alias a plain column so one column can carry several aggregates. */
export function aliasExpression(column: string): string {
  return quoteColumn(column);
}

/**
 * Engine `max` is null-poisoned (a single null makes the cell null; min is
 * not — verified asymmetry, ENGINE_NOTES.md). Mapping nulls to ∓inf restores
 * S-2 null-skipping for both; an all-null cell yields ±inf, which shapeGrid
 * maps back to null (no finite data value can produce it).
 */
export function minGuardExpression(column: string): string {
  const q = quoteColumn(column);
  return `if(is_null(${q}), float('inf'), ${q})`;
}

export function maxGuardExpression(column: string): string {
  const q = quoteColumn(column);
  return `if(is_null(${q}), -float('inf'), ${q})`;
}

/**
 * Median cast: engine median interpolates but CASTS the result to the column
 * dtype (integer columns round the interpolated value — verified). float()
 * keeps the interpolation exact; nulls are excluded by the median view's
 * is-not-null filter (ENGINE_NOTES.md).
 */
export function medianCastExpression(column: string): string {
  return `float(${quoteColumn(column)})`;
}

/** Constant-1 column: row counting and groupBy-less aggregation. */
export const ONE_EXPRESSION = "1";
