"use client";

import Link from "next/link";
import type { ReactNode } from "react";
import { formatDurationFriendly, formatUsdcAmount } from "../../lib/format";
import { COURSE_2_PUBLIC_SUMMARY, isCourse2Accessible } from "../../lib/learning-path";
import {
  type Cohort,
  DEFAULT_COURSE_SLUG,
  PUBLISHED_COURSES,
  getEnrollmentWindow,
} from "../../lib/policy";
import { StatusChip, type StatusView, commitmentStatus } from "./commitment-status";
import { AlertIcon, BookIcon, ClockIcon, LockIcon, SealIcon, UnlockIcon } from "./icons";
import { useMockApp } from "./mock-provider";

/** One cue color per course type, reused on cards, the course header, and icon chips. */
export function courseTint(cohort: Pick<Cohort, "openCourse" | "hybrid">): string {
  if (cohort.openCourse) return "tint-mint";
  if (cohort.hybrid) return "tint-rose";
  return "tint-sky";
}

export const LAB_TINT = "tint-lilac";

interface CourseCardProps {
  tint: string;
  href: string;
  band: string;
  bandStatus?: StatusView | null;
  title: string;
  summary: string;
  meta: { icon: ReactNode; text: string }[];
  note?: string | null;
  muted?: boolean;
}

/** One link per card (DESIGN.md 7): the course page holds every action. */
export function CourseCard({ tint, href, band, bandStatus, title, summary, meta, note, muted }: CourseCardProps) {
  return (
    <article className={`card card-link course-card ${tint}${muted ? " course-card-locked" : ""}`}>
      <div className="course-card-band">
        <span>{band}</span>
        {bandStatus && <StatusChip status={bandStatus} />}
      </div>
      <div className="course-card-body">
        <h3 className="course-card-title">
          <Link href={href} className="stretched-link">
            {title}
          </Link>
        </h3>
        <p className="course-card-summary">{summary}</p>
        {note && <p className="meta-text">{note}</p>}
      </div>
      <div className="course-card-meta">
        {meta.map((item) => (
          <span key={item.text} className="course-card-meta-item">
            {item.icon}
            {item.text}
          </span>
        ))}
      </div>
    </article>
  );
}

const META_ICON = { width: 16, height: 16 };

export function CourseCatalogGrid() {
  const {
    mode,
    course: liveCourse,
    scenario,
    learningPathAccess: pathAccess,
    learningPathLoading,
    enrollmentPaused,
  } = useMockApp();
  if (!liveCourse) return null;

  const activeCommitment = scenario.data?.commitment ?? null;
  const catalogItems =
    mode === "live"
      ? PUBLISHED_COURSES.map((item) =>
          item.slug === DEFAULT_COURSE_SLUG ? { ...item, course: liveCourse } : item,
        )
      : PUBLISHED_COURSES;
  const course2Unlocked = !learningPathLoading && isCourse2Accessible(pathAccess);

  let course2Status: StatusView | null = null;
  if (learningPathLoading) {
    course2Status = null;
  } else if (pathAccess.kind === "unauthenticated") {
    course2Status = { label: "Sign in to check", tone: "neutral", icon: <LockIcon width={14} height={14} /> };
  } else if (pathAccess.kind === "unavailable") {
    course2Status = { label: "Status unavailable", tone: "danger", icon: <AlertIcon width={14} height={14} /> };
  } else if (course2Unlocked) {
    course2Status = { label: "Available", tone: "info", icon: <UnlockIcon width={14} height={14} /> };
  } else {
    course2Status = {
      label: `Needs ${COURSE_2_PUBLIC_SUMMARY.prerequisiteCourseTitle}`,
      tone: "neutral",
      icon: <LockIcon width={14} height={14} />,
    };
  }

  return (
    <div className="course-grid">
      {catalogItems.map((item) => {
        const { cohort } = item.course;
        const principal = formatUsdcAmount(cohort.openingPreview.principal, cohort.decimals);
        const duration =
          mode === "mock"
            ? item.durationLabel
            : cohort.selfPaced
              ? formatDurationFriendly(cohort.selfPaced.courseDurationSeconds)
              : null;
        const enrollmentWindow = mode === "live" ? getEnrollmentWindow(cohort, Date.now()) : "open";
        const note = activeCommitment
          ? null
          : enrollmentWindow === "closed"
            ? "Enrollment is closed for this class."
            : enrollmentWindow === "upcoming"
              ? "Enrollment opens soon."
              : enrollmentPaused
                ? "New deposits are paused for now."
                : cohort.openCourse?.canReserveBonus === false
                  ? "New deposits wait until the bonus pool is funded."
                  : null;
        const band = cohort.openCourse ? "Open course" : cohort.hybrid ? "Paid course" : "Invited class";

        return (
          <CourseCard
            key={item.slug}
            tint={courseTint(cohort)}
            href={item.coursePath}
            band={band}
            bandStatus={activeCommitment ? commitmentStatus(activeCommitment) : null}
            title={item.course.title}
            summary={item.course.description}
            note={note}
            meta={[
              { icon: <LockIcon {...META_ICON} />, text: `${principal} Test USDC deposit` },
              { icon: <BookIcon {...META_ICON} />, text: `${item.lessonsCount} lessons` },
              ...(duration ? [{ icon: <ClockIcon {...META_ICON} />, text: duration }] : []),
              ...(cohort.openCourse
                ? [
                    {
                      icon: <SealIcon {...META_ICON} />,
                      text: `${formatUsdcAmount(cohort.openCourse.bonus, cohort.decimals)} bonus on pass`,
                    },
                  ]
                : []),
            ]}
          />
        );
      })}

      <CourseCard
        tint={LAB_TINT}
        href={COURSE_2_PUBLIC_SUMMARY.coursePath}
        band="Lab"
        bandStatus={course2Status}
        title={COURSE_2_PUBLIC_SUMMARY.title}
        summary={COURSE_2_PUBLIC_SUMMARY.description}
        muted={!course2Unlocked}
        meta={[
          { icon: <BookIcon {...META_ICON} />, text: `${COURSE_2_PUBLIC_SUMMARY.exerciseCount} lab exercises` },
          { icon: <ClockIcon {...META_ICON} />, text: COURSE_2_PUBLIC_SUMMARY.durationLabel },
          { icon: <UnlockIcon {...META_ICON} />, text: "No deposit" },
        ]}
      />
    </div>
  );
}
