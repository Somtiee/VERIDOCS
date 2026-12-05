/**
 * CSV encoding and decoding (RFC 4180-ish) with explicit protection against
 * spreadsheet formula injection (OWASP). Any cell whose first character is
 * `=`, `+`, `-`, `@`, `\t` or `\r` is prefixed with a single apostrophe before
 * being quoted, so Excel/Sheets/Numbers render it as plain text rather than
 * evaluating it.
 *
 * This module is pure TypeScript (no DOM, no Node deps) so it is tested in
 * Node and reused in the browser.
 */
import { z } from "zod";

const DANGEROUS = /^[=+\-@\t\r]/;
const NEEDS_QUOTES = /[",\r\n]/;

/** Escapes a single cell for CSV, blocking formula injection. */
export function escapeCell(value: unknown): string {
  const raw = value === null || value === undefined ? "" : String(value);
  // Normalise newlines (Excel accepts \n inside quoted fields).
  const normalised = raw.replace(/[\u2028\u2029]/g, " ");
  const guarded = DANGEROUS.test(normalised);
  const safe = guarded ? `'${normalised}` : normalised;
  // Always quote guarded cells so the apostrophe is preserved consistently.
  return guarded || NEEDS_QUOTES.test(safe) ? `"${safe.replace(/"/g, '""')}"` : safe;
}

/** Encodes rows with a header. Always CRLF terminated (RFC 4180). */
export function encodeCsv(header: readonly string[], rows: readonly Record<string, unknown>[]): string {
  const h = header.map(escapeCell).join(",");
  const body = rows.map((r) => header.map((k) => escapeCell(r[k])).join(",")).join("\r\n");
  return `${h}\r\n${body}${rows.length ? "\r\n" : ""}`;
}

export class CsvParseError extends Error {
  constructor(message: string, public row?: number, public column?: number) {
    super(message);
    this.name = "CsvParseError";
  }
}

export const MAX_CSV_BYTES = 2 * 1024 * 1024;
export const MAX_CSV_ROWS = 2000;

/**
 * Parses CSV. Handles quotes, escaped quotes and CRLF/LF/CR line endings.
 * Strips a leading apostrophe that we added (or a human added) as a formula
 * guard, so round-tripping does not accumulate apostrophes.
 */
export function parseCsv(text: string): { header: string[]; rows: Record<string, string>[] } {
  if (text.length > MAX_CSV_BYTES) throw new CsvParseError(`CSV larger than ${MAX_CSV_BYTES} bytes`);
  // Trim an optional UTF-8 BOM.
  const src = text.replace(/^﻿/, "");

  const rows: string[][] = [[]];
  let field = "";
  let inQuotes = false;
  let line = 1;
  let col = 1;
  for (let i = 0; i < src.length; i++) {
    const ch = src[i];
    if (inQuotes) {
      if (ch === '"') {
        if (src[i + 1] === '"') {
          field += '"';
          i++;
        } else inQuotes = false;
      } else field += ch;
    } else if (ch === '"') {
      if (field.length !== 0) throw new CsvParseError("Unexpected quote inside an unquoted field", line, col);
      inQuotes = true;
    } else if (ch === ",") {
      rows[rows.length - 1].push(stripGuard(field));
      field = "";
    } else if (ch === "\r") {
      rows[rows.length - 1].push(stripGuard(field));
      field = "";
      if (src[i + 1] === "\n") i++;
      rows.push([]);
      line++;
      col = 0;
    } else if (ch === "\n") {
      rows[rows.length - 1].push(stripGuard(field));
      field = "";
      rows.push([]);
      line++;
      col = 0;
    } else {
      field += ch;
    }
    col++;
  }
  if (inQuotes) throw new CsvParseError("Unterminated quoted field");
  if (field.length || rows[rows.length - 1].length) rows[rows.length - 1].push(stripGuard(field));
  // Drop trailing empty rows.
  while (rows.length && rows[rows.length - 1].every((c) => c === "")) rows.pop();
  if (rows.length === 0) throw new CsvParseError("CSV is empty");
  const header = rows[0].map((h) => h.trim());
  if (header.some((h) => h === "")) throw new CsvParseError("Header has an empty column name");
  if (new Set(header).size !== header.length) throw new CsvParseError("Header has duplicate column names");

  const dataRows: Record<string, string>[] = [];
  for (let i = 1; i < rows.length; i++) {
    if (i > MAX_CSV_ROWS) throw new CsvParseError(`CSV has more than ${MAX_CSV_ROWS} rows`);
    const r = rows[i];
    if (r.length !== header.length) throw new CsvParseError(`Row has ${r.length} columns; header has ${header.length}`, i + 1);
    const obj: Record<string, string> = {};
    for (let k = 0; k < header.length; k++) obj[header[k]] = r[k];
    dataRows.push(obj);
  }
  return { header, rows: dataRows };
}

function stripGuard(v: string) {
  // Remove our formula-injection guard that was added to otherwise-dangerous cells.
  return v.length && v[0] === "'" && DANGEROUS.test(v.slice(1)) ? v.slice(1) : v;
}

/** Validates rows against a Zod shape; returns both the valid rows and per-row errors. */
export function validateRows<T>(parsed: { header: string[]; rows: Record<string, string>[] }, schema: z.ZodType<T>): { valid: T[]; errors: { row: number; message: string }[] } {
  const valid: T[] = [];
  const errors: { row: number; message: string }[] = [];
  parsed.rows.forEach((r, i) => {
    const out = schema.safeParse(r);
    if (out.success) valid.push(out.data);
    else errors.push({ row: i + 2, message: out.error.issues.map((x) => `${x.path.join(".") || "(row)"}: ${x.message}`).join("; ") });
  });
  return { valid, errors };
}
