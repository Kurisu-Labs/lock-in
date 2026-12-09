import assert from "node:assert/strict";
import { createHash, randomUUID } from "node:crypto";
import { readFile, rename, writeFile } from "node:fs/promises";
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
const mint = new PublicKey("hqD32Loe4hw3XCsYtCgm5mMFQNXyDf9bfHgyzkZbBUG");
const loader = new PublicKey("BPFLoaderUpgradeab1e11111111111111111111111");
const principal = 20_000_000n;
const price = 3_000_000n;
const cashback = 1_000_000n;
const cap = 2;
const slashBps = 5000;
const learnerFunding = principal + price;
const sponsorFunding = cashback * BigInt(cap);
const rubricVersion = "batch5-quiz-only-v1";
const learnerLamports = 40_000_000;
const operatorLamports = 50_000_000;
const signerLamports = 1_000_000;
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

function seconds(env, fallback, min, max) {
	const value = Number(process.env[env] ?? fallback);
	assert(
		Number.isSafeInteger(value) && value >= min && value <= max,
		`${env} must be an integer between ${min} and ${max} seconds.`,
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

async function localRole(run, name, create) {
	const file = `${run}-hybrid-${name}`;
	if (create) {
		const generated = Keypair.generate();
		try {
			await writeJson(`${file}-keypair.json`, [...generated.secretKey], "wx");
		} catch (error) {
			if (error.code !== "EEXIST") throw error;
		}
	}
	return loadKey(file);
}

function ata(owner, allowOffCurve = false) {
	return getAssociatedTokenAddressSync(mint, owner, allowOffCurve);
}

function addresses(plan, roles, learners) {
	assert.match(plan.cohortId, /^[a-f0-9]{8}(-[a-f0-9]{4}){3}-[a-f0-9]{12}$/);
	const cohortId = Buffer.from(plan.cohortId.replaceAll("-", ""), "hex");
	const policy = derive(
		"cohort_hybrid_v2",
		roles.operator.publicKey.toBuffer(),
		cohortId,
	);
	const enrollment = derive("enrollment", policy.toBuffer());
	const bonusPool = derive("bonus_pool", policy.toBuffer());
	const offer = derive("hybrid_offer", policy.toBuffer());
	return {
		policy,
		enrollment,
		bonusPool,
		bonusVault: ata(bonusPool, true),
		offer,
		purchaseVault: derive("hybrid_purchase_vault", offer.toBuffer()),
		cashbackVault: derive("hybrid_cashback_vault", offer.toBuffer()),
		creatorToken: ata(roles.creator.publicKey),
		sponsorToken: ata(roles.sponsor.publicKey),
		reserveToken: ata(roles.reserve.publicKey),
		permits: learners.map((learner) =>
			derive("permit", policy.toBuffer(), learner.toBuffer()),
		),
	};
}

function cohortConfig(plan, roles) {
	const cfg = plan.config;
	return {
		cohortId: [...Buffer.from(plan.cohortId.replaceAll("-", ""), "hex")],
		principal: bn(cfg.principal),
		slashBps: cfg.slashBps,
		enrollmentOpensAt: bn(cfg.enrollmentOpensAt),
		enrollmentClosesAt: bn(cfg.enrollmentClosesAt),
		courseDeadlineAt: bn(cfg.courseDeadlineAt),
		reviewSeconds: bn(cfg.reviewSeconds),
		appealSeconds: bn(cfg.appealSeconds),
		appealReviewSeconds: bn(cfg.appealReviewSeconds),
		enrollmentCap: cfg.enrollmentCap,
		rubricVersion: cfg.rubricVersion,
		verifier: roles.verifier.publicKey,
		appealReviewer: roles.reviewer.publicKey,
		reserve: roles.reserve.publicKey,
		feeDestination: null,
		protocolFeeBps: cfg.protocolFeeBps,
		bonusCapBps: cfg.bonusCapBps,
		poolFinalizeDeadlineAt: bn(cfg.poolFinalizeDeadlineAt),
		claimDurationSeconds: bn(cfg.claimDurationSeconds),
	};
}

function tokenBalance(account, address, owner) {
	const token = unpackAccount(address, account);
	assert(
		token.owner.equals(owner) && token.mint.equals(mint) && !token.isFrozen,
		`Unexpected token account at ${pub(address)}.`,
	);
	return token.amount;
}

function balanceFloor(amount, minimum) {
	return amount < minimum ? minimum - amount : 0n;
}

async function prepareFunding(connection, minimumLamports, owner, minimum) {
	const token = ata(owner);
	const {
		value: [wallet, tokenAccount],
	} = await connection.getMultipleAccountsInfoAndContext(
		[owner, token],
		"finalized",
	);
	assert(
		!wallet || wallet.owner.equals(SystemProgram.programId),
		`Expected a system wallet at ${pub(owner)}.`,
	);
	const balance = tokenAccount ? tokenBalance(tokenAccount, token, owner) : 0n;
	return {
		createAta: !tokenAccount,
		mintUnits: balanceFloor(balance, minimum).toString(),
		lamports: Math.max(0, minimumLamports - (wallet?.lamports ?? 0)),
	};
}

function gasInstruction(payer, wallet, lamports) {
	return lamports
		? [
				SystemProgram.transfer({
					fromPubkey: payer,
					toPubkey: wallet,
					lamports,
				}),
			]
		: [];
}

function fundingInstructions(payer, wallet, funding) {
	const token = ata(wallet);
	const instructions = gasInstruction(payer, wallet, funding.lamports);
	if (funding.createAta) {
		instructions.push(
			createAssociatedTokenAccountIdempotentInstruction(
				payer,
				token,
				wallet,
				mint,
			),
		);
	}
	if (BigInt(funding.mintUnits) > 0n) {
		instructions.push(
			createMintToInstruction(mint, token, payer, BigInt(funding.mintUnits)),
		);
	}
	return instructions;
}

async function steps(program, plan, roles, learners, derived) {
	const payer = roles.deployer.publicKey;
	const operator = roles.operator.publicKey;
	const creator = roles.creator.publicKey;
	const sponsor = roles.sponsor.publicKey;
	const prepareSponsor = [
		...gasInstruction(payer, operator, plan.funding.operatorLamports),
		...fundingInstructions(payer, sponsor, plan.funding.sponsor),
	];
	const init = await program.methods
		.initializeHybridCohortV2(
			cohortConfig(plan, roles),
			bn(plan.price),
			bn(plan.cashback),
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
			offer: derived.offer,
			purchaseVault: derived.purchaseVault,
			cashbackVault: derived.cashbackVault,
			creator,
			sponsor,
			sponsorToken: derived.sponsorToken,
		})
		.instruction();
	const result = [
		{
			name: "cohort",
			marker: derived.policy,
			instructions: [...prepareSponsor, init],
			signers: [roles.deployer, roles.operator, roles.sponsor],
		},
	];

	for (const [index, learner] of learners.entries()) {
		const permit = derived.permits[index];
		const funding = fundingInstructions(
			payer,
			learner,
			plan.funding.learners[index],
		);
		if (index === 0) {
			for (const owner of [creator, roles.reserve.publicKey]) {
				funding.push(
					createAssociatedTokenAccountIdempotentInstruction(
						payer,
						ata(owner),
						owner,
						mint,
					),
				);
			}
		}
		const grant = await program.methods
			.grantPermitV2(learner)
			.accountsStrict({
				operator,
				policy: derived.policy,
				permit,
				systemProgram: SystemProgram.programId,
			})
			.instruction();
		result.push({
			name: `learner-${index + 1}`,
			marker: permit,
			funding,
			instructions: [grant, ...funding],
			signers: [roles.deployer, roles.operator],
		});
	}
	return result;
}

function compile(instructions, payer) {
	return new TransactionMessage({
		payerKey: payer.publicKey,
		instructions,
		recentBlockhash: pub(SystemProgram.programId),
	}).compileToLegacyMessage();
}

async function simulate(connection, instructions, signers) {
	const blockhash = await connection.getLatestBlockhash("finalized");
	const message = compile(instructions, signers[0]);
	message.recentBlockhash = blockhash.blockhash;
	const transaction = new VersionedTransaction(message);
	transaction.sign(signers);
	const raw = transaction.serialize();
	assert(
		raw.length <= 1232,
		"Provisioning transaction exceeds the Solana packet limit.",
	);
	const simulation = await connection.simulateTransaction(transaction, {
		commitment: "finalized",
		sigVerify: true,
	});
	assert(
		!simulation.value.err,
		JSON.stringify({
			simulationError: simulation.value.err,
			logs: simulation.value.logs,
		}),
	);
	return {
		raw,
		blockhash,
		slot: simulation.context.slot,
		units: simulation.value.unitsConsumed,
	};
}

async function verifyCohort(program, plan, derived, roles) {
	const {
		policy,
		enrollment,
		bonusPool,
		bonusVault,
		offer,
		purchaseVault,
		cashbackVault,
	} = derived;
	const [livePolicy, liveEnrollment, livePool, liveOffer, vaults] =
		await Promise.all([
			program.account.cohortPolicyV2.fetch(policy, "finalized"),
			program.account.cohortEnrollment.fetch(enrollment, "finalized"),
			program.account.cohortBonusPool.fetch(bonusPool, "finalized"),
			program.account.hybridOffer.fetch(offer, "finalized"),
			program.provider.connection.getMultipleAccountsInfo(
				[bonusVault, purchaseVault, cashbackVault],
				"finalized",
			),
		]);
	assert(
		livePolicy.operator.equals(roles.operator.publicKey) &&
			livePolicy.mint.equals(mint),
	);
	assert(livePolicy.tokenProgram.equals(TOKEN_PROGRAM_ID));
	assert.equal(livePolicy.maxSlashBps, plan.target.protocolMaxSlashBps);
	const coder = program.coder.accounts;
	const observed = await coder.encode("cohortPolicyV2", livePolicy);
	const expected = await coder.encode("cohortPolicyV2", {
		...livePolicy,
		config: cohortConfig(plan, roles),
	});
	assert(
		observed.equals(expected),
		"The finalized policy differs from the approved plan.",
	);
	assert(
		livePool.policy.equals(policy),
		"The bonus pool is for a different policy.",
	);
	assert(
		liveOffer.policy.equals(policy) &&
			liveOffer.creator.equals(roles.creator.publicKey) &&
			liveOffer.sponsor.equals(roles.sponsor.publicKey) &&
			liveOffer.price.eq(bn(plan.price)) &&
			liveOffer.cashback.eq(bn(plan.cashback)),
		"The finalized Hybrid offer differs from the approved plan.",
	);
	const balances = {
		bonus: tokenBalance(vaults[0], bonusVault, bonusPool),
		purchase: tokenBalance(vaults[1], purchaseVault, offer),
		cashback: tokenBalance(vaults[2], cashbackVault, offer),
	};
	if (liveEnrollment.count === 0 && !liveOffer.unusedCashbackReclaimed) {
		assert.equal(balances.bonus, 0n, "Expected an empty bonus vault.");
		assert.equal(balances.purchase, 0n, "Expected an empty purchase vault.");
		assert.equal(
			balances.cashback,
			sponsorFunding,
			"Expected a fully prefunded cashback vault.",
		);
	}
	return {
		enrolledCount: liveEnrollment.count,
		balances: Object.fromEntries(
			Object.entries(balances).map(([name, amount]) => [
				name,
				amount.toString(),
			]),
		),
	};
}

async function verifyLearner(program, derived, index, learner, requireFunding) {
	const connection = program.provider.connection;
	const permit = derived.permits[index];
	const token = ata(learner);
	const [livePermit, tokenAccount, lamports] = await Promise.all([
		program.account.enrollmentPermit.fetch(permit, "finalized"),
		connection.getAccountInfo(token, "finalized"),
		connection.getBalance(learner, "finalized"),
	]);
	assert(
		livePermit.policy.equals(derived.policy) &&
			livePermit.learner.equals(learner),
		"The finalized permit differs from the approved learner.",
	);
	const amount = tokenBalance(tokenAccount, token, learner);
	if (requireFunding)
		assert(
			amount >= learnerFunding && lamports >= learnerLamports,
			`Finalized funding is below the required balance for ${pub(learner)}.`,
		);
	return {
		wallet: pub(learner),
		permit: pub(permit),
		ata: pub(token),
		testUnits: amount.toString(),
		lamports,
	};
}

async function handoff(
	run,
	planHash,
	plan,
	state,
	derived,
	learners,
	receipts,
) {
	const addresses = Object.fromEntries(
		Object.entries(derived)
			.filter(([name]) => name !== "permits")
			.map(([name, key]) => [name, pub(key)]),
	);
	const result = {
		planSha256: planHash,
		...plan,
		...addresses,
		...state,
		configurationSignature: receipts.cohort,
		fundingSignatures: [receipts["learner-1"], receipts["learner-2"]],
		wallets: learners,
		enrollmentClosesAtUtc: new Date(
			plan.config.enrollmentClosesAt * 1000,
		).toISOString(),
		courseDeadlineAtUtc: new Date(
			plan.config.courseDeadlineAt * 1000,
		).toISOString(),
	};
	await writeJson(`${run}-hybrid-handoff.json`, result);
	await writeFile(
		path(`${run}-hybrid-public.env`),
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

async function optionalJson(file) {
	try {
		return await readJson(path(file));
	} catch (error) {
		if (error.code !== "ENOENT") throw error;
		return null;
	}
}

async function writeCheckpoint(file, checkpoint) {
	const temporary = `${file}.${randomUUID()}.tmp`;
	await writeJson(temporary, checkpoint, "wx");
	await rename(path(temporary), path(file));
}

async function liveFunding(connection, roles, learners) {
	const [operatorBalance, sponsor, ...wallets] = await Promise.all([
		connection.getBalance(roles.operator.publicKey, "finalized"),
		prepareFunding(
			connection,
			signerLamports,
			roles.sponsor.publicKey,
			sponsorFunding,
		),
		...learners.map((learner) =>
			prepareFunding(connection, learnerLamports, learner, learnerFunding),
		),
	]);
	return {
		operatorLamports: Math.max(0, operatorLamports - operatorBalance),
		sponsor,
		learners: wallets,
	};
}

function createPlan(now, target, idlSha256, roles, learners, funding) {
	const reviewSeconds = seconds("LOCKIN_SMOKE_REVIEW_SECONDS", 60, 30, 90);
	const enrollmentClosesAt =
		now + seconds("LOCKIN_SMOKE_ENROLLMENT_SECONDS", 1200, 600, 86_400);
	const courseDeadlineAt =
		enrollmentClosesAt +
		seconds("LOCKIN_SMOKE_CUTOFF_BUFFER_SECONDS", 60, 30, 86_400);
	const appealSeconds = 120;
	const appealReviewSeconds = 120;
	return {
		version: 1,
		target,
		idlSha256,
		cohortId: randomUUID(),
		learners: learners.map(pub),
		roles,
		mint: pub(mint),
		price: price.toString(),
		cashback: cashback.toString(),
		funding,
		config: {
			principal: principal.toString(),
			slashBps,
			enrollmentCap: cap,
			rubricVersion,
			bonusCapBps: 0,
			protocolFeeBps: 0,
			enrollmentOpensAt: now - 30,
			enrollmentClosesAt,
			courseDeadlineAt,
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
		},
	};
}

async function submitStep(
	connection,
	run,
	plan,
	planHash,
	step,
	testFunding,
	program,
) {
	const checkpointFile = `${run}-hybrid-${step.name}-checkpoint.json`;
	let checkpoint = await optionalJson(checkpointFile);
	if (checkpoint)
		assert.equal(
			checkpoint.planSha256,
			planHash,
			"Unexpected checkpoint plan hash.",
		);
	const existing = await connection.getAccountInfo(step.marker, "finalized");
	if (existing) {
		assert(
			existing.owner.equals(programId),
			"Unexpected provisioning marker owner.",
		);
		if (checkpoint?.finalized)
			return { signature: checkpoint.signature, created: false };
		const history = await connection.getSignaturesForAddress(
			step.marker,
			{},
			"finalized",
		);
		const signature = history.filter((entry) => !entry.err).at(-1)?.signature;
		assert(
			signature,
			`Could not recover the finalized signature for ${step.name}.`,
		);
		checkpoint = { planSha256: planHash, signature, finalized: true };
		await writeCheckpoint(checkpointFile, checkpoint);
		return { signature, created: false };
	}

	assert(
		!checkpoint?.finalized,
		"Finalized checkpoint is missing its on-chain marker.",
	);
	assert.deepEqual(
		await target(connection, program),
		plan.target,
		"The finalized program changed during apply.",
	);
	const slot = await connection.getSlot("finalized");
	const now = await connection.getBlockTime(slot);
	assert(
		Number.isSafeInteger(now) && now < plan.config.enrollmentClosesAt - 30,
		"The approved enrollment window is closed or too close to closing.",
	);
	await testFunding();
	const transaction = await simulate(
		connection,
		step.instructions,
		step.signers,
	);
	const signature = await connection.sendRawTransaction(transaction.raw, {
		preflightCommitment: "finalized",
		minContextSlot: transaction.slot,
	});
	checkpoint = { planSha256: planHash, signature, finalized: false };
	await writeCheckpoint(checkpointFile, checkpoint);
	console.log(`${step.name} submitted: ${signature}`);
	const confirmation = await connection.confirmTransaction(
		{ ...transaction.blockhash, signature },
		"finalized",
	);
	assert(
		!confirmation.value.err,
		`Provisioning failed: ${JSON.stringify(confirmation.value.err)}`,
	);
	await writeCheckpoint(checkpointFile, { ...checkpoint, finalized: true });
	return { signature, created: true };
}

async function main() {
	const [command, run, input, ...extra] = process.argv.slice(2);
	assert(
		!extra.length &&
			/^[a-z0-9][a-z0-9-]{0,39}$/.test(run ?? "") &&
			((command === "simulate" && input) ||
				(command === "apply" && /^[a-f0-9]{64}$/.test(input ?? ""))),
		"Usage: node programs/lock-in/scripts/hybrid-devnet.mjs simulate <run> <wallets.json>\n" +
			"       node programs/lock-in/scripts/hybrid-devnet.mjs apply <run> <printed-plan-sha256>",
	);
	process.umask(0o077);

	const simulateOnly = command === "simulate";
	const planFile = `${run}-hybrid-plan.json`;
	let plan = null;
	if (simulateOnly) {
		assert(
			!(await optionalJson(planFile)),
			"This run already has a plan. Use apply or choose a new run name.",
		);
	} else {
		const approved = await readFile(path(planFile));
		assert.equal(
			sha256(approved),
			input,
			"The saved plan does not match the approved SHA-256.",
		);
		plan = JSON.parse(approved.toString("utf8"));
		assert.equal(plan.version, 1);
		assert.equal(plan.mint, pub(mint));
	}

	const learnerInput = plan?.learners ?? (await readJson(input));
	assert(
		Array.isArray(learnerInput) &&
			learnerInput.length === 2 &&
			learnerInput.every((value) => typeof value === "string"),
		"Supply a JSON array of exactly two learner public addresses.",
	);
	const learners = learnerInput.map((value) => new PublicKey(value));

	const roles = Object.fromEntries(
		await Promise.all([
			...Object.entries(roleFiles).map(async ([name, file]) => [
				name,
				await loadKey(file),
			]),
			...["reserve", "creator", "sponsor"].map(async (name) => [
				name,
				await localRole(run, name, simulateOnly),
			]),
		]),
	);
	assert(roles.deployer.publicKey.equals(authority), "Unexpected deployer.");
	const roleAddresses = Object.fromEntries(
		Object.entries(roles).map(([name, signer]) => [
			name,
			pub(signer.publicKey),
		]),
	);
	const distinct = [
		mint,
		...Object.values(roles).map((keypair) => keypair.publicKey),
		...learners,
	];
	assert(
		distinct.every((key) => PublicKey.isOnCurve(key.toBytes())) &&
			new Set(distinct.map(pub)).size === distinct.length,
		"Use distinct signer, learner, and mint addresses.",
	);

	const rawIdl = await readFile(new URL("contracts/anchor/lock_in.json", repo));
	const idl = JSON.parse(rawIdl.toString("utf8"));
	assert.equal(idl.address, pub(programId), "Unexpected Lock-In IDL address.");
	const connection = new Connection(rpcUrl, "finalized");
	const program = new anchor.Program(
		idl,
		new anchor.AnchorProvider(connection, new anchor.Wallet(roles.deployer)),
	);
	assert.equal(
		typeof program.methods.initializeHybridCohortV2,
		"function",
		"The local Lock-In IDL lacks the Hybrid initializer.",
	);
	const [liveTarget, mintInfo] = await Promise.all([
		target(connection, program),
		getMint(connection, mint, "finalized"),
	]);
	assert(
		mintInfo.decimals === 6 &&
			mintInfo.mintAuthority?.equals(authority) &&
			!mintInfo.freezeAuthority,
		"Expected the existing six-decimal Devnet mint with the deployer authority and no freeze authority.",
	);
	const idlSha256 = sha256(rawIdl);
	if (plan) {
		assert.deepEqual(
			plan.target,
			liveTarget,
			"The finalized deployment changed since simulation.",
		);
		assert.equal(
			plan.idlSha256,
			idlSha256,
			"The IDL changed since simulation.",
		);
		assert.deepEqual(
			plan.roles,
			roleAddresses,
			"The local signers changed since simulation.",
		);
	} else {
		const slot = await connection.getSlot("finalized");
		const now = await connection.getBlockTime(slot);
		assert(Number.isSafeInteger(now), "Devnet chain time is unavailable.");
		const feeBalances = await connection.getMultipleAccountsInfo(
			feeRoles.map((name) => roles[name].publicKey),
			"finalized",
		);
		for (const [index, name] of feeRoles.entries()) {
			assert(
				(feeBalances[index]?.lamports ?? 0) >= signerLamports,
				`Fund the Devnet ${name} with at least 0.001 SOL before simulation.`,
			);
		}
		plan = createPlan(
			now,
			liveTarget,
			idlSha256,
			roleAddresses,
			learners,
			await liveFunding(connection, roles, learners),
		);
	}
	const derived = addresses(plan, roles, learners);
	const txSteps = await steps(program, plan, roles, learners, derived);
	const transactionSha256 = Object.fromEntries(
		txSteps.map(({ name, instructions }) => [
			name,
			sha256(compile(instructions, roles.deployer).serialize()),
		]),
	);
	if (simulateOnly) {
		const txSizes = Object.fromEntries(
			txSteps.map(({ name, instructions }) => {
				const transaction = new VersionedTransaction(
					compile(instructions, roles.deployer),
				);
				const size = transaction.serialize().length;
				assert(size <= 1232, `${name} exceeds the Solana packet limit.`);
				return [name, size];
			}),
		);
		const [cohort, ...grants] = txSteps;
		const init = await simulate(
			connection,
			cohort.instructions,
			cohort.signers,
		);
		const grantUnits = [];
		for (const step of grants) {
			// The grant needs the on-chain policy. Dry-run its independent funding instructions here.
			const funding = step.funding.length
				? await simulate(connection, step.funding, [roles.deployer])
				: null;
			grantUnits.push(funding?.units ?? 0);
		}
		plan.transactionSha256 = transactionSha256;
		await writeJson(planFile, plan, "wx");
		console.log(
			JSON.stringify(
				{
					simulated: true,
					planSha256: sha256(await readFile(path(planFile))),
					policy: pub(derived.policy),
					offer: pub(derived.offer),
					config: plan.config,
					txSizes,
					computeUnits: { cohort: init.units, learnerFunding: grantUnits },
				},
				null,
				2,
			),
		);
		return;
	}

	assert.deepEqual(
		plan.transactionSha256,
		transactionSha256,
		"Transaction instructions changed since simulation.",
	);
	const [cohortStep, ...learnerSteps] = txSteps;
	const cohort = await submitStep(
		connection,
		run,
		plan,
		input,
		cohortStep,
		async () => {
			const funding = await liveFunding(connection, roles, learners);
			assert.equal(
				plan.funding.operatorLamports,
				funding.operatorLamports,
				"Operator funding changed since simulation.",
			);
			assert.deepEqual(
				plan.funding.sponsor,
				funding.sponsor,
				"Sponsor funding changed since simulation.",
			);
		},
		program,
	);
	const state = await verifyCohort(program, plan, derived, roles);
	const receipts = { cohort: cohort.signature };
	const verifiedLearners = [];
	for (const [index, step] of learnerSteps.entries()) {
		const learner = learners[index];
		const result = await submitStep(
			connection,
			run,
			plan,
			input,
			step,
			async () => {
				const funding = await prepareFunding(
					connection,
					learnerLamports,
					learner,
					learnerFunding,
				);
				assert.deepEqual(
					plan.funding.learners[index],
					funding,
					`Funding changed for ${pub(learner)} since simulation.`,
				);
			},
			program,
		);
		receipts[step.name] = result.signature;
		verifiedLearners.push(
			await verifyLearner(
				program,
				derived,
				index,
				learner,
				result.created || state.enrolledCount === 0,
			),
		);
	}
	for (const name of ["creator", "reserve", "sponsor"]) {
		const token = derived[`${name}Token`];
		tokenBalance(
			await connection.getAccountInfo(token, "finalized"),
			token,
			roles[name].publicKey,
		);
	}
	await handoff(run, input, plan, state, derived, verifiedLearners, receipts);
}

main().catch((error) => {
	console.error(error.message);
	process.exitCode = 1;
});
