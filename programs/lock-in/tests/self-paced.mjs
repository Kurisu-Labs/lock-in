import assert from "node:assert/strict";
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

const { BN } = anchor;

export async function verifySelfPacedV2({
	connection,
	provider,
	program,
	payer,
	mint,
	verifier,
	reviewer,
}) {
	const derive = (prefix, ...seeds) =>
		PublicKey.findProgramAddressSync(
			[Buffer.from(prefix), ...seeds],
			program.programId,
		)[0];
	const operator = Keypair.generate();
	const wallet = Keypair.generate();
	const learner = wallet.publicKey;
	const systemProgram = SystemProgram.programId;
	const tokenProgram = TOKEN_PROGRAM_ID;
	const principal = 20_000_000n;
	const duration = 120;
	const grace = 30;
	const review = 30;
	await provider.sendAndConfirm(
		new Transaction().add(
			...[operator.publicKey, learner].map((toPubkey) =>
				SystemProgram.transfer({
					fromPubkey: payer.publicKey,
					toPubkey,
					lamports: 100_000_000,
				}),
			),
		),
	);
	const { address: learnerToken } = await getOrCreateAssociatedTokenAccount(
		connection,
		payer,
		mint,
		learner,
	);
	await mintTo(connection, payer, mint, learnerToken, payer, principal);

	const cohortId = Buffer.alloc(16, 37);
	const policy = derive(
		"cohort_sp_v2",
		operator.publicKey.toBuffer(),
		cohortId,
	);
	const schedule = derive("self_paced_schedule", policy.toBuffer());
	const enrollment = derive("enrollment", policy.toBuffer());
	const bonusPool = derive("bonus_pool", policy.toBuffer());
	const bonusVault = getAssociatedTokenAddressSync(mint, bonusPool, true);
	const now = await connection.getBlockTime(await connection.getSlot());
	assert.notEqual(now, null);
	const enrollmentCloses = now + 60;
	const upperBound = enrollmentCloses + duration + grace;
	const config = {
		cohortId: [...cohortId],
		principal: new BN(principal.toString()),
		slashBps: 1000,
		enrollmentOpensAt: new BN(now - 5),
		enrollmentClosesAt: new BN(enrollmentCloses),
		courseDeadlineAt: new BN(upperBound),
		reviewSeconds: new BN(review),
		appealSeconds: new BN(10),
		appealReviewSeconds: new BN(30),
		enrollmentCap: 1,
		rubricVersion: "solana-foundations-v1",
		verifier: verifier.publicKey,
		appealReviewer: reviewer.publicKey,
		reserve: Keypair.generate().publicKey,
		feeDestination: null,
		protocolFeeBps: 0,
		bonusCapBps: 0,
		poolFinalizeDeadlineAt: new BN(upperBound + review + 40),
		claimDurationSeconds: new BN(12),
	};
	await program.methods
		.initializeSelfPacedCohortV2(config, new BN(duration), new BN(grace))
		.accountsStrict({
			operator: operator.publicKey,
			protocolConfig: derive("protocol_config"),
			mint,
			policy,
			enrollment,
			bonusPool,
			bonusVault,
			tokenProgram,
			associatedTokenProgram: ASSOCIATED_TOKEN_PROGRAM_ID,
			systemProgram,
			schedule,
		})
		.signers([operator])
		.rpc();
	const storedSchedule =
		await program.account.selfPacedSchedule.fetch(schedule);
	assert(storedSchedule.policy.equals(policy));
	assert.equal(storedSchedule.courseDurationSeconds.toNumber(), duration);
	assert.equal(storedSchedule.extensionSeconds.toNumber(), grace);

	const permit = derive("permit", policy.toBuffer(), learner.toBuffer());
	await program.methods
		.grantPermitV2(learner)
		.accountsStrict({
			operator: operator.publicKey,
			policy,
			permit,
			systemProgram,
		})
		.signers([operator])
		.rpc();
	const commitment = derive(
		"commitment",
		policy.toBuffer(),
		learner.toBuffer(),
	);
	const vault = derive("vault", commitment.toBuffer());
	const openAccounts = {
		learner,
		policy,
		enrollment,
		permit,
		mint,
		learnerToken,
		commitment,
		vault,
		tokenProgram,
		systemProgram,
	};
	await program.methods
		.openSelfPacedCommitmentV2()
		.accountsStrict({ ...openAccounts, schedule })
		.signers([wallet])
		.rpc();
	const opened = await program.account.commitment.fetch(commitment);
	assert.equal(
		opened.cutoffAt.toNumber(),
		opened.lockedAt.toNumber() + duration,
	);
	assert.equal(
		opened.reviewDueAt.toNumber(),
		opened.cutoffAt.toNumber() + review,
	);
	assert.equal((await getAccount(connection, learnerToken)).amount, 0n);
	assert.equal((await getAccount(connection, vault)).amount, principal);

	const extension = derive("commitment_extension", commitment.toBuffer());
	const extend = () =>
		program.methods
			.extendSelfPacedCommitmentV2()
			.accountsStrict({
				learner,
				policy,
				schedule,
				commitment,
				extension,
				systemProgram,
			})
			.signers([wallet])
			.rpc();
	await extend();
	const receipt = await program.account.commitmentExtension.fetch(extension);
	assert(receipt.commitment.equals(commitment));
	assert(
		receipt.usedAt.gte(opened.lockedAt) && receipt.usedAt.lt(opened.cutoffAt),
	);
	await assert.rejects(extend(), /already in use/i);
	const extended = await program.account.commitment.fetch(commitment);
	assert.equal(
		extended.cutoffAt.toNumber(),
		opened.cutoffAt.toNumber() + grace,
	);
	assert.equal(
		extended.reviewDueAt.toNumber(),
		opened.reviewDueAt.toNumber() + grace,
	);
	assert.equal((await getAccount(connection, vault)).amount, principal);

	await program.methods
		.recordPassV2(opened.lockedAt)
		.accountsStrict({
			verifier: verifier.publicKey,
			policy,
			commitment,
			bonusPool,
		})
		.signers([verifier])
		.rpc();
	await program.methods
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
			tokenProgram,
		})
		.rpc();
	const settled = await program.account.commitment.fetch(commitment);
	assert("settled" in settled.state);
	assert.equal((await getAccount(connection, learnerToken)).amount, principal);
	assert.equal((await getAccount(connection, vault)).amount, 0n);
}
