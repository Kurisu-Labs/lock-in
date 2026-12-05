import Link from "next/link";
import { TopNavBar } from "./_components/app-shell";

export default function NotFoundPage() {
  return (
    <section className="panel panel-hero panel-hero-compact stack-md" aria-labelledby="not-found-heading">
      <TopNavBar variant="hero" />

      <h1 id="not-found-heading" className="display-md">
        Page not found
      </h1>
      <p className="prose">
        The page or course you requested does not exist in this pilot.
      </p>
      <div className="action-row">
        <Link href="/courses" className="btn btn-primary">
          Browse courses
        </Link>
        <Link href="/" className="btn btn-tertiary">
          Back to home
        </Link>
      </div>
    </section>
  );
}
