import Link from "next/link";
import { LEARN_URL, REPO_URL } from "../../lib/site";

export function SiteFooter() {
  return (
    <footer className="site-footer">
      <p>Solana Devnet with Test USDC. No real funds move through this pilot.</p>
      <ul className="footer-links">
        <li>
          <Link href="/docs">Docs</Link>
        </li>
        <li>
          <a href={LEARN_URL}>Lock-In Learn</a>
        </li>
        <li>
          <a href={REPO_URL}>Source on GitHub</a>
        </li>
      </ul>
    </footer>
  );
}
