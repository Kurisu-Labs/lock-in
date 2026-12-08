import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { setTimeout as delay } from "node:timers/promises";
import anchor from "@anchor-lang/core";
import {
	ASSOCIATED_TOKEN_PROGRAM_ID,
	getAccount,
	getAssociatedTokenAddressSync,
	getOrCreateAssociatedTokenAccount,
	mintTo,
	TOKEN_PROGRAM_ID,
} from "@solana/spl-token";
import {
	Keypair,
	PublicKey,
	SystemProgram,
	Transaction,
} from "@solana/web3.js";

const { BN, EventParser } = anchor;
const loader = new PublicKey("BPFLoaderUpgradeab1e11111111111111111111111");

export async function verifyBonusPoolV2({
	connection,
	provider,
	program,
	payer,
	mint,
	verifier,
	reviewer,
}) {
	const derive = (prefix, ...keys) =>
		PublicKey.findProgramAddressSync(
			[
				Buffer.from(prefix),
				...keys.map((key) =>
					key instanceof PublicKey ? key.toBuffer() : Buffer.from(key),
				),
			],
			program.programId,
		)[0];
	const chainTime = async () =>
		connection.getBlockTime(await connection.getSlot("confirmed"));
	const waitUntil = async (deadline) => {
		for (let attempt = 0; attempt < 120; attempt += 1) {
			const now = await chainTime();
			if (now !== null && now >= deadline) return;
			await delay(300);
		}
		throw new Error("Validator clock did not reach the deadline");
	};
	const balance = async (account) =>
		(await getAccount(connection, account)).amount;
	const operator = Keypair.generate();
	const wallets = Array.from({ length: 4 }, () => Keypair.generate());
	const reserve = Keypair.generate().publicKey;
	const principal = 20_000_000n;
	await provider.sendAndConfirm(
		new Transaction().add(
			...[operator, ...wallets].map((wallet) =>
				SystemProgram.transfer({
					fromPubkey: payer.publicKey,
					toPubkey: wallet.publicKey,
					lamports: 100_000_000,
				}),
			),
		),
	);
	const tokens = await Promise.all(
		wallets.map(async (wallet) => {
			const { address } = await getOrCreateAssociatedTokenAccount(
				connection,
				payer,
				mint,
				wallet.publicKey,
			);
			await mintTo(connection, payer, mint, address, payer, principal);
			return address;
		}),
	);
	const { address: reserveToken } = await getOrCreateAssociatedTokenAccount(
		connection,
		payer,
		mint,
		reserve,
	);
	const programData = PublicKey.findProgramAddressSync(
		[program.programId.toBuffer()],
		loader,
	)[0];
	const protocolConfig = derive("protocol_config");
	const initializeCap = (authority, signers) =>
		program.methods
			.initializeProtocolConfig(5000)
			.accountsStrict({
				authority,
				program: program.programId,
				programData,
				protocolConfig,
				systemProgram: SystemProgram.programId,
			})
			.signers(signers)
			.rpc();
	await assert.rejects(
		initializeCap(operator.publicKey, [operator]),
		/UnauthorizedProtocol/,
	);
	await initializeCap(payer.publicKey, []);
	const updateCap = (authority, signers, cap) =>
		program.methods
			.updateProtocolConfig(cap)
			.accountsStrict({ authority, protocolConfig })
			.signers(signers)
			.rpc();
	await assert.rejects(
		updateCap(operator.publicKey, [operator], 5001),
		/UnauthorizedProtocol/,
	);
	await assert.rejects(
		updateCap(payer.publicKey, [], 10000),
		/SlashCapExceeded/,
	);

	const cohortId = Buffer.alloc(16, 22);
	const policy = derive("cohort_v2", operator.publicKey, cohortId);
	const enrollment = derive("enrollment", policy);
	const bonusPool = derive("bonus_pool", policy);
	const bonusVault = getAssociatedTokenAddressSync(mint, bonusPool, true);
	const precreatedVault = await getOrCreateAssociatedTokenAccount(
		connection,
		payer,
		mint,
		bonusPool,
		true,
	);
	assert(precreatedVault.address.equals(bonusVault));
	const now = await chainTime();
	assert.notEqual(now, null);
	const enrollmentCloses = now + 20;
	const courseDeadline = now + 30;
	const config = {
		cohortId: [...cohortId],
		principal: new BN(principal.toString()),
		slashBps: 5000,
		enrollmentOpensAt: new BN(now - 5),
		enrollmentClosesAt: new BN(enrollmentCloses),
		courseDeadlineAt: new BN(courseDeadline),
		reviewSeconds: new BN(30),
		appealSeconds: new BN(2),
		appealReviewSeconds: new BN(30),
		enrollmentCap: 4,
		rubricVersion: "solana-foundations-v1",
		verifier: verifier.publicKey,
		appealReviewer: reviewer.publicKey,
		reserve,
		feeDestination: null,
		protocolFeeBps: 0,
		bonusCapBps: 2000,
		poolFinalizeDeadlineAt: new BN(courseDeadline + 62),
		claimDurationSeconds: new BN(12),
	};
	const initialize = (values) =>
		program.methods
			.initializeCohortV2(values)
			.accountsStrict({
				operator: operator.publicKey,
				protocolConfig,
				mint,
				policy,
				enrollment,
				bonusPool,
				bonusVault,
				tokenProgram: TOKEN_PROGRAM_ID,
				associatedTokenProgram: ASSOCIATED_TOKEN_PROGRAM_ID,
				systemProgram: SystemProgram.programId,
			})
			.signers([operator])
			.rpc();
	await assert.rejects(
		initialize({ ...config, slashBps: 5001 }),
		/SlashCapExceeded/,
	);
	await assert.rejects(
		initialize({ ...config, reserve: config.verifier }),
		/InvalidPoolRoles/,
	);
	await assert.rejects(
		initialize({ ...config, reserve: bonusPool }),
		/InvalidPoolDestination/,
	);
	await assert.rejects(
		initialize({ ...config, protocolFeeBps: 500, feeDestination: bonusPool }),
		/InvalidPoolDestination/,
	);
	await initialize(config);
	await updateCap(payer.publicKey, [], 4900);
	assert.equal(
		(await program.account.cohortPolicyV2.fetch(policy)).maxSlashBps,
		5000,
	);

	const entries = await Promise.all(
		wallets.map(async (wallet, index) => {
			const learner = wallet.publicKey;
			const learnerToken = tokens[index];
			const permit = derive("permit", policy, learner);
			const commitment = derive("commitment", policy, learner);
			const vault = derive("vault", commitment);
			await program.methods
				.grantPermitV2(learner)
				.accountsStrict({
					operator: operator.publicKey,
					policy,
					permit,
					systemProgram: SystemProgram.programId,
				})
				.signers([operator])
				.rpc();
			await program.methods
				.openCommitmentV2()
				.accountsStrict({
					learner,
					policy,
					enrollment,
					permit,
					mint,
					learnerToken,
					commitment,
					vault,
					tokenProgram: TOKEN_PROGRAM_ID,
					systemProgram: SystemProgram.programId,
				})
				.signers([wallet])
				.rpc();
			const { lockedAt } = await program.account.commitment.fetch(commitment);
			return { wallet, learner, learnerToken, commitment, vault, lockedAt };
		}),
	);
	const [first, second, failed, incident] = entries;
	const finalize = () =>
		program.methods
			.finalizeBonusPoolV2()
			.accountsStrict({ policy, enrollment, bonusPool })
			.rpc();
	await assert.rejects(finalize(), /PoolNotReady/);

	for (const { commitment, lockedAt } of [first, second]) {
		await program.methods
			.recordPassV2(lockedAt)
			.accountsStrict({
				verifier: verifier.publicKey,
				policy,
				commitment,
				bonusPool,
			})
			.signers([verifier])
			.rpc();
	}
	await program.methods
		.requestWithdrawalV2()
		.accountsStrict({
			learner: failed.learner,
			policy,
			commitment: failed.commitment,
		})
		.signers([failed.wallet])
		.rpc();
	await program.methods
		.recordProvisionalFailV2()
		.accountsStrict({
			verifier: verifier.publicKey,
			policy,
			commitment: failed.commitment,
		})
		.signers([verifier])
		.rpc();
	const cancel = (hash) =>
		program.methods
			.cancelIncidentV2(hash)
			.accountsStrict({
				operator: operator.publicKey,
				policy,
				commitment: incident.commitment,
			})
			.signers([operator])
			.rpc();
	await assert.rejects(cancel(Array(32).fill(0)), /MissingIncidentReason/);
	const reasonHash = [
		...createHash("sha256").update("Local test incident").digest(),
	];
	const incidentSignature = await cancel(reasonHash);
	const incidentTx = await connection.getTransaction(incidentSignature, {
		commitment: "confirmed",
	});
	const incidentEvents = [
		...new EventParser(program.programId, program.coder).parseLogs(
			incidentTx.meta.logMessages,
		),
	];
	assert.deepEqual(incidentEvents[0]?.data.reasonHash, reasonHash);
	const failure = await program.account.commitment.fetch(failed.commitment);
	await waitUntil(failure.appealClosesAt.toNumber());
	await program.methods
		.finalizeUnappealedFailV2()
		.accountsStrict({
			policy,
			commitment: failed.commitment,
		})
		.rpc();
	await program.methods
		.setEnrollmentPausedV2(true)
		.accountsStrict({
			operator: operator.publicKey,
			policy,
			enrollment,
		})
		.signers([operator])
		.rpc();
	const settle = ({ commitment, learner, learnerToken, vault }) =>
		program.methods
			.settleCommitmentV2()
			.accountsStrict({
				policy,
				commitment,
				learner,
				mint,
				learnerToken,
				vault,
				bonusPool,
				bonusVault,
				tokenProgram: TOKEN_PROGRAM_ID,
			})
			.rpc();
	const settlements = [];
	for (const entry of entries) settlements.push(await settle(entry));
	await assert.rejects(settle(failed), /CommitmentNotFinal/);
	assert.deepEqual(await Promise.all(tokens.map(balance)), [
		principal,
		principal,
		10_000_000n,
		principal,
	]);
	assert.equal(await balance(bonusVault), 10_000_000n);
	assert.equal(await balance(reserveToken), 0n);
	await mintTo(connection, payer, mint, bonusVault, payer, 1n);

	await waitUntil(enrollmentCloses);
	const finalized = await finalize();
	await assert.rejects(finalize(), /PoolNotOpen/);
	const claim = ({ commitment, learner, learnerToken }) =>
		program.methods
			.claimBonusV2()
			.accountsStrict({
				payer: payer.publicKey,
				commitment,
				learner,
				learnerToken,
				policy,
				mint,
				bonusPool,
				bonusVault,
				bonusClaim: derive("bonus_claim", bonusPool, commitment),
				tokenProgram: TOKEN_PROGRAM_ID,
				systemProgram: SystemProgram.programId,
			})
			.rpc();
	await assert.rejects(claim(failed), /NoBonusAvailable/);
	const firstClaim = await claim(first);
	await assert.rejects(
		claim(first),
		/already in use|AccountAlreadyInitialized/,
	);
	const secondClaim = await claim(second);
	assert.deepEqual(await Promise.all(tokens.slice(0, 2).map(balance)), [
		24_000_000n,
		24_000_000n,
	]);
	const snapshot = await program.account.cohortBonusPool.fetch(bonusPool);
	assert.equal(snapshot.slashRecorded.toString(), "10000000");
	assert.equal(snapshot.bonusPaid.toString(), "8000000");
	await waitUntil(snapshot.claimDeadlineAt.toNumber());
	const close = (destination) =>
		program.methods
			.closeBonusPoolV2()
			.accountsStrict({
				policy,
				mint,
				bonusPool,
				bonusVault,
				tokenProgram: TOKEN_PROGRAM_ID,
				reserveToken: destination,
				feeToken: null,
			})
			.rpc();
	await assert.rejects(close(first.learnerToken), /InvalidPoolDestination/);
	const closed = await close(reserveToken);
	assert.equal(await balance(reserveToken), 2_000_000n);
	assert.equal(await balance(bonusVault), 1n);
	await assert.rejects(close(reserveToken), /PoolNotFinalized/);
	assert.deepEqual(
		(await program.account.cohortBonusPool.fetch(bonusPool)).status,
		{ closed: {} },
	);
	return { settlements, finalized, firstClaim, secondClaim, closed };
}
