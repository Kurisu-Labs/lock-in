import { notFound } from "next/navigation";
import { PUBLISHED_COURSES, getCourseBySlug } from "../../../../lib/policy";
import { CourseRules } from "./course-rules";

export function generateStaticParams() {
  return PUBLISHED_COURSES.map((item) => ({ slug: item.slug }));
}

export default async function CourseRulesPage({
  params,
}: {
  params: Promise<{ slug: string }>;
}) {
  const { slug } = await params;
  const courseItem = getCourseBySlug(slug);
  if (!courseItem) {
    notFound();
  }

  return <CourseRules courseItem={courseItem} />;
}
