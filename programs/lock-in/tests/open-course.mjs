import assert from "node:assert/strict";
import anchor from "@anchor-lang/core";
import {
	ASSOCIATED_TOKEN_PROGRAM_ID,
	getAccount,
	getAssociatedTokenAddressSync,
	getOrCreateAssociatedTokenAccount,
	mintTo,
	TOKEN_PROGRAM_ID,
	transfer,
} from "@solana/spl-token";
import {
	Keypair,
	PublicKey,
	SystemProgram,
	Transaction,
} from "@solana/web3.js";

const { BN } = anchor;

export async function verifyOpenCourseV2({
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
			[Buffer.from(prefix), ...keys.map((key) => key.toBuffer())],
			program.programId,
		)[0];
	const operator = Keypair.generate();
	const wallets = Array.from({ length: 3 }, () => Keypair.generate());
	const tokenProgram = TOKEN_PROGRAM_ID;
	const systemProgram = SystemProgram.programId;
	const cohortId = Buffer.alloc(16, 48);
	const [policy] = PublicKey.findProgramAddressSync(
		[Buffer.from("cohort_open_v2"), operator.publicKey.toBuffer(), cohortId],
		program.programId,
	);
	const enrollment = derive("enrollment", policy);
	const bonusPool = derive("bonus_pool", policy);
	const bonusVault = getAssociatedTokenAddressSync(mint, bonusPool, true);
	const schedule = derive("self_paced_schedule", policy);
	const rewardPool = derive("fixed_reward_pool", policy);
	const principal = 20_000_009n;
	const reward = 2_000_000n;
	const slash = principal / 4n;
	const courseDuration = 120;
	const extensionDuration = 30;
	const reviewDuration = 30;
	const amount = async (account) =>
		(await getAccount(connection, account)).amount;
	const reserved = async () =>
		BigInt(
			(
				await program.account.fixedRewardPool.fetch(rewardPool)
			).reserved.toString(),
		);
	await provider.sendAndConfirm(
		new Transaction().add(
			...[operator, ...wallets].map(({ publicKey: toPubkey }) =>
				SystemProgram.transfer({
					fromPubkey: payer.publicKey,
					toPubkey,
					lamports: 100_000_000,
				}),
			),
		),
	);
	const config = {
		cohortId: [...cohortId],
		principal: new BN(principal.toString()),
		slashBps: 2500,
		enrollmentOpensAt: new BN(0),
		enrollmentClosesAt: new BN(1),
		courseDeadlineAt: new BN(2),
		reviewSeconds: new BN(reviewDuration),
		appealSeconds: new BN(15),
		appealReviewSeconds: new BN(30),
		enrollmentCap: 1,
		rubricVersion: "solana-foundations-v1",
		verifier: verifier.publicKey,
		appealReviewer: reviewer.publicKey,
		reserve: Keypair.generate().publicKey,
		feeDestination: null,
		protocolFeeBps: 0,
		bonusCapBps: 0,
		poolFinalizeDeadlineAt: new BN("253402300999"),
		claimDurationSeconds: new BN(12),
	};
	await program.methods
		.initializeOpenCourseV2(
			config,
			new BN(courseDuration),
			new BN(extensionDuration),
		)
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
			rewardPool,
		})
		.signers([operator])
		.rpc();

	async function learnerActions(wallet) {
		const learner = wallet.publicKey;
		const { address: learnerToken } = await getOrCreateAssociatedTokenAccount(
			connection,
			payer,
			mint,
			learner,
		);
		await mintTo(connection, payer, mint, learnerToken, payer, principal);
		const commitment = derive("commitment", policy, learner);
		const vault = derive("vault", commitment);
		const rewardReceipt = derive("fixed_reward_receipt", commitment);
		const stakeAccounts = {
			policy,
			commitment,
			learner,
			mint,
			learnerToken,
			vault,
			bonusPool,
			bonusVault,
			tokenProgram,
		};
		return {
			learner,
			learnerToken,
			commitment,
			vault,
			rewardReceipt,
			open: () =>
				program.methods
					.openCourseCommitmentV2()
					.accountsStrict({
						...stakeAccounts,
						enrollment,
						systemProgram,
						schedule,
						rewardPool,
						rewardReceipt,
					})
					.signers([wallet])
					.rpc(),
			withdraw: () =>
				program.methods
					.requestWithdrawalV2()
					.accountsStrict({ learner, policy, commitment })
					.signers([wallet])
					.rpc(),
			appeal: () =>
				program.methods
					.appealV2()
					.accountsStrict({ learner, policy, commitment })
					.signers([wallet])
					.rpc(),
			settleStake: () =>
				program.methods
					.settleCommitmentV2()
					.accountsStrict(stakeAccounts)
					.rpc(),
			settleReward: () =>
				program.methods
					.settleFixedRewardV2()
					.accountsStrict({
						policy,
						commitment,
						bonusPool,
						bonusVault,
						rewardPool,
						rewardReceipt,
						mint,
						learner,
						learnerToken,
						tokenProgram,
					})
					.rpc(),
		};
	}

	const pass = await learnerActions(wallets[0]);
	const fail = await learnerActions(wallets[1]);
	const cancel = await learnerActions(wallets[2]);
	const legacyPermit = derive("permit", policy, pass.learner);
	await program.methods
		.grantPermitV2(pass.learner)
		.accountsStrict({
			operator: operator.publicKey,
			policy,
			permit: legacyPermit,
			systemProgram,
		})
		.signers([operator])
		.rpc();
	await assert.rejects(
		program.methods
			.openSelfPacedCommitmentV2()
			.accountsStrict({
				learner: pass.learner,
				policy,
				enrollment,
				permit: legacyPermit,
				mint,
				learnerToken: pass.learnerToken,
				commitment: pass.commitment,
				vault: pass.vault,
				tokenProgram,
				systemProgram,
				schedule,
			})
			.signers([wallets[0]])
			.rpc(),
		/WrongCohortMode/,
	);
	const currentEnrollment = async () =>
		(await program.account.cohortEnrollment.fetch(enrollment)).count;
	const assertRejectedOpen = async (
		learner,
		expectedError,
		count,
		reservation,
	) => {
		await assert.rejects(learner.open(), expectedError);
		const accounts = await connection.getMultipleAccountsInfo([
			learner.commitment,
			learner.vault,
			learner.rewardReceipt,
		]);
		assert.deepEqual(accounts, [null, null, null]);
		assert.equal(await amount(learner.learnerToken), principal);
		assert.equal(await currentEnrollment(), count);
		assert.equal(await reserved(), reservation);
	};
	await assertRejectedOpen(pass, /RewardPoolInsufficient/, 0, 0n);

	const sponsorToken = (
		await getOrCreateAssociatedTokenAccount(
			connection,
			payer,
			mint,
			payer.publicKey,
		)
	).address;
	await mintTo(connection, payer, mint, sponsorToken, payer, 2n * reward);
	await transfer(
		connection,
		payer,
		sponsorToken,
		bonusVault,
		payer,
		2n * reward,
	);
	const setPaused = (paused) =>
		program.methods
			.setEnrollmentPausedV2(paused)
			.accountsStrict({ operator: operator.publicKey, policy, enrollment })
			.signers([operator])
			.rpc();
	await setPaused(true);
	await assertRejectedOpen(pass, /EnrollmentClosed/, 0, 0n);
	await setPaused(false);

	await pass.open();
	await fail.open();
	assert.equal(await currentEnrollment(), 2);
	assert.equal(await amount(pass.vault), principal);
	assert.equal(await amount(pass.learnerToken), 0n);
	assert.equal(await reserved(), 2n * reward);
	await assertRejectedOpen(cancel, /RewardPoolInsufficient/, 2, 2n * reward);
	await assert.rejects(pass.open(), /already in use/i);
	await assert.rejects(
		program.methods
			.finalizeBonusPoolV2()
			.accountsStrict({ policy, enrollment, bonusPool })
			.rpc(),
		/WrongCohortMode/,
	);
	await assert.rejects(pass.settleReward(), /FixedRewardPrincipalNotSettled/);

	const opened = await program.account.commitment.fetch(pass.commitment);
	assert.equal(
		opened.cutoffAt.toNumber(),
		opened.lockedAt.toNumber() + courseDuration,
	);
	assert.equal(
		opened.reviewDueAt.toNumber(),
		opened.cutoffAt.toNumber() + reviewDuration,
	);
	await program.methods
		.extendSelfPacedCommitmentV2()
		.accountsStrict({
			learner: pass.learner,
			policy,
			schedule,
			commitment: pass.commitment,
			extension: derive("commitment_extension", pass.commitment),
			systemProgram,
		})
		.signers([wallets[0]])
		.rpc();
	const extended = await program.account.commitment.fetch(pass.commitment);
	assert.equal(
		extended.cutoffAt.toNumber(),
		opened.cutoffAt.toNumber() + extensionDuration,
	);
	await program.methods
		.recordPassV2(opened.lockedAt)
		.accountsStrict({
			verifier: verifier.publicKey,
			policy,
			commitment: pass.commitment,
			bonusPool,
		})
		.signers([verifier])
		.rpc();
	await pass.settleStake();
	assert.equal(await amount(pass.learnerToken), principal);
	assert.equal(await reserved(), 2n * reward);
	await pass.settleReward();
	assert.equal(await amount(pass.learnerToken), principal + reward);
	assert.equal(await amount(bonusVault), reward);
	assert.equal(await reserved(), reward);
	const receipt = await program.account.fixedRewardReceipt.fetch(
		pass.rewardReceipt,
	);
	assert(receipt.commitment.equals(pass.commitment));
	assert.equal(BigInt(receipt.amount.toString()), reward);
	assert(receipt.settledAt.gte(opened.lockedAt));
	await assert.rejects(pass.settleReward(), /FixedRewardAlreadySettled/);
	assert.equal(await amount(pass.learnerToken), principal + reward);

	await fail.withdraw();
	await program.methods
		.recordProvisionalFailV2()
		.accountsStrict({
			verifier: verifier.publicKey,
			policy,
			commitment: fail.commitment,
		})
		.signers([verifier])
		.rpc();
	await fail.appeal();
	await program.methods
		.resolveAppealV2({ fail: {} })
		.accountsStrict({
			reviewer: reviewer.publicKey,
			policy,
			commitment: fail.commitment,
			bonusPool,
		})
		.signers([reviewer])
		.rpc();
	await fail.settleStake();
	assert.equal(await amount(bonusVault), reward + slash);
	await fail.settleReward();
	assert.equal(await amount(fail.learnerToken), principal - slash);
	assert.equal(await reserved(), 0n);

	await cancel.open();
	assert.equal(await reserved(), reward);
	await program.methods
		.cancelIncidentV2(Array(32).fill(5))
		.accountsStrict({
			operator: operator.publicKey,
			policy,
			commitment: cancel.commitment,
		})
		.signers([operator])
		.rpc();
	await cancel.settleStake();
	await cancel.settleReward();
	assert.equal(await amount(cancel.learnerToken), principal);
	assert.equal(await amount(bonusVault), reward + slash);
	assert.equal(await reserved(), 0n);
}
