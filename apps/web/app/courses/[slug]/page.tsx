import { notFound } from "next/navigation";
import { COURSE_2_SLUG } from "../../../lib/learning-path";
import { PUBLISHED_COURSES, getCourseBySlug } from "../../../lib/policy";
import { CourseWorkspace } from "./course-workspace";
import { TransactionLabWorkspace } from "./transaction-lab-workspace";

export function generateStaticParams() {
  return [
    ...PUBLISHED_COURSES.map((item) => ({ slug: item.slug })),
    { slug: COURSE_2_SLUG },
  ];
}

export default async function CoursePage({
  params,
}: {
  params: Promise<{ slug: string }>;
}) {
  const { slug } = await params;

  if (slug === COURSE_2_SLUG) {
    return <TransactionLabWorkspace />;
  }

  const courseItem = getCourseBySlug(slug);
  if (!courseItem) {
    notFound();
  }

  return <CourseWorkspace courseItem={courseItem} />;
}
