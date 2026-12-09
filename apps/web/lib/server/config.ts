export type AppMode = "mock" | "live";

export interface ServerConfig {
  mode: AppMode;
  cluster: "devnet";
  rpcUrl: string;
  programId: string;
  cohortAddress: string;
  testMint: string;
  appOrigin: string;
  databaseUrl: string;
  sessionSecret: string;
  reminderWebhookUrl: string;
  credentialIssuerAddress: string;
  credentialApprovedIssuers: string[];
  credentialIssuerSecretKey: string;
  sessionTtlSeconds: number;
  challengeTtlSeconds: number;
  course: {
    courseId: string;
    title: string;
    description: string;
    courseUrl: string;
  };
}

export const DEFAULT_PROGRAM_ID = "Cgfax19CNsKFXJnn4JdJS7JmjdPoze4kq7V77pqXcdBM";

export const DEFAULT_COURSE_META = {
  courseId: "9e3e183e-c378-47c5-a189-24a546c2ebd1",
  title: "Solana Foundations",
  description: "Practice reading Solana accounts and tracing a transaction.",
  courseUrl: "/courses/solana-foundations",
} as const;

export function getServerConfig(env: NodeJS.ProcessEnv = process.env): ServerConfig {
  const rawMode = (env.LOCKIN_MODE ?? env.NEXT_PUBLIC_LOCKIN_MODE ?? "mock").trim().toLowerCase();
  const mode: AppMode = rawMode === "live" ? "live" : "mock";
  const credentialIssuerAddress = (env.LOCKIN_CREDENTIAL_ISSUER_ADDRESS ?? "").trim();
  const extraApprovedIssuers = (env.LOCKIN_CREDENTIAL_APPROVED_ISSUERS ?? "")
    .split(",")
    .map((entry) => entry.trim())
    .filter((entry) => entry.length > 0);
  const credentialApprovedIssuers = Array.from(
    new Set([
      ...(credentialIssuerAddress ? [credentialIssuerAddress] : []),
      ...extraApprovedIssuers,
    ]),
  );

  return {
    mode,
    cluster: "devnet",
    rpcUrl: (env.LOCKIN_SOLANA_RPC_URL ?? "https://api.devnet.solana.com").trim(),
    programId: (env.LOCKIN_PROGRAM_ID ?? DEFAULT_PROGRAM_ID).trim(),
    cohortAddress: (env.LOCKIN_COHORT_ADDRESS ?? "").trim(),
    testMint: (env.LOCKIN_TEST_MINT ?? "").trim(),
    appOrigin: (env.LOCKIN_APP_ORIGIN ?? "http://localhost:3000").trim().replace(/\/+$/, ""),
    databaseUrl: (env.LOCKIN_DATABASE_URL ?? "").trim(),
    sessionSecret: (env.LOCKIN_SESSION_SECRET ?? "").trim(),
    reminderWebhookUrl: (env.LOCKIN_REMINDER_WEBHOOK_URL ?? "").trim(),
    credentialIssuerAddress,
    credentialApprovedIssuers,
    credentialIssuerSecretKey: (env.LOCKIN_CREDENTIAL_ISSUER_SECRET_KEY ?? "").trim(),
    sessionTtlSeconds: 7 * 24 * 60 * 60,
    challengeTtlSeconds: 5 * 60,
    course: { ...DEFAULT_COURSE_META },
  };
}
