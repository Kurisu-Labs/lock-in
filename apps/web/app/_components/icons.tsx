import type { SVGProps } from "react";

type IconProps = SVGProps<SVGSVGElement>;

function baseProps(props: IconProps): IconProps {
  return {
    width: 20,
    height: 20,
    viewBox: "0 0 20 20",
    fill: "none",
    stroke: "currentColor",
    strokeWidth: 1.75,
    strokeLinecap: "square",
    strokeLinejoin: "miter",
    ...props,
  };
}

export function LockIcon(props: IconProps) {
  return (
    <svg aria-hidden="true" {...baseProps(props)}>
      <rect x="4" y="9" width="12" height="8" rx="1.5" />
      <path d="M7 9V6.5a3 3 0 0 1 6 0V9" />
    </svg>
  );
}

export function UnlockIcon(props: IconProps) {
  return (
    <svg aria-hidden="true" {...baseProps(props)}>
      <rect x="4" y="9" width="12" height="8" rx="1.5" />
      <path d="M7 9V6.5a3 3 0 0 1 5.7-1.2" />
    </svg>
  );
}

export function CheckCircleIcon(props: IconProps) {
  return (
    <svg aria-hidden="true" {...baseProps(props)}>
      <circle cx="10" cy="10" r="7.5" />
      <path d="M6.8 10.2 9 12.4 13.4 7.8" />
    </svg>
  );
}

export function AlertIcon(props: IconProps) {
  return (
    <svg aria-hidden="true" {...baseProps(props)}>
      <path d="M10 3.2 17.5 16.5H2.5L10 3.2Z" />
      <path d="M10 8v4" />
      <path d="M10 14.3h.01" />
    </svg>
  );
}

export function InfoIcon(props: IconProps) {
  return (
    <svg aria-hidden="true" {...baseProps(props)}>
      <circle cx="10" cy="10" r="7.5" />
      <path d="M10 9v4.5" />
      <path d="M10 6.5h.01" />
    </svg>
  );
}

export function CopyIcon(props: IconProps) {
  return (
    <svg aria-hidden="true" {...baseProps(props)}>
      <rect x="7" y="7" width="9" height="9" rx="1" />
      <path d="M13 7V4.5A.5.5 0 0 0 12.5 4h-8a.5.5 0 0 0-.5.5v8a.5.5 0 0 0 .5.5H7" />
    </svg>
  );
}

export function SunIcon(props: IconProps) {
  return (
    <svg aria-hidden="true" {...baseProps(props)}>
      <circle cx="10" cy="10" r="3.5" />
      <path d="M10 2.5v2M10 15.5v2M2.5 10h2M15.5 10h2M4.7 4.7l1.4 1.4M13.9 13.9l1.4 1.4M15.3 4.7l-1.4 1.4M6.1 13.9l-1.4 1.4" />
    </svg>
  );
}

export function MoonIcon(props: IconProps) {
  return (
    <svg aria-hidden="true" {...baseProps(props)}>
      <path d="M15.5 11.8A6 6 0 0 1 8.2 4.5a6.5 6.5 0 1 0 7.3 7.3Z" />
    </svg>
  );
}

export function MenuIcon(props: IconProps) {
  return (
    <svg aria-hidden="true" {...baseProps(props)}>
      <path d="M3.5 5.5h13M3.5 10h13M3.5 14.5h13" />
    </svg>
  );
}

export function CloseIcon(props: IconProps) {
  return (
    <svg aria-hidden="true" {...baseProps(props)}>
      <path d="M5 5l10 10M15 5 5 15" />
    </svg>
  );
}

export function SlidersIcon(props: IconProps) {
  return (
    <svg aria-hidden="true" {...baseProps(props)}>
      <path d="M3.5 6h13M3.5 10h13M3.5 14h13" />
      <circle cx="7" cy="6" r="1.5" fill="currentColor" />
      <circle cx="13" cy="10" r="1.5" fill="currentColor" />
      <circle cx="9" cy="14" r="1.5" fill="currentColor" />
    </svg>
  );
}

export function RefreshIcon(props: IconProps) {
  return (
    <svg aria-hidden="true" {...baseProps(props)}>
      <path d="M16 10a6 6 0 1 1-1.6-4.1" />
      <path d="M16 4v3.5h-3.5" />
    </svg>
  );
}

export function UserIcon(props: IconProps) {
  return (
    <svg aria-hidden="true" {...baseProps(props)}>
      <circle cx="10" cy="6.8" r="3" />
      <path d="M4.2 16.5c.8-3 2.9-4.5 5.8-4.5s5 1.5 5.8 4.5" strokeLinecap="round" />
    </svg>
  );
}

export function ExternalLinkIcon(props: IconProps) {
  return (
    <svg aria-hidden="true" {...baseProps(props)}>
      <path d="M11 4h5v5" />
      <path d="M9.5 10.5 16 4" />
      <path d="M14.5 11.5v4a1 1 0 0 1-1 1h-9a1 1 0 0 1-1-1v-9a1 1 0 0 1 1-1h4" />
    </svg>
  );
}
