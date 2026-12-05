/**
 * Reads a user-chosen file only after checking its size, so a huge file is
 * refused before it is loaded into memory. The parsers keep their own limits
 * (they also receive pasted text); this guard runs first, on `File.size`.
 */
export class FileTooLargeError extends Error {
  constructor(name: string, size: number, max: number) {
    super(`"${name}" is ${formatBytes(size)}; the limit for this file is ${formatBytes(max)}. Nothing was read.`);
    this.name = "FileTooLargeError";
  }
}

export const FILE_LIMITS = {
  /** `veridocs-package/1` (may embed the PDF). Matches MAX_PACKAGE_BYTES. */
  package: 15 * 1024 * 1024,
  /** PDF given alongside a package. */
  pdf: 15 * 1024 * 1024,
  /** CSV / list of references. Matches MAX_CSV_BYTES. */
  csv: 2 * 1024 * 1024,
  /** PrivacyPass presentation. Matches MAX_PRESENTATION_BYTES. */
  presentation: 512 * 1024,
  /** veridocs-policy/1. Matches POLICY_LIMITS.maxBytes. */
  policy: 256 * 1024,
  /** Issuer directory / status list / issuer key. Matches MAX_DIRECTORY_BYTES (status lists are smaller still). */
  directory: 2 * 1024 * 1024,
  /** veridocs-backup/1. Matches MAX_BACKUP_BYTES. */
  backup: 200 * 1024 * 1024,
} as const;

function assertSize(file: File, max: number) {
  if (file.size > max) throw new FileTooLargeError(file.name, file.size, max);
}

export async function readFileText(file: File, max: number): Promise<string> {
  assertSize(file, max);
  return file.text();
}

export async function readFileBytes(file: File, max: number): Promise<Uint8Array> {
  assertSize(file, max);
  return new Uint8Array(await file.arrayBuffer());
}

export function formatBytes(n: number): string {
  if (n < 1024) return `${n} B`;
  if (n < 1024 * 1024) return `${Math.round(n / 1024)} KB`;
  return `${(n / (1024 * 1024)).toFixed(n < 10 * 1024 * 1024 ? 1 : 0)} MB`;
}
