import { Icon } from "./icons";

/** Loading, empty, error and success states. See docs/DESIGN_SYSTEM.md §7. */

export function Skeleton({ className = "h-4 w-full" }: { className?: string }) {
  return <div className={`animate-pulse rounded-md bg-surface-muted ${className}`} aria-hidden="true" />;
}

export function LoadingState({ label = "Loading" }: { label?: string }) {
  return (
    <div role="status" aria-live="polite" className="space-y-4">
      <span className="sr-only">{label}…</span>
      <Skeleton className="h-8 w-1/3" />
      <Skeleton className="h-4 w-2/3" />
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
        <Skeleton className="h-28" />
        <Skeleton className="h-28" />
        <Skeleton className="h-28" />
      </div>
      <Skeleton className="h-64" />
    </div>
  );
}

export function EmptyState({
  title,
  children,
  action,
  icon,
}: {
  title: string;
  children?: React.ReactNode;
  action?: React.ReactNode;
  icon?: React.ReactNode;
}) {
  return (
    <div className="flex flex-col items-center rounded-lg border border-dashed border-border-strong bg-surface px-6 py-12 text-center">
      <div className="mb-4 flex size-12 items-center justify-center rounded-full bg-surface-muted text-fg-muted">
        {icon ?? <Icon.Credential className="size-6" />}
      </div>
      <h3 className="font-display text-lg font-semibold">{title}</h3>
      {children ? <div className="mt-2 max-w-md text-sm text-fg-muted">{children}</div> : null}
      {action ? <div className="mt-5">{action}</div> : null}
    </div>
  );
}

export function ErrorState({ title, children, action }: { title: string; children?: React.ReactNode; action?: React.ReactNode }) {
  return (
    <div role="alert" className="rounded-lg border border-state-invalid/40 bg-surface p-5">
      <div className="flex items-start gap-3">
        <Icon.Alert className="mt-0.5 size-5 shrink-0 text-state-invalid" />
        <div>
          <h3 className="font-semibold">{title}</h3>
          {children ? <div className="mt-1 text-sm text-fg-muted">{children}</div> : null}
          {action ? <div className="mt-4">{action}</div> : null}
        </div>
      </div>
    </div>
  );
}

export function SuccessState({ title, children }: { title: string; children?: React.ReactNode }) {
  return (
    <div role="status" className="rounded-lg border border-state-verified/40 bg-surface p-5">
      <div className="flex items-start gap-3">
        <Icon.Check className="mt-0.5 size-5 shrink-0 text-state-verified" />
        <div>
          <h3 className="font-semibold">{title}</h3>
          {children ? <div className="mt-1 text-sm text-fg-muted">{children}</div> : null}
        </div>
      </div>
    </div>
  );
}
