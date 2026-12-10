import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { readFile, writeFile } from "node:fs/promises";
import anchor from "@anchor-lang/core";
import {
	ASSOCIATED_TOKEN_PROGRAM_ID,
	createAssociatedTokenAccountIdempotentInstruction,
	createMintToInstruction,
	getAssociatedTokenAddressSync,
	getMint,
	TOKEN_PROGRAM_ID,
} from "@solana/spl-token";
import {
	Connection,
	Keypair,
	PublicKey,
	SystemProgram,
	TransactionMessage,
	VersionedTransaction,
} from "@solana/web3.js";
import {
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
} from "./self-paced-devnet.mjs";

const sponsorUnits = (principal * 2n) / 10n;
const enrollmentClosesAt = 253_402_200_000;
const courseDeadlineAt = 253_402_300_799;
const reviewSeconds = 900;
const appealSeconds = 180;
const appealReviewSeconds = 300;
const enrollmentCap = 0xffff_ffff;
const mint = new PublicKey(defaultMint);

function deriveAccounts(cohortId, operator) {
	assert.match(cohortId, /^[a-f0-9]{8}(-[a-f0-9]{4}){3}-[a-f0-9]{12}$/);
	const id = Buffer.from(cohortId.replaceAll("-", ""), "hex");
	const policy = derive("cohort_open_v2", operator.toBuffer(), id);
	const policySeed = policy.toBuffer();
	const bonusPool = derive("bonus_pool", policySeed);
	return {
		policy,
		enrollment: derive("enrollment", policySeed),
		bonusPool,
		bonusVault: getAssociatedTokenAddressSync(mint, bonusPool, true),
		schedule: derive("self_paced_schedule", policySeed),
		rewardPool: derive("fixed_reward_pool", policySeed),
	};
}

function cohortConfig(plan) {
	return {
		cohortId: [...Buffer.from(plan.cohortId.replaceAll("-", ""), "hex")],
		principal: bn(principal),
		slashBps: 5000,
		enrollmentOpensAt: bn(0),
		enrollmentClosesAt: bn(enrollmentClosesAt),
		courseDeadlineAt: bn(courseDeadlineAt),
		reviewSeconds: bn(reviewSeconds),
		appealSeconds: bn(appealSeconds),
		appealReviewSeconds: bn(appealReviewSeconds),
		enrollmentCap,
		rubricVersion,
		verifier: new PublicKey(plan.roles.verifier),
		appealReviewer: new PublicKey(plan.roles.reviewer),
		reserve: new PublicKey(plan.reserve),
		feeDestination: null,
		protocolFeeBps: 0,
		bonusCapBps: 0,
		poolFinalizeDeadlineAt: bn(
			courseDeadlineAt +
				reviewSeconds +
				appealSeconds +
				appealReviewSeconds +
				90,
		),
		claimDurationSeconds: bn(1800),
	};
}

async function snapshot(
	connection,
	addresses,
	learners,
	roles,
	minContextSlot,
) {
	const atas = learners.map((wallet) =>
		getAssociatedTokenAddressSync(mint, wallet),
	);
	const keys = [
		...Object.values(addresses),
		roles.operator.publicKey,
		...feeRoles.map((role) => roles[role].publicKey),
		...learners,
		...atas,
	];
	const { context, value } = await connection.getMultipleAccountsInfoAndContext(
		keys,
		{ commitment: "confirmed", minContextSlot },
	);
	const [
		policy,
		enrollment,
		bonusPool,
		vault,
		schedule,
		rewardPool,
		operator,
		...funding
	] = value;
	const policyAccounts = [enrollment, bonusPool, schedule, rewardPool];
	assert(
		policy
			? vault &&
					[policy, ...policyAccounts].every((account) =>
						account?.owner.equals(programId),
					)
			: policyAccounts.every((account) => !account),
		"Found incomplete or invalid open course accounts.",
	);
	const feeWallets = funding.slice(0, feeRoles.length);
	const learnerWallets = funding.slice(
		feeRoles.length,
		feeRoles.length + learners.length,
	);
	const learnerTokens = funding.slice(feeRoles.length + learners.length);
	return {
		slot: context.slot,
		exists: Boolean(policy),
		bonusVaultUnits: tokenBalance(
			vault,
			addresses.bonusVault,
			addresses.bonusPool,
			mint,
		),
		operatorTopUp: Math.max(0, operatorLamports - (operator?.lamports ?? 0)),
		feeBalances: feeWallets.map((account) => account?.lamports ?? 0),
		wallets: learners.map((wallet, index) => ({
			wallet: pub(wallet),
			ata: pub(atas[index]),
			createAta: !learnerTokens[index],
			lamports: learnerWallets[index]?.lamports ?? 0,
			testUnits: tokenBalance(learnerTokens[index], atas[index], wallet, mint),
		})),
	};
}

async function provisioningInstructions(
	program,
	plan,
	accounts,
	state,
	learners,
) {
	const payer = new PublicKey(plan.roles.deployer);
	const operator = new PublicKey(plan.roles.operator);
	const instructions = [];
	const addGas = (toPubkey, lamports) => {
		if (lamports > 0) {
			instructions.push(
				SystemProgram.transfer({ fromPubkey: payer, toPubkey, lamports }),
			);
		}
	};
	addGas(operator, state.operatorTopUp);
	instructions.push(
		await program.methods
			.initializeOpenCourseV2(
				cohortConfig(plan),
				bn(plan.courseDurationSeconds),
				bn(plan.extensionSeconds),
			)
			.accountsStrict({
				operator,
				protocolConfig,
				mint,
				...accounts,
				tokenProgram: TOKEN_PROGRAM_ID,
				associatedTokenProgram: ASSOCIATED_TOKEN_PROGRAM_ID,
				systemProgram: SystemProgram.programId,
			})
			.instruction(),
		createMintToInstruction(mint, accounts.bonusVault, payer, sponsorUnits),
	);
	for (const [index, learner] of learners.entries()) {
		const wallet = state.wallets[index];
		const ata = new PublicKey(wallet.ata);
		if (wallet.createAta) {
			instructions.push(
				createAssociatedTokenAccountIdempotentInstruction(
					payer,
					ata,
					learner,
					mint,
				),
			);
		}
		const shortfall = principal - wallet.testUnits;
		if (shortfall > 0n) {
			instructions.push(createMintToInstruction(mint, ata, payer, shortfall));
		}
		addGas(learner, learnerLamports - wallet.lamports);
	}
	return instructions;
}

async function verify(program, plan, accounts, state, created) {
	const account = program.account;
	const [policy, enrollment, schedule, bonusPool, rewardPool] =
		await Promise.all([
			account.cohortPolicyV2.fetch(accounts.policy, "confirmed"),
			account.cohortEnrollment.fetch(accounts.enrollment, "confirmed"),
			account.selfPacedSchedule.fetch(accounts.schedule, "confirmed"),
			account.cohortBonusPool.fetch(accounts.bonusPool, "confirmed"),
			account.fixedRewardPool.fetch(accounts.rewardPool, "confirmed"),
		]);
	assert(policy.operator.equals(new PublicKey(plan.roles.operator)));
	assert(
		policy.mint.equals(mint) && policy.tokenProgram.equals(TOKEN_PROGRAM_ID),
	);
	assert.equal(policy.maxSlashBps, plan.target.protocolMaxSlashBps);
	const coder = program.coder.accounts;
	const [livePolicy, expectedPolicy] = await Promise.all([
		coder.encode("cohortPolicyV2", policy),
		coder.encode("cohortPolicyV2", { ...policy, config: cohortConfig(plan) }),
	]);
	assert(
		livePolicy.equals(expectedPolicy),
		"The live policy differs from the approved configuration.",
	);
	assert(schedule.policy.equals(accounts.policy));
	assert.equal(
		schedule.courseDurationSeconds.toNumber(),
		plan.courseDurationSeconds,
	);
	assert.equal(schedule.extensionSeconds.toNumber(), plan.extensionSeconds);
	assert(bonusPool.policy.equals(accounts.policy));
	assert(rewardPool.policy.equals(accounts.policy));
	if (enrollment.count === 0) {
		assert(
			rewardPool.reserved.isZero(),
			"Unused reward pool has outstanding reservations.",
		);
		assert(
			state.bonusVaultUnits >= sponsorUnits,
			"The sponsor vault is underfunded.",
		);
	}
	if (created && enrollment.count === 0) {
		for (const wallet of state.wallets) {
			assert(
				wallet.testUnits >= principal && wallet.lamports >= learnerLamports,
				`Funding missing for ${wallet.wallet}.`,
			);
		}
	}
	return {
		enrolledCount: enrollment.count,
		rewardReservedUnits: rewardPool.reserved.toString(),
	};
}

async function writeHandoff(
	program,
	prefix,
	planHash,
	plan,
	accounts,
	state,
	signature,
) {
	const result = {
		...plan,
		planSha256: planHash,
		...Object.fromEntries(
			Object.entries(accounts).map(([name, key]) => [name, pub(key)]),
		),
		...(await verify(program, plan, accounts, state, Boolean(signature))),
		bonusVaultUnits: state.bonusVaultUnits.toString(),
		wallets: state.wallets.map(({ wallet, ata, lamports, testUnits }) => ({
			wallet,
			ata,
			lamports,
			testUnits: testUnits.toString(),
		})),
		configurationSignature:
			signature ??
			(
				await program.provider.connection.getSignaturesForAddress(
					accounts.policy,
					{},
					"confirmed",
				)
			)
				.filter((record) => !record.err)
				.at(-1)?.signature,
	};
	assert(
		result.configurationSignature,
		"The open course creation signature is unavailable.",
	);
	await writeJson(`${prefix}-handoff.json`, result);
	await writeFile(
		path(`${prefix}-public.env`),
		[
			"LOCKIN_MODE=live",
			"NEXT_PUBLIC_LOCKIN_MODE=live",
			"LOCKIN_SOLANA_CLUSTER=devnet",
			`LOCKIN_SOLANA_RPC_URL=${rpcUrl}`,
			`NEXT_PUBLIC_SOLANA_RPC_URL=${rpcUrl}`,
			`LOCKIN_PROGRAM_ID=${pub(programId)}`,
			`LOCKIN_COHORT_ADDRESS=${result.policy}`,
			`LOCKIN_BATCH5_QUIZ_ONLY_COHORT_ADDRESS=${result.policy}`,
			`LOCKIN_TEST_MINT=${pub(mint)}`,
			"",
		].join("\n"),
		{ mode: 0o600 },
	);
	console.log(JSON.stringify(result, null, 2));
}

async function main() {
	const [command, run, input, ...extra] = process.argv.slice(2);
	assert(
		/^[a-z0-9][a-z0-9-]{0,39}$/.test(run ?? "") &&
			!extra.length &&
			((command === "simulate" && input) ||
				(command === "apply" && /^[a-f0-9]{64}$/.test(input ?? ""))),
		"Usage: node programs/lock-in/scripts/self-paced-open-devnet.mjs simulate <run> <wallets.json>\n" +
			"       node programs/lock-in/scripts/self-paced-open-devnet.mjs apply <run> <printed-plan-sha256>",
	);
	process.umask(0o077);
	const prefix = `${run}-self-paced-open`;
	const planFile = `${prefix}-plan.json`;
	const saved =
		command === "apply" ? await readFile(path(planFile), "utf8") : null;
	const planHash = saved ? sha256(saved) : null;
	if (saved)
		assert.equal(
			planHash,
			input,
			"Saved plan SHA-256 differs from the approved hash.",
		);
	let plan = saved ? JSON.parse(saved) : null;
	const publicAddresses = plan?.learners ?? (await readJson(input));
	assert(
		Array.isArray(publicAddresses) &&
			publicAddresses.length === 2 &&
			publicAddresses.every((value) => typeof value === "string"),
		"Supply a JSON array of exactly two learner public addresses.",
	);
	const learners = publicAddresses.map((value) => new PublicKey(value));
	const roles = Object.fromEntries(
		await Promise.all(
			Object.entries(roleFiles).map(async ([role, file]) => [
				role,
				await loadKey(file),
			]),
		),
	);
	assert(
		roles.deployer.publicKey.equals(authority),
		"Unexpected Devnet deployer.",
	);
	const roleAddresses = Object.fromEntries(
		Object.entries(roles).map(([role, key]) => [role, pub(key.publicKey)]),
	);
	const rawIdl = await readFile(
		new URL("contracts/anchor/lock_in.json", repo),
		"utf8",
	);
	const idl = JSON.parse(rawIdl);
	assert.equal(idl.address, pub(programId), "Unexpected Lock-In IDL address.");
	const connection = new Connection(rpcUrl, "confirmed");
	const provider = new anchor.AnchorProvider(
		connection,
		new anchor.Wallet(roles.deployer),
		{
			commitment: "confirmed",
			preflightCommitment: "confirmed",
		},
	);
	const program = new anchor.Program(idl, provider);
	assert.equal(
		typeof program.methods.initializeOpenCourseV2,
		"function",
		"The committed IDL lacks the open course initializer.",
	);
	const [liveTarget, mintInfo] = await Promise.all([
		target(connection, program),
		getMint(connection, mint, "confirmed"),
	]);
	assert(
		mintInfo.decimals === 6 &&
			mintInfo.mintAuthority?.equals(authority) &&
			!mintInfo.freezeAuthority,
		"Expected the six-decimal Devnet test mint controlled by the deployer with no freeze authority.",
	);
	const idlSha256 = sha256(rawIdl);
	if (plan) {
		assert.equal(plan.version, 1);
		assert.equal(
			plan.idlSha256,
			idlSha256,
			"The IDL changed since simulation.",
		);
		assert.deepEqual(
			plan.target,
			liveTarget,
			"The Devnet program or protocol config changed since simulation.",
		);
		assert.deepEqual(
			plan.roles,
			roleAddresses,
			"Local signers changed since simulation.",
		);
		assert.equal(plan.mint, pub(mint));
	} else {
		const courseDurationSeconds = seconds("LOCKIN_SMOKE_COURSE_SECONDS", 1200);
		const extensionSeconds = seconds("LOCKIN_SMOKE_EXTENSION_SECONDS", 600);
		assert(
			enrollmentClosesAt + courseDurationSeconds + extensionSeconds <=
				courseDeadlineAt,
			"Course duration and extension exceed the open course deadline bound.",
		);
		const reserve = Keypair.generate();
		plan = {
			version: 1,
			target: liveTarget,
			idlSha256,
			cohortId: randomUUID(),
			mint: pub(mint),
			learners: learners.map(pub),
			roles: roleAddresses,
			reserve: pub(reserve.publicKey),
			rubricVersion,
			enrollmentOpensAt: 0,
			enrollmentClosesAt,
			courseDeadlineAt,
			enrollmentCap,
			slashBps: 5000,
			protocolFeeBps: 0,
			bonusCapBps: 0,
			principalUnits: principal.toString(),
			sponsorUnits: sponsorUnits.toString(),
			courseDurationSeconds,
			extensionSeconds,
		};
		const reserveFile = `${prefix}-reserve-keypair.json`;
		try {
			await writeJson(reserveFile, [...reserve.secretKey], "wx");
		} catch (error) {
			if (error.code !== "EEXIST") throw error;
			plan.reserve = pub((await loadKey(`${prefix}-reserve`)).publicKey);
		}
	}
	const keys = [
		plan.mint,
		plan.reserve,
		...Object.values(roleAddresses),
		...learners.map(pub),
	];
	assert.equal(
		new Set(keys).size,
		keys.length,
		"Mint, learner wallets and roles must be distinct.",
	);
	assert(
		keys.every((key) => PublicKey.isOnCurve(new PublicKey(key).toBytes())),
		"Expected mint and wallet public keys.",
	);
	const accounts = deriveAccounts(plan.cohortId, roles.operator.publicKey);
	const state = await snapshot(connection, accounts, learners, roles);
	if (state.exists) {
		assert(
			saved,
			"The open course already exists. Use apply with the approved plan.",
		);
		await writeHandoff(program, prefix, planHash, plan, accounts, state);
		return;
	}

	for (const [index, role] of feeRoles.entries()) {
		assert(
			state.feeBalances[index] >= 1_000_000,
			`Fund the Devnet ${role} with at least 0.001 SOL before simulation.`,
		);
	}
	const instructions = await provisioningInstructions(
		program,
		plan,
		accounts,
		state,
		learners,
	);
	const message = new TransactionMessage({
		payerKey: roles.deployer.publicKey,
		instructions,
		recentBlockhash: pub(SystemProgram.programId),
	}).compileToLegacyMessage();
	const transactionSha256 = sha256(message.serialize());
	if (saved) {
		assert.equal(
			transactionSha256,
			plan.transactionSha256,
			"Funding or instructions changed since simulation. Simulate a new run.",
		);
	}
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
		"Provisioning exceeds the Solana packet limit.",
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
		await writeJson(planFile, { ...plan, transactionSha256 }, "wx");
		console.log(
			JSON.stringify(
				{
					planSha256: sha256(await readFile(path(planFile))),
					policy: pub(accounts.policy),
					bonusVault: pub(accounts.bonusVault),
					sponsorUnits: plan.sponsorUnits,
					transactionBytes: rawTransaction.length,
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
	const after = await snapshot(
		connection,
		accounts,
		learners,
		roles,
		confirmation.context.slot,
	);
	await writeHandoff(
		program,
		prefix,
		planHash,
		plan,
		accounts,
		after,
		signature,
	);
}

if (import.meta.main) {
	main().catch((error) => {
		console.error(error.message);
		process.exitCode = 1;
	});
}
