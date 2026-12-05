/** Re-mounts on navigation: a short, reduced-motion-safe fade for route transitions. */
export default function AppTemplate({ children }: { children: React.ReactNode }) {
  return <div className="animate-rise">{children}</div>;
}
