function pow10(exp: number): bigint {
  let result = BigInt(1);
  const ten = BigInt(10);
  for (let i = 0; i < exp; i += 1) {
    result *= ten;
  }
  return result;
}

export function formatUsdcAmount(atomicAmount: string, decimals = 6): string {
  const value = BigInt(atomicAmount);
  const scale = pow10(decimals);
  const whole = value / scale;
  const fraction = value % scale;
  if (decimals <= 0) {
    return whole.toLocaleString("en-US");
  }
  const fullFraction = fraction.toString().padStart(decimals, "0");
  const trimmed = fullFraction.replace(/0+$/, "");
  const minFractionDigits = Math.min(2, decimals);
  const displayFraction =
    trimmed.length >= minFractionDigits ? trimmed : fullFraction.slice(0, minFractionDigits);
  return `${whole.toLocaleString("en-US")}.${displayFraction}`;
}

export function formatSlashPercent(slashBps: number): string {
  const pct = slashBps / 100;
  return Number.isInteger(pct) ? `${pct}%` : `${pct.toFixed(2)}%`;
}

export function formatDurationFriendly(seconds: number): string {
  if (seconds < 60) return seconds === 1 ? "1 second" : `${seconds} seconds`;
  if (seconds < 3600) {
    const minutes = Math.floor(seconds / 60);
    return minutes === 1 ? "1 minute" : `${minutes} minutes`;
  }
  const hours = Math.round(seconds / 3600);
  if (hours >= 24 && hours % 24 === 0) {
    const days = hours / 24;
    return days === 1 ? "1 day" : `${days} days`;
  }
  return hours === 1 ? "1 hour" : `${hours} hours`;
}

export function shortenSolanaAddress(address: string, head = 4, tail = 4): string {
  if (address.length <= head + tail + 3) {
    return address;
  }
  return `${address.slice(0, head)}...${address.slice(-tail)}`;
}

// Formats an ISO timestamp into readable "Fri, Jan 15 · 07:00" in the user's local timezone.
export function formatDayAndTime(iso: string, timeZone?: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) {
    return iso;
  }
  const dayPart = new Intl.DateTimeFormat("en-US", {
    weekday: "short",
    month: "short",
    day: "numeric",
    timeZone,
  }).format(date);

  const timePart = new Intl.DateTimeFormat("en-US", {
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
    timeZone,
  }).format(date);

  return `${dayPart} · ${timePart}`;
}

export function formatUtcDayAndTime(iso: string): string {
  return `${formatDayAndTime(iso, "UTC")} UTC`;
}

export function formatRelativeTime(targetIso: string, referenceIso?: string): string {
  const target = new Date(targetIso).getTime();
  const now = referenceIso ? new Date(referenceIso).getTime() : Date.now();
  if (Number.isNaN(target) || Number.isNaN(now)) {
    return "";
  }
  const diffSec = Math.floor((target - now) / 1000);
  if (diffSec <= 0) {
    return "Deadline passed";
  }
  const days = Math.floor(diffSec / 86400);
  const hours = Math.floor((diffSec % 86400) / 3600);
  if (days > 0) {
    return days === 1 ? "1 day left" : `${days} days left`;
  }
  if (hours > 0) {
    return hours === 1 ? "1 hour left" : `${hours} hours left`;
  }
  const minutes = Math.max(1, Math.floor((diffSec % 3600) / 60));
  return minutes === 1 ? "1 min left" : `${minutes} mins left`;
}
