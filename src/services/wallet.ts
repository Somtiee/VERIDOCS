/** Holder wallet: local copies of credential packages. */
import { type CredentialPackage, parsePackage } from "@/domain/credential/envelope";
import { DuplicateCredentialError, listWallet, putWallet, removeWallet, type WalletEntry } from "@/repositories/db";
import { recordEvent } from "./activity";

export async function addPackageToWallet(pkg: CredentialPackage, now = new Date(), replace = false): Promise<WalletEntry> {
  const existing = (await listWallet()).items.find((w) => w.credentialId === pkg.credential.id);
  if (existing && !replace) throw new DuplicateCredentialError("This credential is already in the wallet");
  const entry: WalletEntry = { credentialId: pkg.credential.id, addedAt: now.toISOString(), package: pkg };
  await putWallet(entry);
  await recordEvent({
    kind: "wallet-added",
    summary: `Added ${pkg.credential.credentialSubject.achievement.title} to wallet`,
    refs: { credentialId: pkg.credential.id },
    at: now,
  });
  return entry;
}

/** Imports package text (validated; malformed packages throw MalformedPackageError). */
export async function importPackageText(text: string, now = new Date()) {
  const { pkg } = parsePackage(text);
  return addPackageToWallet(pkg, now);
}

export async function removeFromWallet(credentialId: string, now = new Date()) {
  await removeWallet(credentialId);
  await recordEvent({ kind: "wallet-removed", summary: `Removed credential from wallet`, refs: { credentialId }, at: now });
}

export { listWallet };
/** Direct removal (no activity). Prefer removeFromWallet() unless tests need the raw primitive. */
export { removeWallet as removeWalletRaw } from "@/repositories/db";
