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

export function ClockIcon(props: IconProps) {
  return (
    <svg aria-hidden="true" {...baseProps(props)}>
      <circle cx="10" cy="10" r="7.5" />
      <path d="M10 5.8V10l2.8 1.8" />
    </svg>
  );
}

export function CalendarIcon(props: IconProps) {
  return (
    <svg aria-hidden="true" {...baseProps(props)}>
      <rect x="3" y="4.5" width="14" height="12.5" rx="1" />
      <path d="M3 8.5h14M7 2.8v3.4M13 2.8v3.4" />
    </svg>
  );
}

export function BookIcon(props: IconProps) {
  return (
    <svg aria-hidden="true" {...baseProps(props)}>
      <path d="M10 5.5C8.5 4.3 6.4 3.8 3 4v11c3.4-.2 5.5.3 7 1.5 1.5-1.2 3.6-1.7 7-1.5V4c-3.4-.2-5.5.3-7 1.5Z" />
      <path d="M10 5.5v11" />
    </svg>
  );
}

export function ChecklistIcon(props: IconProps) {
  return (
    <svg aria-hidden="true" {...baseProps(props)}>
      <path d="M3.5 5.5 5 7l2.5-2.5M3.5 12.5 5 14l2.5-2.5" />
      <path d="M10 6h6.5M10 13h6.5" />
    </svg>
  );
}

export function ClipboardIcon(props: IconProps) {
  return (
    <svg aria-hidden="true" {...baseProps(props)}>
      <rect x="4" y="4" width="12" height="13.5" rx="1" />
      <path d="M7.5 2.8h5v2.6h-5zM7 9.5h6M7 13h4" />
    </svg>
  );
}

export function UploadIcon(props: IconProps) {
  return (
    <svg aria-hidden="true" {...baseProps(props)}>
      <path d="M10 13V3.8M6.5 7 10 3.5 13.5 7" />
      <path d="M3.5 12.5v4h13v-4" />
    </svg>
  );
}

export function ScaleIcon(props: IconProps) {
  return (
    <svg aria-hidden="true" {...baseProps(props)}>
      <path d="M10 3v14M6 17h8M4 6h12" />
      <path d="M4 6 2 11h4L4 6ZM16 6l-2 5h4l-2-5Z" />
    </svg>
  );
}

export function FlagIcon(props: IconProps) {
  return (
    <svg aria-hidden="true" {...baseProps(props)}>
      <path d="M4.5 17.5V3" />
      <path d="M4.5 3.8h10l-2.2 3.6 2.2 3.6h-10" />
    </svg>
  );
}

export function CoinsIcon(props: IconProps) {
  return (
    <svg aria-hidden="true" {...baseProps(props)}>
      <ellipse cx="8" cy="6" rx="5" ry="2.2" />
      <path d="M3 6v3.5c0 1.2 2.2 2.2 5 2.2M3 9.5V13c0 1.2 2.2 2.2 5 2.2" />
      <ellipse cx="13" cy="12" rx="4" ry="1.8" />
      <path d="M9 12v2.8c0 1 1.8 1.8 4 1.8s4-.8 4-1.8V12" />
    </svg>
  );
}

export function SealIcon(props: IconProps) {
  return (
    <svg aria-hidden="true" {...baseProps(props)}>
      <circle cx="10" cy="8" r="5" />
      <path d="m7.8 8 1.5 1.5 2.9-3" />
      <path d="M7 12.4 6 18l4-2 4 2-1-5.6" />
    </svg>
  );
}

export function RouteIcon(props: IconProps) {
  return (
    <svg aria-hidden="true" {...baseProps(props)}>
      <circle cx="5" cy="15" r="2" />
      <circle cx="15" cy="5" r="2" />
      <path d="M7 15h5.5a2.5 2.5 0 0 0 0-5h-5a2.5 2.5 0 0 1 0-5H13" />
    </svg>
  );
}

export function SummitIcon(props: IconProps) {
  return (
    <svg aria-hidden="true" {...baseProps(props)}>
      <path d="M2.5 17 8 8l3 4.5 2-3 4.5 7.5Z" />
      <path d="M8 8V2.8h4.5L11 4.4l1.5 1.6H8" />
    </svg>
  );
}

export function WalletIcon(props: IconProps) {
  return (
    <svg aria-hidden="true" {...baseProps(props)}>
      <path d="M15.5 6V4H4.5a1.5 1.5 0 0 0 0 3" />
      <rect x="3" y="6" width="14" height="10.5" rx="1" />
      <path d="M13 11.3h1.5" />
    </svg>
  );
}

export function CrossCircleIcon(props: IconProps) {
  return (
    <svg aria-hidden="true" {...baseProps(props)}>
      <circle cx="10" cy="10" r="7.5" />
      <path d="m7.3 7.3 5.4 5.4M12.7 7.3l-5.4 5.4" />
    </svg>
  );
}

export function CheckIcon(props: IconProps) {
  return (
    <svg aria-hidden="true" {...baseProps(props)}>
      <path d="m4.5 10.3 3.6 3.6 7.4-7.6" />
    </svg>
  );
}

export function ChevronDownIcon(props: IconProps) {
  return (
    <svg aria-hidden="true" {...baseProps(props)}>
      <path d="m5.5 8 4.5 4.5L14.5 8" />
    </svg>
  );
}

export function ArrowLeftIcon(props: IconProps) {
  return (
    <svg aria-hidden="true" {...baseProps(props)}>
      <path d="M16 10H4.5M9 5.5 4.5 10 9 14.5" />
    </svg>
  );
}

export function HomeIcon(props: IconProps) {
  return (
    <svg aria-hidden="true" {...baseProps(props)}>
      <path d="M3 9 10 3.5 17 9v8h-4.5v-5h-5v5H3Z" />
    </svg>
  );
}

export function DashboardIcon(props: IconProps) {
  return (
    <svg aria-hidden="true" {...baseProps(props)}>
      <rect x="3" y="3" width="6" height="8" />
      <rect x="11" y="3" width="6" height="5" />
      <rect x="11" y="10" width="6" height="7" />
      <rect x="3" y="13" width="6" height="4" />
    </svg>
  );
}

export function PlusIcon(props: IconProps) {
  return (
    <svg aria-hidden="true" {...baseProps(props)}>
      <path d="M10 4v12M4 10h12" />
    </svg>
  );
}

export function KeyIcon(props: IconProps) {
  return (
    <svg aria-hidden="true" {...baseProps(props)}>
      <circle cx="6.5" cy="13.5" r="3.5" />
      <path d="M9 11 16.5 3.5M13.5 6.5l2 2M11.5 8.5l1.5 1.5" />
    </svg>
  );
}

export function SendIcon(props: IconProps) {
  return (
    <svg aria-hidden="true" {...baseProps(props)}>
      <path d="M3 10 17 3.5 13 17l-3-5.5Z" />
      <path d="m10 11.5 7-8" />
    </svg>
  );
}

export function UserPlusIcon(props: IconProps) {
  return (
    <svg aria-hidden="true" {...baseProps(props)}>
      <circle cx="8" cy="7" r="3" />
      <path d="M2.5 16.5c.8-3 2.7-4.5 5.5-4.5 1.5 0 2.7.4 3.6 1.2M15 11v5M12.5 13.5h5" />
    </svg>
  );
}
