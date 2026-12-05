/**
 * Synthetic demo data: seeding and explicit deletion. Every organisation is
 * fictional, on a reserved .example domain, and every document is watermarked.
 */
import { deleteLocalDatabase, inventory } from "@/repositories/db";
import { recordEvent } from "./activity";
import { createIssuer, createOrganization, setTrust } from "./issuers";
import { issueCredential, renewCredential, revokeCredential } from "./issuance";

export async function seedDemoData(now = new Date()) {
  const uni = await createOrganization({ name: "Northbridge Institute of Technology", domain: "northbridge-institute.example", kind: "university" }, now);
  const train = await createOrganization({ name: "Harbor Skills Academy", domain: "harbor-skills.example", kind: "training" }, now);
  const guild = await createOrganization({ name: "Guild of Records Practitioners", domain: "records-guild.example", kind: "professional-body" }, now);
  const emp = await createOrganization({ name: "Meridian Analytics Ltd", domain: "meridian-analytics.example", kind: "employer" }, now);
  const [iU, iT, iG, iE] = [await createIssuer(uni, now), await createIssuer(train, now), await createIssuer(guild, now), await createIssuer(emp, now)];
  // Explicit trust decisions (the Meridian key is deliberately left untrusted).
  await setTrust(iU.thumbprint, "trusted", "Demo: trusted by the user", now);
  await setTrust(iT.thumbprint, "trusted", "Demo: trusted by the user", now);
  await setTrust(iG.thumbprint, "trusted", "Demo: trusted by the user", now);

  const d = (offsetDays: number) => new Date(now.getTime() + offsetDays * 86400000).toISOString().slice(0, 10);
  const degree = await issueCredential({ issuerThumbprint: iU.thumbprint, template: "university-degree", subjectName: "Avery Quill", values: { title: "Bachelor of Science in Applied Computing", level: "Bachelor", fieldOfStudy: "Applied Computing", grade: "First Class", awardedOn: d(-30) }, now });
  const transcript = await issueCredential({ issuerThumbprint: iU.thumbprint, template: "academic-transcript", subjectName: "Avery Quill", values: { title: "BSc Applied Computing", modules: "Algorithms — 72\nApplied Cryptography — 81\nHuman-Computer Interaction — 68", awardedOn: d(-30) }, now });
  const cert = await issueCredential({ issuerThumbprint: iG.thumbprint, template: "professional-certification", subjectName: "Ilan Okafor", values: { title: "Certified Records Practitioner", level: "Practitioner", awardedOn: d(-400) }, validUntil: d(-10), now });
  const course = await issueCredential({ issuerThumbprint: iT.thumbprint, template: "course-completion", subjectName: "Kemi Oduya", values: { title: "Applied Cryptography Workshop", hours: "24", awardedOn: d(-5) }, now });
  const job = await issueCredential({ issuerThumbprint: iE.thumbprint, template: "employment-verification", subjectName: "Tobi Adeyemi", values: { title: "Junior Data Analyst", fieldOfStudy: "Analytics", startDate: d(-500), awardedOn: d(-2) }, now });
  await revokeCredential(transcript.stored.id, "Issued with a module error (demo)", now);
  const renewed = await renewCredential(cert.stored.id, { validUntil: d(3 * 365), reason: "Annual renewal (demo)", now });
  await recordEvent({ kind: "demo-seeded", summary: "Seeded synthetic demo data (4 organisations, 6 credentials)", at: now });
  return { organizations: [uni, train, guild, emp], issuers: [iU, iT, iG, iE], credentials: [degree, transcript, cert, course, job, renewed] };
}

/** Explicit, complete deletion of all local VERIDOCS data (IndexedDB + preferences). */
export async function deleteAllLocalData(): Promise<void> {
  await deleteLocalDatabase();
  try {
    for (const k of Object.keys(localStorage)) if (k.startsWith("veridocs-")) localStorage.removeItem(k);
  } catch {
    /* no localStorage (tests) */
  }
}

export { inventory };
