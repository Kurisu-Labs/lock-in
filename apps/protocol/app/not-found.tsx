import Link from "next/link";

export default function NotFound() {
  return (
    <section className="panel" aria-labelledby="nf-title">
      <div className="narrow stack-md">
        <h1 id="nf-title" className="page-title">
          Page not found
        </h1>
        <p className="lead">This address does not match a page on the Protocol site.</p>
        <div className="btn-row">
          <Link href="/" className="btn btn-primary">
            Go to the Protocol home
          </Link>
          <Link href="/docs" className="btn btn-secondary">
            Open the integration guide
          </Link>
        </div>
      </div>
    </section>
  );
}
