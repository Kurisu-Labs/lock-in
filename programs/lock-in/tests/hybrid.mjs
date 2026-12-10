import assert from "node:assert/strict";
import { setTimeout as delay } from "node:timers/promises";
import anchor from "@anchor-lang/core";
import {
	ASSOCIATED_TOKEN_PROGRAM_ID,
	createAccount,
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
const principal = 20_000_000n;
const price = 8_000_000n;
const cashback = 2_000_000n;

export async function verifyHybridV2({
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
	const sponsor = Keypair.generate();
	const creator = Keypair.generate().publicKey;
	const wallets = Array.from({ length: 3 }, () => Keypair.generate());
	const tokenProgram = TOKEN_PROGRAM_ID;
	const systemProgram = SystemProgram.programId;
	const amount = async (address) =>
		(await getAccount(connection, address)).amount;
	const tokenFor = async (owner) =>
		(await getOrCreateAssociatedTokenAccount(connection, payer, mint, owner))
			.address;
	const chainTime = async () =>
		connection.getBlockTime(await connection.getSlot("confirmed"));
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
	const [sponsorToken, creatorToken, ...learnerTokens] = await Promise.all(
		[
			sponsor.publicKey,
			creator,
			...wallets.map(({ publicKey }) => publicKey),
		].map(tokenFor),
	);
	const alternateCreatorToken = await createAccount(
		connection,
		payer,
		mint,
		creator,
		Keypair.generate(),
	);
	await Promise.all([
		mintTo(connection, payer, mint, sponsorToken, payer, 8_000_000n),
		...learnerTokens.map((token, index) =>
			mintTo(
				connection,
				payer,
				mint,
				token,
				payer,
				index === 0 ? principal : principal + price,
			),
		),
	]);
	const cohortId = Buffer.alloc(16, 51);
	const policy = derive(
		"cohort_hybrid_v2",
		operator.publicKey.toBuffer(),
		cohortId,
	);
	const enrollment = derive("enrollment", policy.toBuffer());
	const bonusPool = derive("bonus_pool", policy.toBuffer());
	const bonusVault = getAssociatedTokenAddressSync(mint, bonusPool, true);
	const offer = derive("hybrid_offer", policy.toBuffer());
	const purchaseVault = derive("hybrid_purchase_vault", offer.toBuffer());
	const cashbackVault = derive("hybrid_cashback_vault", offer.toBuffer());
	const now = await chainTime();
	assert.notEqual(now, null);
	const enrollmentCloses = now + 22;
	const cutoff = now + 60;
	const config = {
		cohortId: [...cohortId],
		principal: new BN(principal.toString()),
		slashBps: 1000,
		enrollmentOpensAt: new BN(now - 5),
		enrollmentClosesAt: new BN(enrollmentCloses),
		courseDeadlineAt: new BN(cutoff),
		reviewSeconds: new BN(30),
		appealSeconds: new BN(2),
		appealReviewSeconds: new BN(30),
		enrollmentCap: 4,
		rubricVersion: "solana-foundations-v1",
		verifier: verifier.publicKey,
		appealReviewer: reviewer.publicKey,
		reserve: Keypair.generate().publicKey,
		feeDestination: null,
		protocolFeeBps: 0,
		bonusCapBps: 0,
		poolFinalizeDeadlineAt: new BN(cutoff + 70),
		claimDurationSeconds: new BN(12),
	};
	const initialize = (priceAmount, cashbackAmount) =>
		program.methods
			.initializeHybridCohortV2(
				config,
				new BN(priceAmount.toString()),
				new BN(cashbackAmount.toString()),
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
				offer,
				purchaseVault,
				cashbackVault,
				creator,
				sponsor: sponsor.publicKey,
				sponsorToken,
			})
			.signers([operator, sponsor])
			.rpc();
	await assert.rejects(initialize(0n, cashback), /InvalidHybridAmounts/);
	await assert.rejects(
		initialize(2n ** 64n - 1n, cashback),
		/InvalidHybridAmounts/,
	);
	await assert.rejects(initialize(price, 2n ** 63n), /InvalidHybridAmounts/);
	await assert.rejects(initialize(price, cashback + 1n), /insufficient funds/i);
	assert.equal(await amount(sponsorToken), 8_000_000n);
	assert.equal(await connection.getAccountInfo(offer), null);
	await initialize(price, cashback);
	assert.equal(await amount(sponsorToken), 0n);
	assert.equal(await amount(cashbackVault), 8_000_000n);

	const commitments = wallets.map((wallet, index) => {
		const learner = wallet.publicKey;
		const learnerToken = learnerTokens[index];
		const permit = derive("permit", policy.toBuffer(), learner.toBuffer());
		const commitment = derive(
			"commitment",
			policy.toBuffer(),
			learner.toBuffer(),
		);
		const vault = derive("vault", commitment.toBuffer());
		const receipt = derive("hybrid_receipt", commitment.toBuffer());
		return {
			wallet,
			learner,
			learnerToken,
			permit,
			commitment,
			vault,
			receipt,
		};
	});
	await Promise.all(
		commitments.map(({ learner, permit }) =>
			program.methods
				.grantPermitV2(learner)
				.accountsStrict({
					operator: operator.publicKey,
					policy,
					permit,
					systemProgram,
				})
				.signers([operator])
				.rpc(),
		),
	);
	const openAccounts = ({
		learner,
		learnerToken,
		permit,
		commitment,
		vault,
	}) => ({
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
	});
	const open = (entry) =>
		program.methods
			.openHybridCommitmentV2()
			.accountsStrict({
				...openAccounts(entry),
				offer,
				purchaseVault,
				receipt: entry.receipt,
			})
			.signers([entry.wallet])
			.rpc();
	const [passed, failed, cancelled] = commitments;
	await assert.rejects(
		program.methods
			.openCommitmentV2()
			.accountsStrict(openAccounts(passed))
			.signers([passed.wallet])
			.rpc(),
		/WrongCohortMode/,
	);
	await assert.rejects(open(passed), /insufficient funds/i);
	assert.equal(await amount(passed.learnerToken), principal);
	assert.equal(await amount(purchaseVault), 0n);
	assert.equal(await connection.getAccountInfo(passed.receipt), null);
	assert.equal(
		(await program.account.cohortEnrollment.fetch(enrollment)).count,
		0,
	);
	await mintTo(connection, payer, mint, passed.learnerToken, payer, price);
	for (const entry of commitments) {
		await open(entry);
		const opened = await program.account.commitment.fetch(entry.commitment);
		assert.equal(opened.cutoffAt.toNumber(), cutoff);
		assert.equal(await amount(entry.vault), principal);
		assert.equal(await amount(entry.learnerToken), 0n);
	}
	assert.equal(await amount(purchaseVault), 24_000_000n);
	assert.equal(await amount(creatorToken), 0n);
	assert.equal(await amount(bonusVault), 0n);
	assert.equal(await amount(cashbackVault), 8_000_000n);

	const settlePrincipal = ({ learner, learnerToken, commitment, vault }) =>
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
				tokenProgram,
			})
			.rpc();
	const settlePayment = (
		{ learner, learnerToken, commitment, receipt },
		creatorDestination = creatorToken,
	) =>
		program.methods
			.settleHybridPaymentV2()
			.accountsStrict({
				policy,
				commitment,
				offer,
				receipt,
				mint,
				purchaseVault,
				cashbackVault,
				learner,
				learnerToken,
				creatorToken: creatorDestination,
				sponsorToken,
				tokenProgram,
			})
			.rpc();
	const reclaim = () =>
		program.methods
			.reclaimUnusedHybridCashbackV2()
			.accountsStrict({
				policy,
				enrollment,
				offer,
				mint,
				cashbackVault,
				sponsorToken,
				tokenProgram,
			})
			.rpc();
	await assert.rejects(settlePayment(passed), /PrincipalNotSettled/);
	await assert.rejects(reclaim(), /WindowStillOpen/);
	const { lockedAt } = await program.account.commitment.fetch(
		passed.commitment,
	);
	await program.methods
		.recordPassV2(lockedAt)
		.accountsStrict({
			verifier: verifier.publicKey,
			policy,
			commitment: passed.commitment,
			bonusPool,
		})
		.signers([verifier])
		.rpc();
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
	await program.methods
		.cancelIncidentV2(Array(32).fill(9))
		.accountsStrict({
			operator: operator.publicKey,
			policy,
			commitment: cancelled.commitment,
		})
		.signers([operator])
		.rpc();
	await assert.rejects(settlePayment(passed), /PrincipalNotSettled/);
	await settlePrincipal(passed);
	await assert.rejects(
		settlePayment(passed, sponsorToken),
		/ConstraintTokenOwner/,
	);
	await assert.rejects(
		settlePayment(passed, alternateCreatorToken),
		/ConstraintAssociated/,
	);
	assert.equal(await amount(purchaseVault), 24_000_000n);
	assert.equal(await amount(passed.learnerToken), principal);
	await settlePayment(passed);
	await assert.rejects(settlePayment(passed), /HybridPaymentAlreadySettled/);
	assert.equal(await amount(passed.learnerToken), 22_000_000n);
	assert.equal(await amount(creatorToken), 8_000_000n);
	assert.equal(await amount(cashbackVault), 6_000_000n);

	for (let attempt = 0; ; attempt += 1) {
		if ((await chainTime()) >= enrollmentCloses) break;
		assert(attempt < 100, "Validator did not reach the enrollment deadline");
		await delay(400);
	}
	await reclaim();
	await assert.rejects(reclaim(), /UnusedHybridCashbackAlreadyReclaimed/);
	assert.equal(await amount(sponsorToken), 2_000_000n);
	assert.equal(await amount(cashbackVault), 4_000_000n);
	assert.equal(await amount(purchaseVault), 16_000_000n);
	await program.methods
		.finalizeUnappealedFailV2()
		.accountsStrict({ policy, commitment: failed.commitment })
		.rpc();
	await settlePrincipal(failed);
	await settlePayment(failed);
	assert.equal(await amount(failed.learnerToken), 18_000_000n);
	assert.equal(await amount(creatorToken), 16_000_000n);
	assert.equal(await amount(sponsorToken), 4_000_000n);
	assert.equal(await amount(bonusVault), 2_000_000n);
	await settlePrincipal(cancelled);
	await settlePayment(cancelled);
	assert.equal(await amount(cancelled.learnerToken), 28_000_000n);
	assert.equal(await amount(sponsorToken), 6_000_000n);
	assert.equal(await amount(creatorToken), 16_000_000n);
	assert.equal(await amount(cashbackVault), 0n);
	assert.equal(await amount(purchaseVault), 0n);
	for (const entry of commitments) {
		assert.equal(await amount(entry.vault), 0n);
		const receipt = await program.account.hybridReceipt.fetch(entry.receipt);
		assert(receipt.commitment.equals(entry.commitment));
		assert.notEqual(receipt.settledAt, null);
	}
}
