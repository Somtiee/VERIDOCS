import { describe, expect, it } from "vitest";
import { z } from "zod";
import { CsvParseError, encodeCsv, escapeCell, parseCsv, validateRows } from "./csv";

describe("CSV encoding", () => {
  it("escapes dangerous cells that start with =, +, -, @, tab or CR", () => {
    for (const v of ["=1+1", "+cmd", "-2", "@sum", "\t=A1", "\rA"]) {
      expect(escapeCell(v)).toMatch(/^"?'/);
      // Still correctly quoted when needed.
      expect(escapeCell(v).startsWith('"') || !/[",\r\n]/.test(v)).toBe(true);
    }
  });
  it("quotes commas, quotes and newlines; doubles embedded quotes", () => {
    expect(escapeCell('a,b')).toBe('"a,b"');
    expect(escapeCell('say "hi"')).toBe('"say ""hi"""');
    expect(escapeCell("line1\nline2")).toBe('"line1\nline2"');
  });
  it("leaves safe values alone", () => {
    expect(escapeCell("plain")).toBe("plain");
    expect(escapeCell("Bachelor of Science")).toBe("Bachelor of Science");
    expect(escapeCell("First Class")).toBe("First Class");
    expect(escapeCell(42)).toBe("42");
    expect(escapeCell(null)).toBe("");
  });
  it("encodes rows with CRLF line endings and a header", () => {
    const csv = encodeCsv(["name", "formula"], [{ name: "Avery", formula: "=1+1" }, { name: "Robin,Quill", formula: "ok" }]);
    expect(csv).toBe('name,formula\r\nAvery,"\'=1+1"\r\n"Robin,Quill",ok\r\n');
  });
});

describe("CSV parsing", () => {
  it("round-trips through formula injection protection", () => {
    const rows = [{ name: "Avery", note: "=cmd|calc" }, { name: "Robin", note: "+danger" }];
    const back = parseCsv(encodeCsv(["name", "note"], rows));
    expect(back.rows).toEqual([
      { name: "Avery", note: "=cmd|calc" },
      { name: "Robin", note: "+danger" },
    ]);
  });
  it("handles quoted commas, embedded quotes and CRLF/LF/CR line endings", () => {
    const text = 'a,b\r\n"1,2","he said ""hi"""\n3,4\r5,6\r\n';
    const r = parseCsv(text);
    expect(r.header).toEqual(["a", "b"]);
    expect(r.rows).toEqual([
      { a: "1,2", b: 'he said "hi"' },
      { a: "3", b: "4" },
      { a: "5", b: "6" },
    ]);
  });
  it("strips a UTF-8 BOM and trims header whitespace", () => {
    const r = parseCsv("﻿ name , age \r\nAvery,30\r\n");
    expect(r.header).toEqual(["name", "age"]);
    expect(r.rows[0]).toEqual({ name: "Avery", age: "30" });
  });
  it("rejects malformed CSVs with a precise error", () => {
    expect(() => parseCsv("a,b\r\n1\r\n")).toThrow(CsvParseError);
    expect(() => parseCsv('a,b\r\n"unclosed')).toThrow(/Unterminated/);
    expect(() => parseCsv("a,a\r\n1,2")).toThrow(/duplicate/);
    expect(() => parseCsv("")).toThrow();
  });
  it("validates rows against a Zod schema and reports row-level errors", () => {
    const schema = z.object({ title: z.string().min(1), awardedOn: z.iso.date() });
    const parsed = parseCsv("title,awardedOn\r\nBachelor of Arts,2026-05-01\r\n,not-a-date\r\n");
    const { valid, errors } = validateRows(parsed, schema);
    expect(valid).toHaveLength(1);
    expect(errors).toHaveLength(1);
    expect(errors[0].row).toBe(3);
  });
});
