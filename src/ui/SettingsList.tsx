import type { ReactNode } from "react";

/**
 * Settings page building blocks: a titled section holding one card of rows.
 * Hierarchy comes from spacing and type, not extra boxes or pills.
 */
export function SettingsSection({
  title,
  titleId,
  action,
  children,
  className = "",
}: {
  title: string;
  titleId?: string;
  /** Optional quiet control at the right of the section title. */
  action?: ReactNode;
  children: ReactNode;
  className?: string;
}) {
  return (
    <section
      aria-labelledby={titleId}
      aria-label={titleId ? undefined : title}
      className={`space-y-2 ${className}`.trim()}
    >
      <div className="flex items-center justify-between gap-2 px-1 min-h-[32px]">
        <h2
          id={titleId}
          className="text-label-sm font-semibold uppercase tracking-wider text-light-on-surface-muted"
        >
          {title}
        </h2>
        {action}
      </div>
      <div className="bg-light-surface-card border border-warm-stone rounded-xl divide-y divide-warm-stone">
        {children}
      </div>
    </section>
  );
}

/** One row: optional leading icon, title + one-line description, trailing control. */
export function SettingsRow({
  icon,
  title,
  description,
  trailing,
  children,
  tone = "default",
}: {
  icon?: ReactNode;
  title: ReactNode;
  description?: ReactNode;
  trailing?: ReactNode;
  /** Extra content under the row (forms, expanded panels). */
  children?: ReactNode;
  tone?: "default" | "danger";
}) {
  return (
    <div className="px-4 py-3.5 space-y-3">
      <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
        {icon && (
          <span className="w-9 h-9 rounded-full bg-light-surface-subtle flex items-center justify-center shrink-0 text-light-on-surface">
            {icon}
          </span>
        )}
        <div className="min-w-0 flex-1 basis-[12rem]">
          <div
            className={`text-body-md font-semibold ${
              tone === "danger" ? "text-light-error" : "text-light-on-surface"
            }`}
          >
            {title}
          </div>
          {description && (
            <div className="text-body-sm text-light-on-surface-muted mt-0.5">
              {description}
            </div>
          )}
        </div>
        {trailing && <div className="shrink-0 ml-auto">{trailing}</div>}
      </div>
      {children}
    </div>
  );
}
