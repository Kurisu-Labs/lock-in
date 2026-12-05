import { notFound } from "next/navigation";
import { PUBLISHED_COURSES, getCourseBySlug } from "../../../lib/policy";
import { CourseWorkspace } from "./course-workspace";

export function generateStaticParams() {
  return PUBLISHED_COURSES.map((item) => ({ slug: item.slug }));
}

export default async function CoursePage({
  params,
}: {
  params: Promise<{ slug: string }>;
}) {
  const { slug } = await params;
  const courseItem = getCourseBySlug(slug);
  if (!courseItem) {
    notFound();
  }

  return <CourseWorkspace courseItem={courseItem} />;
}
