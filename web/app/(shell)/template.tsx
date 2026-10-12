import type { ReactNode } from "react";

// Remounted on every navigation, unlike the layout, so each page rises in.
export default function ShellTemplate({ children }: { children: ReactNode }) {
  return <div className="page-enter">{children}</div>;
}
