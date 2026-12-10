import Image from "next/image";
import type { ReactNode } from "react";
import lockInSymbol from "../../../../design-system/assets/lock-in-symbol-1x1.png";

/** Centered sign-in card for the Console and Admin (design-system/pages/protocol.md 5.4). */
export function AuthCard({
  titleId,
  title,
  lead,
  children,
}: {
  titleId: string;
  title: string;
  lead: string;
  children: ReactNode;
}) {
  return (
    <section className="auth-card" aria-labelledby={titleId}>
      <Image src={lockInSymbol} alt="" width={40} height={40} className="auth-symbol" />
      <div className="stack-xs">
        <h1 id={titleId} className="h2">
          {title}
        </h1>
        <p className="meta">{lead}</p>
      </div>
      {children}
    </section>
  );
}
