import Link from "next/link";
import { LEARN_URL, REPO_URL } from "../../lib/site";

export function SiteFooter() {
  return (
    <footer className="site-footer">
      <div className="footer-inner">
        <p>Solana Devnet with Test USDC. No real funds move through this pilot.</p>
        <ul className="footer-links">
          <li>
            <Link href="/docs">Docs</Link>
          </li>
          <li>
            <a href={LEARN_URL}>Lock-In Learn</a>
          </li>
          <li>
            <a href={REPO_URL}>GitHub</a>
          </li>
          <li>
            <Link href="/console/sign-in">Partner sign-in</Link>
          </li>
        </ul>
      </div>
    </footer>
  );
}
