export interface BrandLogoProps {
  size?: number;
  className?: string;
}

export function BrandLogo({ size = 24, className = "" }: BrandLogoProps) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 32 32"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      aria-hidden="true"
      className={`flex-shrink-0 ${className}`.trim()}
    >
      <rect width="32" height="32" rx="8" fill="var(--color-obsidian)" />
      {/* Upper-left split half */}
      <path
        d="M9 11.5C9 10.1193 10.1193 9 11.5 9H21.5L17.5 14.5H11.5C10.1193 14.5 9 13.3807 9 12V11.5Z"
        fill="var(--color-on-obsidian)"
      />
      {/* Lower-right split half */}
      <path
        d="M23 20.5C23 21.8807 21.8807 23 20.5 23H10.5L14.5 17.5H20.5C21.8807 17.5 23 18.6193 23 20V20.5Z"
        fill="var(--color-on-obsidian)"
      />
      {/* Precision emerald settlement dot */}
      <circle cx="21.25" cy="11.75" r="2.1" fill="var(--color-emerald)" />
    </svg>
  );
}
