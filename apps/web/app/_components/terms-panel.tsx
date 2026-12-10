"use client";

import type { ReactNode } from "react";
import { formatDurationFriendly, formatSlashPercent, formatUsdcAmount } from "../../lib/format";
import type { Cohort } from "../../lib/policy";
import { ClockIcon, CoinsIcon, FlagIcon, LockIcon, ScaleIcon, UnlockIcon } from "./icons";
import { InfoTip } from "./info-tip";
import { CourseSubmissionDeadline } from "./ui-primitives";

interface TermsRowProps {
  icon: ReactNode;
  tint: string;
  label: string;
  note?: ReactNode;
  value: ReactNode;
}

function TermsRow({ icon, tint, label, note, value }: TermsRowProps) {
  return (
    <li className="terms-row">
      <span className={`icon-chip icon-chip-sm ${tint}`} aria-hidden="true">
        {icon}
      </span>
      <span className="terms-row-main">
        <span className="terms-row-top">
          <span className="terms-row-label">
            {label}
            {note && <InfoTip label={label}>{note}</InfoTip>}
          </span>
          <span className="terms-row-value">{value}</span>
        </span>
      </span>
    </li>
  );
}

/**
 * "What's on the line": every money and time term a learner agrees to, read from policy data
 * (DESIGN.md 7). Shown before any wallet prompt.
 */
export function TermsPanel({
  cohort,
  cutoffAt,
  title = "What's on the line",
  headingLevel = "h2",
  footer,
}: {
  cohort: Cohort;
  cutoffAt?: string;
  title?: string;
  headingLevel?: "h2" | "h3";
  footer?: ReactNode;
}) {
  const amount = (atomic: string) => `${formatUsdcAmount(atomic, cohort.decimals)} Test USDC`;
  const preview = cohort.openingPreview;
  const Heading = headingLevel;

  return (
    <aside className="terms-panel" aria-label={title}>
      <Heading className="panel-h3">{title}</Heading>
      <ul className="terms-list">
        <TermsRow
          icon={<LockIcon width={16} height={16} />}
          tint="tint-butter"
          label="Deposit you lock"
          note="Held in escrow on Devnet, not by Lock-In."
          value={amount(preview.principal)}
        />
        {cohort.hybrid && (
          <TermsRow
            icon={<CoinsIcon width={16} height={16} />}
            tint="tint-lilac"
            label="Course price"
            note="Held until the result, then paid to the creator. Returned if the course is cancelled."
            value={amount(cohort.hybrid.price)}
          />
        )}
        <TermsRow
          icon={<UnlockIcon width={16} height={16} />}
          tint="tint-mint"
          label="If you pass"
          note={
            cohort.openCourse
              ? `Full refund plus a ${amount(cohort.openCourse.bonus)} bonus.`
              : cohort.hybrid
                ? `Full refund plus ${amount(cohort.hybrid.cashback)} cashback.`
                : "Full refund."
          }
          value={`${amount(preview.passRefund)} back`}
        />
        <TermsRow
          icon={<CoinsIcon width={16} height={16} />}
          tint="tint-rose"
          label="If you do not pass"
          note={`${amount(preview.failSlash)} (${formatSlashPercent(cohort.slashBps)}) is deducted, only after your retake and appeal.`}
          value={`${amount(preview.failRefund)} back`}
        />
        <TermsRow
          icon={<ClockIcon width={16} height={16} />}
          tint="tint-sky"
          label="Submit by"
          note={cohort.selfPaced ? "Counted from the moment you lock. One extension allowed." : "Local time. Hover or focus for UTC."}
          value={<CourseSubmissionDeadline cohort={cohort} cutoffAt={cutoffAt} />}
        />
        <TermsRow
          icon={<ScaleIcon width={16} height={16} />}
          tint="tint-lilac"
          label="Review"
          note="If the review is late, you get a full refund."
          value={`within ${formatDurationFriendly(cohort.reviewSeconds)}`}
        />
        <TermsRow
          icon={<FlagIcon width={16} height={16} />}
          tint="tint-apricot"
          label="Appeal"
          note="A different reviewer rechecks your work."
          value={`${formatDurationFriendly(cohort.appealSeconds)} to ask`}
        />
      </ul>
      {footer}
    </aside>
  );
}
