import { Icon } from "@/components/ui/icons";
import { templateById } from "@/domain/policy/templates";

export interface NavItem {
  href: string;
  label: string;
  icon: (p: { className?: string }) => React.ReactNode;
  keywords?: string;
}

export const APP_NAV: { group: string; items: NavItem[] }[] = [
  {
    group: "Overview",
    items: [
      { href: "/app", label: "Dashboard", icon: Icon.Dashboard, keywords: "home overview metrics" },
      { href: "/app/activity", label: "Activity", icon: Icon.Activity, keywords: "log audit history" },
    ],
  },
  {
    group: "Credentials",
    items: [
      { href: "/app/credentials", label: "Credentials", icon: Icon.Credential, keywords: "list issued" },
      { href: "/app/issue", label: "Issue", icon: Icon.Issue, keywords: "create new sign" },
      { href: "/app/bulk-issue", label: "Bulk issuance", icon: Icon.Bulk, keywords: "csv batch many issue" },
      { href: "/app/wallet", label: "Wallet", icon: Icon.Wallet, keywords: "holder store" },
      { href: "/app/privacy-pass", label: "PrivacyPass", icon: Icon.Privacy, keywords: "selective disclosure share" },
    ],
  },
  {
    group: "Verification",
    items: [
      { href: "/app/verify", label: "Verify", icon: Icon.Verify, keywords: "check validate" },
      { href: "/app/bulk-verify", label: "Bulk verify", icon: Icon.Bulk, keywords: "batch many" },
      { href: "/app/privacy-pass/verify", label: "Verify PrivacyPass", icon: Icon.Privacy, keywords: "selective disclosure presentation merkle proof" },
      { href: "/app/reports", label: "Reports", icon: Icon.Report, keywords: "evidence pdf export" },
    ],
  },
  {
    group: "Rules & trust",
    items: [
      { href: "/app/policies", label: "Policies", icon: Icon.Policy, keywords: "rules policyengine" },
      { href: "/app/circuits", label: "Circuits", icon: Icon.Circuit, keywords: "netlist nand simulate tap-02" },
      { href: "/app/issuers", label: "Issuers", icon: Icon.Issuers, keywords: "trusted directory keys" },
    ],
  },
  {
    group: "System",
    items: [
      { href: "/app/organizations", label: "Organisations", icon: Icon.Building, keywords: "institutions switch tenant workspace" },
      { href: "/app/settings", label: "Settings", icon: Icon.Settings, keywords: "theme data erase preferences backup restore keys security notifications" },
    ],
  },
];

export const ALL_APP_ITEMS = APP_NAV.flatMap((g) => g.items);

/** Primary destinations for the mobile bottom bar (the rest live under More). */
export const BOTTOM_NAV = ["/app", "/app/credentials", "/app/verify", "/app/privacy-pass"] as const;

export function isActive(pathname: string, href: string) {
  return href === "/app" ? pathname === "/app" : pathname === href || pathname.startsWith(`${href}/`);
}

/** Breadcrumb trail for an app pathname, resolving demo record names. */
export function breadcrumbs(pathname: string): { href: string; label: string }[] {
  const parts = pathname.split("/").filter(Boolean); // ["app", ...]
  const trail = [{ href: "/app", label: "Dashboard" }];
  let href = "/app";
  for (let i = 1; i < parts.length; i++) {
    href += `/${parts[i]}`;
    const item = ALL_APP_ITEMS.find((n) => n.href === href);
    let label = item?.label;
    if (!label && parts[i - 1] === "policies") label = parts[i] === "editor" ? "Editor" : parts[i] === "demo" ? "Revocation demo" : (templateById(parts[i])?.name ?? "Not found");
    trail.push({ href, label: label ?? parts[i] });
  }
  return pathname === "/app" ? trail : trail;
}
