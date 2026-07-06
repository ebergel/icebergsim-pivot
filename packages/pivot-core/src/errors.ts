// SPEC 2.7 validation error codes. Errors cross the core boundary as values.

export type ErrorCode =
  | "E_PARSE"
  | "E_UNSUPPORTED_FORMAT"
  | "E_EMPTY_DATA"
  | "E_NO_COLUMNS"
  | "E_DUPLICATE_COLUMNS"
  | "E_TOO_LARGE"
  | "E_BAD_SPEC"
  | "E_ENGINE";

export interface StructuredError {
  readonly code: ErrorCode;
  readonly message: string;
  /** field-level context for E_BAD_SPEC (offending column/op/aggregator) */
  readonly field?: string;
  /** parse context for E_PARSE */
  readonly row?: number;
  readonly column?: string;
  /** repro payload, e.g. the spec for E_ENGINE */
  readonly detail?: unknown;
}

export function structuredError(
  code: ErrorCode,
  message: string,
  context: Omit<StructuredError, "code" | "message"> = {},
): StructuredError {
  return { code, message, ...context };
}
