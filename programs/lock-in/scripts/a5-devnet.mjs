import { randomUUID } from "node:crypto";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import anchor from "@anchor-lang/core";
import {
	ACCOUNT_SIZE,
	MINT_SIZE,
	TOKEN_PROGRAM_ID,
	createAssociatedTokenAccountIdempotentInstruction,
	createInitializeMintInstruction,
	createMintToInstruction,
	getAssociatedTokenAddressSync,
	getMint,
	unpackAccount,
} from "@solana/spl-token";
import {
	Connection,
	Keypair,
	PublicKey,
	SystemProgram,
	Transaction,
} from "@solana/web3.js";

const { AnchorProvider, BN, Program, Wallet } = anchor;
const repo = new URL("../../../", import.meta.url);
const keyDir = new URL(".env.devnet-keys/", repo);
const rpcUrl = "https://api.devnet.solana.com";
const devnetGenesis = "EtWTRABZaYq6iMfeYKouRu166VU2xqa1wcaWoxPkrZBG";
const principal = 20_000_000n;
const learnerGas = Number(
	process.env.LOCKIN_A5_LEARNER_GAS_LAMPORTS ?? 20_000_000,
);
if (!Number.isSafeInteger(learnerGas) || learnerGas <= 0) {
	throw new Error("LOCKIN_A5_LEARNER_GAS_LAMPORTS must be a positive integer.");
}
const roleGas = {
	operator: 6_000_000,
	verifier: 1_000_000,
	reviewer: 1_000_000,
	relayer: 2_000_000,
};
const roleNames = [
	"operator",
	"verifier",
	"reviewer",
	"slashDestination",
	"relayer",
];
const [command, runName = "dry-run-1", ...extra] = process.argv.slice(2);

if (
	!["prepare", "status", "check-open", "open"].includes(command) ||
	!/^[a-z0-9-]{1,40}$/.test(runName) ||
	extra.length
) {
	console.error(
		"Usage: npm run a5:devnet -- <prepare|status|check-open|open> [run-name]",
	);
	process.exit(1);
}

process.umask(0o077);
const path = (name) => new URL(name, keyDir);
const readJson = async (url) => JSON.parse(await readFile(url, "utf8"));
const writeJson = (url, data, flag = "w") =>
	writeFile(url, `${JSON.stringify(data, null, 2)}\n`, { mode: 0o600, flag });
const pubkey = (signer) => signer.publicKey.toBase58();

async function loadKey(name, create = false) {
	const file = path(`${name}-keypair.json`);
	try {
		return Keypair.fromSecretKey(Uint8Array.from(await readJson(file)));
	} catch (error) {
		if (error.code === "ENOENT" && create) {
			const signer = Keypair.generate();
			await writeJson(file, [...signer.secretKey], "wx");
			return signer;
		}
		throw new Error(
			`Missing or invalid local keypair file: ${fileURLToPath(file)}`,
		);
	}
}

async function prepare(
	connection,
	provider,
	payer,
	mint,
	roles,
	learners,
	accounts,
) {
	const { mintInfo, walletInfo, tokenInfo, atas } = accounts;
	const mintRent = mintInfo
		? 0
		: await connection.getMinimumBalanceForRentExemption(MINT_SIZE);
	const ataRent =
		(await connection.getMinimumBalanceForRentExemption(ACCOUNT_SIZE)) *
		tokenInfo.filter((entry) => !entry).length;
	const recipients = [
		...learners.map((key) => [key, learnerGas]),
		...Object.entries(roleGas).map(([name, value]) => [
			roles[name].publicKey,
			value,
		]),
	];
	const funding = recipients.map(([key, minimum], index) => ({
		key,
		lamports: Math.max(0, minimum - (walletInfo[index]?.lamports ?? 0)),
	}));
	const minimum =
		mintRent +
		ataRent +
		funding.reduce((sum, item) => sum + item.lamports, 0) +
		1_500_000;
	const payerBalance = await connection.getBalance(payer.publicKey);
	if (payerBalance < minimum) {
		throw new Error(
			`Deployer has ${payerBalance} lamports. Preparation needs ${minimum}, including a 0.0015 SOL fee reserve. The operator separately funds cohort and permit rent.`,
		);
	}
	const signatures = {};
	if (!mintInfo) {
		signatures.createMint = await provider.sendAndConfirm(
			new Transaction().add(
				SystemProgram.createAccount({
					fromPubkey: payer.publicKey,
					newAccountPubkey: mint.publicKey,
					space: MINT_SIZE,
					lamports: mintRent,
					programId: TOKEN_PROGRAM_ID,
				}),
				createInitializeMintInstruction(
					mint.publicKey,
					6,
					payer.publicKey,
					null,
				),
			),
			[mint],
		);
	}
	const transaction = new Transaction();
	for (const [index, wallet] of learners.entries()) {
		const ata = atas[index];
		const info = tokenInfo[index];
		if (!info) {
			transaction.add(
				createAssociatedTokenAccountIdempotentInstruction(
					payer.publicKey,
					ata,
					wallet,
					mint.publicKey,
				),
			);
		}
		const amount = info ? unpackAccount(ata, info).amount : 0n;
		if (amount < principal) {
			transaction.add(
				createMintToInstruction(
					mint.publicKey,
					ata,
					payer.publicKey,
					principal - amount,
				),
			);
		}
	}
	for (const { key, lamports } of funding) {
		if (lamports > 0)
			transaction.add(
				SystemProgram.transfer({
					fromPubkey: payer.publicKey,
					toPubkey: key,
					lamports,
				}),
			);
	}
	if (transaction.instructions.length)
		signatures.fundWallets = await provider.sendAndConfirm(transaction);
	return signatures;
}

async function readAccounts(connection, mint, roles, learners) {
	const atas = learners.map((wallet) =>
		getAssociatedTokenAddressSync(mint.publicKey, wallet),
	);
	const walletKeys = [
		...learners,
		...Object.keys(roleGas).map((name) => roles[name].publicKey),
	];
	const [mintInfo, ...rest] = await connection.getMultipleAccountsInfo([
		mint.publicKey,
		...walletKeys,
		...atas,
	]);
	return {
		mintInfo,
		walletInfo: rest.slice(0, walletKeys.length),
		tokenInfo: rest.slice(walletKeys.length),
		atas,
	};
}

async function cohortPlan(
	connection,
	provider,
	program,
	mint,
	roles,
	learners,
	ready,
) {
	const file = path(`${runName}-plan.json`);
	const config = await readJson(file).catch((error) => {
		if (error.code !== "ENOENT") throw error;
		return null;
	});
	const now = await connection.getBlockTime(
		await connection.getSlot("confirmed"),
	);
	if (!Number.isInteger(now))
		throw new Error("Devnet chain time is unavailable");
	const plan = config ?? {
		cohortId: randomUUID(),
		enrollmentOpensAt: now - 60,
		enrollmentClosesAt: now + 900,
		courseDeadlineAt: now + 900,
	};
	const operator = roles.operator;
	const cohortId = Buffer.from(plan.cohortId.replaceAll("-", ""), "hex");
	const derive = (prefix, ...seeds) =>
		PublicKey.findProgramAddressSync(
			[Buffer.from(prefix), ...seeds],
			program.programId,
		)[0];
	const policy = derive("cohort", operator.publicKey.toBuffer(), cohortId);
	const enrollment = derive("enrollment", policy.toBuffer());
	const permits = learners.map((wallet) =>
		derive("permit", policy.toBuffer(), wallet.toBuffer()),
	);
	const handoff = {
		...plan,
		policy: policy.toBase58(),
		permits: permits.map((key) => key.toBase58()),
		enrollmentOpensAtUtc: new Date(plan.enrollmentOpensAt * 1000).toISOString(),
		enrollmentClosesAtUtc: new Date(
			plan.enrollmentClosesAt * 1000,
		).toISOString(),
		courseDeadlineAtUtc: new Date(plan.courseDeadlineAt * 1000).toISOString(),
		reviewSeconds: 180,
		appealSeconds: 180,
		appealReviewSeconds: 180,
	};
	const addresses = {
		policy,
		enrollment,
		mint: mint.publicKey,
		operator: operator.publicKey,
		systemProgram: SystemProgram.programId,
	};
	const existing = await connection.getMultipleAccountsInfo([
		policy,
		...permits,
	]);
	if (existing[0]) {
		if (!existing.every((account) => account?.owner.equals(program.programId)))
			throw new Error("Existing cohort is missing the expected permits.");
		if (now >= plan.enrollmentClosesAt)
			throw new Error(
				"This cohort is expired. Use a new run name when Arya is ready.",
			);
		if (command === "check-open")
			return { existing: true, policy: policy.toBase58() };
		const signatures = await connection.getSignaturesForAddress(policy);
		const signature = signatures
			.filter((entry) => !entry.err)
			.at(-1)?.signature;
		if (!signature)
			throw new Error(
				"The cohort exists, but its initialization signature is unavailable.",
			);
		return { ...handoff, signature, reused: true };
	}
	if (!ready) throw new Error("Run prepare before starting a cohort.");
	if (now >= plan.enrollmentClosesAt - 120)
		throw new Error(
			"The saved plan is too close to expiry. Use a new run name.",
		);
	const transaction = new Transaction().add(
		await program.methods
			.initializeCohort({
				cohortId: [...cohortId],
				principal: new BN(principal.toString()),
				slashBps: 5000,
				slashDestination: roles.slashDestination.publicKey,
				enrollmentOpensAt: new BN(plan.enrollmentOpensAt),
				enrollmentClosesAt: new BN(plan.enrollmentClosesAt),
				courseDeadlineAt: new BN(plan.courseDeadlineAt),
				reviewSeconds: new BN(180),
				appealSeconds: new BN(180),
				appealReviewSeconds: new BN(180),
				enrollmentCap: 10,
				rubricVersion: "1.0.0",
				verifier: roles.verifier.publicKey,
				appealReviewer: roles.reviewer.publicKey,
			})
			.accountsStrict(addresses)
			.instruction(),
	);
	for (const [index, wallet] of learners.entries()) {
		transaction.add(
			await program.methods
				.grantPermit(wallet)
				.accountsStrict({
					operator: operator.publicKey,
					policy,
					permit: permits[index],
					systemProgram: SystemProgram.programId,
				})
				.instruction(),
		);
	}
	transaction.feePayer = provider.wallet.publicKey;
	if (command === "check-open") {
		const { value } = await connection.simulateTransaction(transaction, [
			provider.wallet.payer,
			operator,
		]);
		if (value.err)
			throw new Error(
				`Cohort and permit simulation failed: ${JSON.stringify(value.err)}\n${value.logs?.join("\n")}`,
			);
		return {
			simulated: true,
			instructions: transaction.instructions.length,
			computeUnits: value.unitsConsumed,
		};
	}
	if (!config) await writeJson(file, plan, "wx");
	const signature = await provider.sendAndConfirm(transaction, [operator]);
	const [policyAccount, ...permitAccounts] =
		await connection.getMultipleAccountsInfo([policy, ...permits]);
	if (
		![policyAccount, ...permitAccounts].every((account) =>
			account?.owner.equals(program.programId),
		)
	) {
		throw new Error(
			`Check cohort and permits for transaction ${signature} before retrying.`,
		);
	}
	return { ...handoff, signature };
}

async function main() {
	const walletAddresses = await readJson(path(`${runName}-wallets.json`)).catch(
		(error) => {
			if (error.code !== "ENOENT") throw error;
			return readJson(path("a5-wallets.json"));
		},
	);
	if (
		!Array.isArray(walletAddresses) ||
		walletAddresses.length < 1 ||
		walletAddresses.length > 5 ||
		new Set(walletAddresses).size !== walletAddresses.length
	)
		throw new Error(
			"Provide one to five distinct learner public keys in a5-wallets.json.",
		);
	const learners = walletAddresses.map((address) => new PublicKey(address));
	const connection = new Connection(rpcUrl, "confirmed");
	if ((await connection.getGenesisHash()) !== devnetGenesis)
		throw new Error("The RPC endpoint is not Solana Devnet.");
	const idl = await readJson(new URL("contracts/anchor/lock_in.json", repo));
	if (
		!(await connection.getAccountInfo(new PublicKey(idl.address)))?.executable
	)
		throw new Error("The Lock-In program is not executable on Devnet.");
	const payer = await loadKey("deployer");
	const provider = new AnchorProvider(connection, new Wallet(payer), {
		commitment: "confirmed",
		preflightCommitment: "confirmed",
	});
	const program = new Program(idl, provider);
	const mint = await loadKey("a5-mint", command === "prepare");
	const roles = Object.fromEntries(
		await Promise.all(
			roleNames.map(async (name) => [
				name,
				await loadKey(`a5-${name}`, command === "prepare"),
			]),
		),
	);
	const allKeys = [
		payer.publicKey,
		mint.publicKey,
		...learners,
		...roleNames.map((name) => roles[name].publicKey),
	];
	if (new Set(allKeys.map((key) => key.toBase58())).size !== allKeys.length)
		throw new Error(
			"Deployer, learners, mint and role addresses must be distinct.",
		);
	if (command === "prepare") {
		await mkdir(keyDir, { recursive: true, mode: 0o700 });
		const accounts = await readAccounts(connection, mint, roles, learners);
		if (accounts.mintInfo) {
			const existing = await getMint(connection, mint.publicKey);
			if (
				existing.decimals !== 6 ||
				!existing.mintAuthority?.equals(payer.publicKey) ||
				existing.freezeAuthority
			)
				throw new Error(
					"The existing test mint has an unexpected configuration.",
				);
		}
		const signatures = await prepare(
			connection,
			provider,
			payer,
			mint,
			roles,
			learners,
			accounts,
		);
		const evidenceFile = path("a5-prepare-signatures.json");
		const prior = await readJson(evidenceFile).catch((error) => {
			if (error.code !== "ENOENT") throw error;
			return [];
		});
		const history = Array.isArray(prior) ? prior : [prior];
		if (Object.keys(signatures).length)
			await writeJson(evidenceFile, [...history, signatures]);
	}
	const accounts = await readAccounts(connection, mint, roles, learners);
	const result = {
		cluster: "devnet",
		rpcUrl,
		programId: idl.address,
		mint: pubkey(mint),
		roles: Object.fromEntries(
			roleNames.map((name) => [name, pubkey(roles[name])]),
		),
		learners: learners.map((wallet, index) => ({
			wallet: wallet.toBase58(),
			ata: accounts.atas[index].toBase58(),
			lamports: accounts.walletInfo[index]?.lamports ?? 0,
			testUnits: (accounts.tokenInfo[index]
				? unpackAccount(accounts.atas[index], accounts.tokenInfo[index]).amount
				: 0n
			).toString(),
		})),
		deployerLamports: await connection.getBalance(payer.publicKey),
	};
	if (command === "check-open" || command === "open") {
		const ready =
			Boolean(accounts.mintInfo) &&
			result.learners.every(
				(learner) =>
					BigInt(learner.testUnits) >= principal &&
					learner.lamports >= learnerGas,
			);
		const cohort = await cohortPlan(
			connection,
			provider,
			program,
			mint,
			roles,
			learners,
			ready,
		);
		console.log(JSON.stringify({ ...result, cohort }, null, 2));
		if (command === "open") {
			await writeJson(path(`${runName}-handoff.json`), { ...result, cohort });
			await writeFile(
				path(`${runName}-public.env`),
				[
					"LOCKIN_MODE=live",
					"NEXT_PUBLIC_LOCKIN_MODE=live",
					"LOCKIN_SOLANA_CLUSTER=devnet",
					`LOCKIN_SOLANA_RPC_URL=${rpcUrl}`,
					`NEXT_PUBLIC_SOLANA_RPC_URL=${rpcUrl}`,
					`LOCKIN_PROGRAM_ID=${idl.address}`,
					`LOCKIN_COHORT_ADDRESS=${cohort.policy}`,
					`LOCKIN_TEST_MINT=${pubkey(mint)}`,
					"",
				].join("\n"),
				{ mode: 0o600 },
			);
		}
	} else {
		console.log(JSON.stringify(result, null, 2));
		if (command === "prepare")
			await writeJson(path("a5-prepared.json"), result);
	}
}

main().catch((error) => {
	console.error(error.message);
	process.exitCode = 1;
});
