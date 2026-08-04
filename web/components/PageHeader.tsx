import type { ReactNode } from "react";

export function PageHeader({
  title,
  description,
  actions,
}: {
  title: string;
  description?: string;
  actions?: ReactNode;
}) {
  return (
    <header className="page-header">
      <div className="page-header-text">
        <h1 className="text-page-title">{title}</h1>
        {description && <p className="text-description">{description}</p>}
      </div>
      {actions}
    </header>
  );
}
