import assert from "node:assert/strict";
import { createHash, randomUUID } from "node:crypto";
import { readFile, writeFile } from "node:fs/promises";
import anchor from "@anchor-lang/core";
import {
	ASSOCIATED_TOKEN_PROGRAM_ID,
	createAssociatedTokenAccountIdempotentInstruction,
	createMintToInstruction,
	getAssociatedTokenAddressSync,
	getMint,
	TOKEN_PROGRAM_ID,
	unpackAccount,
} from "@solana/spl-token";
import {
	Connection,
	Keypair,
	PublicKey,
	SystemProgram,
	TransactionMessage,
	VersionedTransaction,
} from "@solana/web3.js";

const repo = new URL("../../../", import.meta.url);
const local = new URL(".env.devnet-keys/", repo);
const rpcUrl = "https://api.devnet.solana.com";
const genesis = "EtWTRABZaYq6iMfeYKouRu166VU2xqa1wcaWoxPkrZBG";
const programId = new PublicKey("Cgfax19CNsKFXJnn4JdJS7JmjdPoze4kq7V77pqXcdBM");
const authority = new PublicKey("3CmCSDoRZqJYQHkRpB9m6YQYWikxNRWc5NrcHUQT2c1G");
const defaultMint = "hqD32Loe4hw3XCsYtCgm5mMFQNXyDf9bfHgyzkZbBUG";
const loader = new PublicKey("BPFLoaderUpgradeab1e11111111111111111111111");
const principal = 20_000_000n;
const rubricVersion = "batch5-quiz-only-v1";
const learnerLamports = 40_000_000;
const operatorLamports = 20_000_000;
const feeRoles = ["verifier", "reviewer", "relayer"];
const roleFiles = {
	deployer: "deployer",
	operator: "a5-operator",
	verifier: "a5-verifier",
	reviewer: "a5-reviewer",
	relayer: "a5-relayer",
};

const path = (name) => new URL(name, local);
const readJson = async (file) => JSON.parse(await readFile(file, "utf8"));
const writeJson = (name, value, flag = "w") =>
	writeFile(path(name), `${JSON.stringify(value, null, 2)}\n`, {
		mode: 0o600,
		flag,
	});
const sha256 = (data) => createHash("sha256").update(data).digest("hex");
const pub = (key) => key.toBase58();
const bn = (value) => new anchor.BN(value.toString());
const derive = (seed, ...keys) =>
	PublicKey.findProgramAddressSync([Buffer.from(seed), ...keys], programId)[0];
const protocolConfig = derive("protocol_config");

async function loadKey(name) {
	const file = `${name}-keypair.json`;
	try {
		return Keypair.fromSecretKey(Uint8Array.from(await readJson(path(file))));
	} catch {
		throw new Error(`Missing or invalid local keypair file ${file}.`);
	}
}

function seconds(env, fallback) {
	const value = Number(process.env[env] ?? fallback);
	assert(
		Number.isSafeInteger(value) && value >= 60 && value <= 86_400,
		`${env} must be an integer between 60 and 86400 seconds.`,
	);
	return value;
}

function basisPoints(env, maximum) {
	const value = Number(process.env[env] ?? 0);
	assert(
		Number.isSafeInteger(value) && value >= 0 && value <= maximum,
		`${env} must be an integer between 0 and ${maximum} basis points.`,
	);
	return value;
}

async function target(connection, program) {
	assert.equal(
		await connection.getGenesisHash(),
		genesis,
		"Expected Solana Devnet.",
	);
	const executable = await connection.getAccountInfo(programId, "finalized");
	assert(
		executable?.executable && executable.owner.equals(loader),
		"Expected deployed Lock-In program.",
	);
	assert.equal(
		executable.data.readUInt32LE(),
		2,
		"Unexpected program account type.",
	);
	const programData = new PublicKey(executable.data.subarray(4, 36));
	const deployed = await connection.getAccountInfo(programData, "finalized");
	assert(
		deployed?.owner.equals(loader) && deployed.data.length > 45,
		"Missing program data.",
	);
	assert.equal(
		deployed.data.readUInt32LE(),
		3,
		"Unexpected program data account type.",
	);
	assert(
		deployed.data[12] === 1 &&
			new PublicKey(deployed.data.subarray(13, 45)).equals(authority),
		"Unexpected program upgrade authority.",
	);
	const config = await program.account.protocolConfig.fetch(
		protocolConfig,
		"finalized",
	);
	assert(
		config.authority.equals(authority),
		"Unexpected protocol config authority.",
	);
	assert.equal(
		config.maxSlashBps,
		5000,
		"Unexpected Devnet protocol slash cap.",
	);
	return {
		genesis,
		programId: pub(programId),
		programData: pub(programData),
		deployedSlot: deployed.data.readBigUInt64LE(4).toString(),
		programSha256: sha256(deployed.data.subarray(45)),
		protocolConfig: pub(protocolConfig),
		protocolAuthority: pub(authority),
		protocolMaxSlashBps: config.maxSlashBps,
	};
}

function addresses(plan, operator, mint, learners) {
	assert.match(plan.cohortId, /^[a-f0-9]{8}(-[a-f0-9]{4}){3}-[a-f0-9]{12}$/);
	const cohortId = Buffer.from(plan.cohortId.replaceAll("-", ""), "hex");
	const policy = derive("cohort_sp_v2", operator.toBuffer(), cohortId);
	const policySeed = policy.toBuffer();
	const bonusPool = derive("bonus_pool", policySeed);
	return {
		cohortId,
		policy,
		enrollment: derive("enrollment", policySeed),
		bonusPool,
		bonusVault: getAssociatedTokenAddressSync(mint, bonusPool, true),
		schedule: derive("self_paced_schedule", policySeed),
		permits: learners.map((learner) =>
			derive("permit", policySeed, learner.toBuffer()),
		),
		atas: learners.map((learner) =>
			getAssociatedTokenAddressSync(mint, learner),
		),
	};
}

function cohortConfig(plan, derived, roles, reserve) {
	return {
		cohortId: [...derived.cohortId],
		principal: bn(principal),
		slashBps: plan.slashBps,
		enrollmentOpensAt: bn(plan.enrollmentOpensAt),
		enrollmentClosesAt: bn(plan.enrollmentClosesAt),
		courseDeadlineAt: bn(plan.courseDeadlineAt),
		reviewSeconds: bn(plan.reviewSeconds),
		appealSeconds: bn(plan.appealSeconds),
		appealReviewSeconds: bn(plan.appealReviewSeconds),
		enrollmentCap: 2,
		rubricVersion,
		verifier: roles.verifier.publicKey,
		appealReviewer: roles.reviewer.publicKey,
		reserve,
		feeDestination: null,
		protocolFeeBps: 0,
		bonusCapBps: plan.bonusCapBps,
		poolFinalizeDeadlineAt: bn(plan.poolFinalizeDeadlineAt),
		claimDurationSeconds: bn(plan.claimDurationSeconds),
	};
}

function tokenBalance(account, ata, owner, mint) {
	if (!account) return 0n;
	const token = unpackAccount(ata, account);
	assert(
		token.owner.equals(owner) && token.mint.equals(mint) && !token.isFrozen,
		`Unexpected token account configuration at ${pub(ata)}.`,
	);
	return token.amount;
}

async function snapshot(connection, derived, roles, learners, mint) {
	const { policy, enrollment, bonusPool, bonusVault, schedule, permits, atas } =
		derived;
	const roleAddresses = ["operator", ...feeRoles].map(
		(name) => roles[name].publicKey,
	);
	const {
		context,
		value: [policyAccount, ...accounts],
	} = await connection.getMultipleAccountsInfoAndContext(
		[
			policy,
			enrollment,
			bonusPool,
			bonusVault,
			schedule,
			...permits,
			...learners,
			...atas,
			...roleAddresses,
		],
		"confirmed",
	);
	const split = 4 + learners.length;
	const cohortAccounts = accounts.slice(0, split);
	assert(
		policyAccount || cohortAccounts.every((account) => account === null),
		"Found partial cohort accounts before provisioning.",
	);
	const walletAccounts = accounts.slice(split, split + learners.length);
	const tokenAccounts = accounts.slice(
		split + learners.length,
		split + 2 * learners.length,
	);
	const roleAccounts = accounts.slice(split + 2 * learners.length);
	const [operatorAccount, ...feeAccounts] = roleAccounts;
	if (!policyAccount) {
		for (const [index, name] of feeRoles.entries()) {
			assert(
				(feeAccounts[index]?.lamports ?? 0) >= 1_000_000,
				`Fund the Devnet ${name} with at least 0.001 SOL before simulation.`,
			);
		}
	}
	return {
		slot: context.slot,
		exists: Boolean(policyAccount),
		wallets: learners.map((wallet, index) => ({
			wallet: pub(wallet),
			createAta: !tokenAccounts[index],
			testUnits: tokenBalance(
				tokenAccounts[index],
				atas[index],
				wallet,
				mint,
			).toString(),
			lamports: walletAccounts[index]?.lamports ?? 0,
		})),
		operatorTopUp: Math.max(
			0,
			operatorLamports - (operatorAccount?.lamports ?? 0),
		),
	};
}

async function instructions(
	program,
	plan,
	derived,
	roles,
	learners,
	mint,
	reserve,
	state,
) {
	const operator = roles.operator.publicKey;
	const payer = roles.deployer.publicKey;
	const list = [];
	const addGas = (toPubkey, lamports) => {
		if (lamports > 0)
			list.push(
				SystemProgram.transfer({ fromPubkey: payer, toPubkey, lamports }),
			);
	};
	addGas(operator, state.operatorTopUp);
	list.push(
		await program.methods
			.initializeSelfPacedCohortV2(
				cohortConfig(plan, derived, roles, reserve),
				bn(plan.courseDurationSeconds),
				bn(plan.extensionSeconds),
			)
			.accountsStrict({
				operator,
				protocolConfig,
				mint,
				policy: derived.policy,
				enrollment: derived.enrollment,
				bonusPool: derived.bonusPool,
				bonusVault: derived.bonusVault,
				tokenProgram: TOKEN_PROGRAM_ID,
				associatedTokenProgram: ASSOCIATED_TOKEN_PROGRAM_ID,
				systemProgram: SystemProgram.programId,
				schedule: derived.schedule,
			})
			.instruction(),
	);

	for (const [index, learner] of learners.entries()) {
		const { createAta, testUnits, lamports } = state.wallets[index];
		const ata = derived.atas[index];
		list.push(
			await program.methods
				.grantPermitV2(learner)
				.accountsStrict({
					operator,
					policy: derived.policy,
					permit: derived.permits[index],
					systemProgram: SystemProgram.programId,
				})
				.instruction(),
		);
		if (createAta) {
			list.push(
				createAssociatedTokenAccountIdempotentInstruction(
					payer,
					ata,
					learner,
					mint,
				),
			);
		}
		const shortfall = principal - BigInt(testUnits);
		if (shortfall > 0n)
			list.push(createMintToInstruction(mint, ata, payer, shortfall));
		addGas(learner, learnerLamports - lamports);
	}
	return list;
}

async function verify(program, plan, derived, roles, learners, mint, reserve) {
	const account = program.account;
	const [policy, schedule, enrollment, pool, permits, vault] =
		await Promise.all([
			account.cohortPolicyV2.fetch(derived.policy, "confirmed"),
			account.selfPacedSchedule.fetch(derived.schedule, "confirmed"),
			account.cohortEnrollment.fetch(derived.enrollment, "confirmed"),
			account.cohortBonusPool.fetch(derived.bonusPool, "confirmed"),
			account.enrollmentPermit.fetchMultiple(derived.permits, "confirmed"),
			program.provider.connection.getAccountInfo(
				derived.bonusVault,
				"confirmed",
			),
		]);
	assert(
		policy.operator.equals(roles.operator.publicKey) &&
			policy.mint.equals(mint),
	);
	assert(policy.tokenProgram.equals(TOKEN_PROGRAM_ID));
	assert.equal(policy.maxSlashBps, plan.target.protocolMaxSlashBps);
	const encoder = program.coder.accounts;
	const [observed, expected] = await Promise.all([
		encoder.encode("cohortPolicyV2", policy),
		encoder.encode("cohortPolicyV2", {
			...policy,
			config: cohortConfig(plan, derived, roles, reserve),
		}),
	]);
	assert(
		observed.equals(expected),
		"The live policy configuration differs from the plan.",
	);
	assert(schedule.policy.equals(derived.policy));
	assert.equal(
		schedule.courseDurationSeconds.toNumber(),
		plan.courseDurationSeconds,
	);
	assert.equal(schedule.extensionSeconds.toNumber(), plan.extensionSeconds);
	assert(pool.policy.equals(derived.policy));
	assert.equal(
		tokenBalance(vault, derived.bonusVault, derived.bonusPool, mint),
		0n,
	);
	assert(vault, "Missing bonus vault.");
	for (const [index, learner] of learners.entries()) {
		assert(
			permits[index]?.policy.equals(derived.policy) &&
				permits[index].learner.equals(learner),
		);
	}
	return enrollment;
}

async function handoff(
	connection,
	run,
	planHash,
	plan,
	derived,
	state,
	enrollment,
	signature,
) {
	if (signature && enrollment.count === 0) {
		for (const wallet of state.wallets) {
			assert(
				BigInt(wallet.testUnits) >= principal &&
					wallet.lamports >= learnerLamports,
				`Verify the confirmed funding for ${wallet.wallet}.`,
			);
		}
	}
	const configurationSignature =
		signature ??
		(await connection.getSignaturesForAddress(derived.policy, {}, "confirmed"))
			.filter((entry) => !entry.err)
			.at(-1)?.signature;
	assert(
		configurationSignature,
		"Cohort exists but its creation signature is unavailable.",
	);
	const result = {
		planSha256: planHash,
		...plan,
		policy: pub(derived.policy),
		schedule: pub(derived.schedule),
		enrollment: pub(derived.enrollment),
		bonusPool: pub(derived.bonusPool),
		bonusVault: pub(derived.bonusVault),
		wallets: state.wallets.map(({ wallet, testUnits, lamports }, index) => ({
			wallet,
			testUnits,
			lamports,
			permit: pub(derived.permits[index]),
			ata: pub(derived.atas[index]),
		})),
		enrollmentOpensAtUtc: new Date(plan.enrollmentOpensAt * 1000).toISOString(),
		enrollmentClosesAtUtc: new Date(
			plan.enrollmentClosesAt * 1000,
		).toISOString(),
		latestCutoffAtUtc: new Date(plan.courseDeadlineAt * 1000).toISOString(),
		enrolledCount: enrollment.count,
		configurationSignature,
	};
	await writeJson(`${run}-self-paced-handoff.json`, result);
	await writeFile(
		path(`${run}-self-paced-public.env`),
		[
			"LOCKIN_MODE=live",
			"NEXT_PUBLIC_LOCKIN_MODE=live",
			"LOCKIN_SOLANA_CLUSTER=devnet",
			`LOCKIN_SOLANA_RPC_URL=${rpcUrl}`,
			`NEXT_PUBLIC_SOLANA_RPC_URL=${rpcUrl}`,
			`LOCKIN_PROGRAM_ID=${pub(programId)}`,
			`LOCKIN_COHORT_ADDRESS=${result.policy}`,
			`LOCKIN_BATCH5_QUIZ_ONLY_COHORT_ADDRESS=${result.policy}`,
			`LOCKIN_TEST_MINT=${plan.mint}`,
			"",
		].join("\n"),
		{ mode: 0o600 },
	);
	console.log(JSON.stringify(result, null, 2));
}

async function main() {
	const [command, run, input, suppliedMint, ...extra] = process.argv.slice(2);
	assert(
		/^[a-z0-9][a-z0-9-]{0,39}$/.test(run ?? "") &&
			!extra.length &&
			((command === "simulate" && input) ||
				(command === "apply" &&
					/^[a-f0-9]{64}$/.test(input ?? "") &&
					!suppliedMint)),
		"Usage: node programs/lock-in/scripts/self-paced-devnet.mjs simulate <run> <wallets.json> [mint]\n" +
			"       node programs/lock-in/scripts/self-paced-devnet.mjs apply <run> <printed-plan-sha256>",
	);
	process.umask(0o077);
	const planFile = `${run}-self-paced-plan.json`;
	const saved =
		command === "apply" ? await readFile(path(planFile), "utf8") : null;
	const planHash = saved ? sha256(saved) : null;
	if (saved)
		assert.equal(
			planHash,
			input,
			"The saved plan does not match the approved SHA-256.",
		);
	let plan = saved ? JSON.parse(saved) : null;
	const learnerInput = plan ? plan.learners : await readJson(input);
	assert(
		Array.isArray(learnerInput) && learnerInput.length === 2,
		"Supply a JSON array of exactly two learner public addresses.",
	);
	const learners = learnerInput.map((value) => {
		assert.equal(
			typeof value,
			"string",
			"Learner wallet entries must be public address strings.",
		);
		return new PublicKey(value);
	});
	const mint = new PublicKey(plan?.mint ?? suppliedMint ?? defaultMint);
	const roles = Object.fromEntries(
		await Promise.all(
			Object.entries(roleFiles).map(async ([name, file]) => [
				name,
				await loadKey(file),
			]),
		),
	);
	assert(roles.deployer.publicKey.equals(authority), "Unexpected deployer.");
	const connection = new Connection(rpcUrl, "confirmed");
	const provider = new anchor.AnchorProvider(
		connection,
		new anchor.Wallet(roles.deployer),
		{
			commitment: "confirmed",
			preflightCommitment: "confirmed",
		},
	);
	const rawIdl = await readFile(
		new URL("contracts/anchor/lock_in.json", repo),
		"utf8",
	);
	const idl = JSON.parse(rawIdl);
	assert.equal(idl.address, pub(programId), "Unexpected Lock-In IDL address.");
	const program = new anchor.Program(idl, provider);
	assert.equal(
		typeof program.methods.initializeSelfPacedCohortV2,
		"function",
		"The committed Lock-In IDL lacks the self-paced initializer.",
	);
	const [liveTarget, mintInfo, slot] = await Promise.all([
		target(connection, program),
		getMint(connection, mint, "confirmed"),
		connection.getSlot("confirmed"),
	]);
	const now = await connection.getBlockTime(slot);
	assert(Number.isSafeInteger(now), "Devnet chain time is unavailable.");
	assert(
		mintInfo.decimals === 6 &&
			mintInfo.mintAuthority?.equals(authority) &&
			!mintInfo.freezeAuthority,
		"Expected a six-decimal Devnet test mint controlled by the deployer, with no freeze authority.",
	);
	const roleAddresses = Object.fromEntries(
		Object.entries(roles).map(([name, signer]) => [
			name,
			pub(signer.publicKey),
		]),
	);
	let reserve;
	if (plan) {
		assert.equal(plan.version, 1);
		assert.deepEqual(
			plan.target,
			liveTarget,
			"The deployed program or protocol config changed since simulation.",
		);
		assert.equal(
			plan.idlSha256,
			sha256(rawIdl),
			"The local IDL changed since simulation.",
		);
		assert.deepEqual(
			plan.roles,
			roleAddresses,
			"Local signers changed since simulation.",
		);
		reserve = new PublicKey(plan.reserve);
	} else {
		const reserveFile = `${run}-self-paced-reserve`;
		const generated = Keypair.generate();
		try {
			await writeJson(
				`${reserveFile}-keypair.json`,
				[...generated.secretKey],
				"wx",
			);
			reserve = generated.publicKey;
		} catch (error) {
			if (error.code !== "EEXIST") throw error;
			reserve = (await loadKey(reserveFile)).publicKey;
		}
		const enrollmentClosesAt =
			now + seconds("LOCKIN_SMOKE_ENROLLMENT_SECONDS", 7200);
		const courseDurationSeconds = seconds("LOCKIN_SMOKE_COURSE_SECONDS", 1200);
		const extensionSeconds = seconds("LOCKIN_SMOKE_EXTENSION_SECONDS", 600);
		const courseDeadlineAt =
			enrollmentClosesAt + courseDurationSeconds + extensionSeconds;
		const reviewSeconds = 900;
		const appealSeconds = 180;
		const appealReviewSeconds = 300;
		plan = {
			version: 1,
			target: liveTarget,
			idlSha256: sha256(rawIdl),
			cohortId: randomUUID(),
			learners: learners.map(pub),
			roles: roleAddresses,
			reserve: pub(reserve),
			mint: pub(mint),
			rubricVersion,
			principal: principal.toString(),
			slashBps: basisPoints(
				"LOCKIN_SMOKE_SLASH_BPS",
				liveTarget.protocolMaxSlashBps,
			),
			bonusCapBps: basisPoints("LOCKIN_SMOKE_BONUS_CAP_BPS", 10_000),
			protocolFeeBps: 0,
			enrollmentOpensAt: now - 30,
			enrollmentClosesAt,
			courseDeadlineAt,
			courseDurationSeconds,
			extensionSeconds,
			reviewSeconds,
			appealSeconds,
			appealReviewSeconds,
			poolFinalizeDeadlineAt:
				courseDeadlineAt +
				reviewSeconds +
				appealSeconds +
				appealReviewSeconds +
				90,
			claimDurationSeconds: 1800,
		};
	}
	const distinct = [
		mint,
		reserve,
		...learners,
		...Object.values(roles).map((signer) => signer.publicKey),
	];
	assert.equal(
		new Set(distinct.map(pub)).size,
		distinct.length,
		"Wallets, mint and roles must be distinct.",
	);
	assert(
		distinct.every((key) => PublicKey.isOnCurve(key.toBytes())),
		"Expected wallet and mint public keys.",
	);
	const derived = addresses(plan, roles.operator.publicKey, mint, learners);
	const state = await snapshot(connection, derived, roles, learners, mint);
	if (state.exists) {
		assert(saved, "Cohort exists. Use apply with its approved plan.");
		const enrollment = await verify(
			program,
			plan,
			derived,
			roles,
			learners,
			mint,
			reserve,
		);
		await handoff(connection, run, planHash, plan, derived, state, enrollment);
		return;
	}
	assert(
		now >= plan.enrollmentOpensAt && now < plan.enrollmentClosesAt - 30,
		"Saved enrollment window is closed or too close to closing.",
	);
	const txInstructions = await instructions(
		program,
		plan,
		derived,
		roles,
		learners,
		mint,
		reserve,
		state,
	);
	const message = new TransactionMessage({
		payerKey: roles.deployer.publicKey,
		instructions: txInstructions,
		recentBlockhash: pub(SystemProgram.programId),
	}).compileToLegacyMessage();
	const transactionSha256 = sha256(message.serialize());
	if (saved)
		assert.equal(
			transactionSha256,
			plan.transactionSha256,
			"Funding, accounts or instructions changed since simulation. Simulate a new run.",
		);
	const blockhash = await connection.getLatestBlockhash({
		commitment: "confirmed",
		minContextSlot: state.slot,
	});
	message.recentBlockhash = blockhash.blockhash;
	const transaction = new VersionedTransaction(message);
	transaction.sign([roles.deployer, roles.operator]);
	const rawTransaction = transaction.serialize();
	assert(
		rawTransaction.length <= 1232,
		"Provisioning transaction exceeds the Solana packet limit.",
	);
	const simulation = await connection.simulateTransaction(transaction, {
		commitment: "confirmed",
		sigVerify: true,
		minContextSlot: state.slot,
	});
	assert(
		!simulation.value.err,
		JSON.stringify({
			simulationError: simulation.value.err,
			logs: simulation.value.logs,
		}),
	);
	if (!saved) {
		plan.transactionSha256 = transactionSha256;
		await writeJson(planFile, plan, "wx");
		console.log(
			JSON.stringify(
				{
					simulated: true,
					planSha256: sha256(await readFile(path(planFile))),
					policy: pub(derived.policy),
					schedule: pub(derived.schedule),
					courseDurationSeconds: plan.courseDurationSeconds,
					extensionSeconds: plan.extensionSeconds,
					computeUnits: simulation.value.unitsConsumed,
				},
				null,
				2,
			),
		);
		return;
	}
	const signature = await connection.sendRawTransaction(rawTransaction, {
		preflightCommitment: "confirmed",
		minContextSlot: simulation.context.slot,
	});
	console.log(`Provisioning transaction submitted: ${signature}`);
	const confirmation = await connection.confirmTransaction(
		{ ...blockhash, signature },
		"confirmed",
	);
	assert(
		!confirmation.value.err,
		`Provisioning failed: ${JSON.stringify(confirmation.value.err)}`,
	);
	const enrollment = await verify(
		program,
		plan,
		derived,
		roles,
		learners,
		mint,
		reserve,
	);
	const after = await snapshot(connection, derived, roles, learners, mint);
	await handoff(
		connection,
		run,
		planHash,
		plan,
		derived,
		after,
		enrollment,
		signature,
	);
}

export {
	authority,
	bn,
	defaultMint,
	derive,
	feeRoles,
	learnerLamports,
	loadKey,
	operatorLamports,
	path,
	principal,
	programId,
	protocolConfig,
	pub,
	readJson,
	repo,
	roleFiles,
	rpcUrl,
	rubricVersion,
	seconds,
	sha256,
	target,
	tokenBalance,
	writeJson,
};

if (import.meta.main) {
	main().catch((error) => {
		console.error(error.message);
		process.exitCode = 1;
	});
}
