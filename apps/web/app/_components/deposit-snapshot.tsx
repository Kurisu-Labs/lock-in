"use client";

import { formatSlashPercent, formatUsdcAmount } from "../../lib/format";
import type { Cohort } from "../../lib/policy";
import { CoinsIcon, LockIcon, UnlockIcon } from "./icons";
import { InfoTip } from "./info-tip";

/** Three numbers a learner needs first: what they lock, what comes back on a pass, and on a miss. */
export function DepositSnapshot({ cohort }: { cohort: Cohort }) {
  const amount = (atomic: string) => formatUsdcAmount(atomic, cohort.decimals);
  const preview = cohort.openingPreview;
  const rows = [
    {
      key: "lock",
      tint: "tint-butter",
      icon: <LockIcon width={18} height={18} />,
      label: "You lock",
      value: amount(preview.principal),
      tip: "Held in a Devnet escrow, not by Lock-In. No platform fee.",
    },
    {
      key: "pass",
      tint: "tint-mint",
      icon: <UnlockIcon width={18} height={18} />,
      label: "Pass, you get back",
      value: amount(preview.passRefund),
      tip: cohort.openCourse
        ? `Plus a ${amount(cohort.openCourse.bonus)} Test USDC bonus.`
        : "Your full deposit, sent back to your wallet.",
    },
    {
      key: "miss",
      tint: "tint-rose",
      icon: <CoinsIcon width={18} height={18} />,
      label: "Miss, you get back",
      value: amount(preview.failRefund),
      tip: `${formatSlashPercent(cohort.slashBps)} is deducted, and only after your retake and appeal.`,
    },
  ];

  return (
    <aside className="snapshot" aria-label="Deposit at a glance">
      <ul className="snapshot-list">
        {rows.map((row) => (
          <li key={row.key} className="snapshot-row">
            <span className={`icon-chip ${row.tint}`} aria-hidden="true">
              {row.icon}
            </span>
            <span className="snapshot-label">
              {row.label}
              <InfoTip label={row.label}>{row.tip}</InfoTip>
            </span>
            <span className="snapshot-value">
              {row.value}
              <span className="snapshot-unit">Test USDC</span>
            </span>
          </li>
        ))}
      </ul>
    </aside>
  );
}
