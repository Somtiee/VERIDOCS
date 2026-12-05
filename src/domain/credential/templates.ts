/** Issuance templates. All data is synthetic; every document is watermarked DEMO. */
import type { z } from "zod";
import type { AchievementSchema, TemplateId } from "./schema";

type Achievement = z.infer<typeof AchievementSchema>;

export interface TemplateField {
  key: string;
  label: string;
  type: "text" | "date" | "number" | "textarea";
  required?: boolean;
  placeholder?: string;
  hint?: string;
}

export interface IssuanceTemplate {
  id: TemplateId;
  label: string;
  documentTitle: string;
  description: string;
  orgKinds: ("university" | "training" | "professional-body" | "employer")[];
  fields: TemplateField[];
  /** Default validity in years from issue (undefined = no expiry). */
  validityYears?: number;
  build(v: Record<string, string>): Achievement;
}

const lines = (s: string | undefined) =>
  (s ?? "")
    .split("\n")
    .map((l) => l.trim())
    .filter(Boolean);

export const TEMPLATES: IssuanceTemplate[] = [
  {
    id: "university-degree",
    label: "University degree certificate",
    documentTitle: "Degree Certificate",
    description: "A bachelor's, master's or doctoral award.",
    orgKinds: ["university"],
    fields: [
      { key: "title", label: "Award title", type: "text", required: true, placeholder: "Bachelor of Science in Applied Computing" },
      { key: "level", label: "Level", type: "text", required: true, placeholder: "Bachelor" },
      { key: "fieldOfStudy", label: "Field of study", type: "text", placeholder: "Applied Computing" },
      { key: "grade", label: "Classification", type: "text", placeholder: "First Class" },
      { key: "awardedOn", label: "Awarded on", type: "date", required: true },
    ],
    build: (v) => ({ kind: "degree", title: v.title, level: v.level || undefined, fieldOfStudy: v.fieldOfStudy || undefined, grade: v.grade || undefined, awardedOn: v.awardedOn }),
  },
  {
    id: "academic-transcript",
    label: "Academic transcript",
    documentTitle: "Academic Transcript",
    description: "Programme with module results, one per line as “Module — Result”.",
    orgKinds: ["university", "training"],
    fields: [
      { key: "title", label: "Programme", type: "text", required: true, placeholder: "BSc Applied Computing" },
      { key: "modules", label: "Modules and results", type: "textarea", required: true, placeholder: "Algorithms — 72\nApplied Cryptography — 81", hint: "One per line: Module — Result (max 20)" },
      { key: "awardedOn", label: "Transcript date", type: "date", required: true },
    ],
    build: (v) => ({
      kind: "transcript",
      title: v.title,
      awardedOn: v.awardedOn,
      details: lines(v.modules)
        .slice(0, 20)
        .map((l) => {
          const [label, ...rest] = l.split(/\s+[—-]\s+/);
          return { label: label.slice(0, 60) || "Module", value: (rest.join(" — ") || "—").slice(0, 200) };
        }),
    }),
  },
  {
    id: "professional-certification",
    label: "Professional certification",
    documentTitle: "Certificate of Professional Certification",
    description: "A certification that expires and must be renewed.",
    orgKinds: ["professional-body", "training"],
    validityYears: 3,
    fields: [
      { key: "title", label: "Certification", type: "text", required: true, placeholder: "Certified Records Practitioner" },
      { key: "level", label: "Level", type: "text", placeholder: "Practitioner" },
      { key: "awardedOn", label: "Certified on", type: "date", required: true },
    ],
    build: (v) => ({ kind: "professional-certification", title: v.title, level: v.level || undefined, awardedOn: v.awardedOn }),
  },
  {
    id: "course-completion",
    label: "Course completion certificate",
    documentTitle: "Certificate of Completion",
    description: "Completion of a course or workshop.",
    orgKinds: ["training", "university"],
    fields: [
      { key: "title", label: "Course", type: "text", required: true, placeholder: "Applied Cryptography Workshop" },
      { key: "hours", label: "Hours", type: "number", placeholder: "24" },
      { key: "awardedOn", label: "Completed on", type: "date", required: true },
    ],
    build: (v) => ({ kind: "course-completion", title: v.title, awardedOn: v.awardedOn, details: v.hours ? [{ label: "Hours", value: String(Math.max(0, Math.min(10000, Number(v.hours) || 0))) }] : undefined }),
  },
  {
    id: "employment-verification",
    label: "Employment verification certificate",
    documentTitle: "Employment Verification",
    description: "Confirms a (fictional) role and period of employment.",
    orgKinds: ["employer"],
    validityYears: 1,
    fields: [
      { key: "title", label: "Role", type: "text", required: true, placeholder: "Junior Data Analyst" },
      { key: "fieldOfStudy", label: "Department", type: "text", placeholder: "Analytics" },
      { key: "startDate", label: "Employment start", type: "date", required: true },
      { key: "endDate", label: "Employment end", type: "date", hint: "Leave empty if current" },
      { key: "awardedOn", label: "Statement date", type: "date", required: true },
    ],
    build: (v) => ({
      kind: "employment-verification",
      title: v.title,
      fieldOfStudy: v.fieldOfStudy || undefined,
      awardedOn: v.awardedOn,
      details: [
        { label: "Employment start", value: v.startDate },
        { label: "Employment end", value: v.endDate || "Current" },
      ],
    }),
  },
];

export const templateById = (id: TemplateId) => TEMPLATES.find((t) => t.id === id)!;

/** Removes undefined members so canonicalisation never sees `undefined`. */
export function prune<T>(v: T): T {
  if (Array.isArray(v)) return v.map(prune) as T;
  if (v && typeof v === "object") {
    return Object.fromEntries(Object.entries(v).filter(([, x]) => x !== undefined).map(([k, x]) => [k, prune(x)])) as T;
  }
  return v;
}
