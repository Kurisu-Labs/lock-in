import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { mkdir, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { createServer } from "node:net";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";
import { setTimeout as delay } from "node:timers/promises";
import anchor from "@anchor-lang/core";
import { verifyBonusPoolV2 } from "./bonus-pool.mjs";
import { verifyHybridV2 } from "./hybrid.mjs";
import { verifyOpenCourseV2 } from "./open-course.mjs";
import { verifySelfPacedV2 } from "./self-paced.mjs";
import {
	closeAccount,
	createAccount,
	createMint,
	getAccount,
	getOrCreateAssociatedTokenAccount,
	mintTo,
	TOKEN_PROGRAM_ID,
} from "@solana/spl-token";
import {
	Connection,
	Keypair,
	PublicKey,
	SystemProgram,
	Transaction,
} from "@solana/web3.js";
const { AnchorProvider, BN, Program, Wallet } = anchor;

async function freePort() {
	const server = createServer();
	await new Promise((resolve, reject) =>
		server.once("error", reject).listen(0, "127.0.0.1", resolve),
	);
	const { port } = server.address();
	await new Promise((resolve, reject) =>
		server.close((error) => (error ? reject(error) : resolve())),
	);
	return port;
}

test("Legacy and v2 escrow work on the same local validator", async (t) => {
	const target = new URL("../../../target/", import.meta.url);
	const idl = JSON.parse(
		await readFile(new URL("idl/lock_in.json", target), "utf8"),
	);
	const vectors = JSON.parse(
		await readFile(
			new URL("../../../contracts/fixtures/settlement.json", import.meta.url),
			"utf8",
		),
	);
	const expected = vectors.cases.find(
		(entry) => entry.httpFixture === "settledPass",
	);
	const principal = BigInt(vectors.policy.principal);
	const payer = Keypair.generate();
	const learner = Keypair.generate();
	const stranger = Keypair.generate();
	const verifier = Keypair.generate();
	const reviewer = Keypair.generate();
	const slashRecipient = Keypair.generate();
	const slashDestination = slashRecipient.publicKey;
	const port = await freePort();
	const faucetPort = await freePort();
	const connection = new Connection(`http://127.0.0.1:${port}`, "confirmed");
	const provider = new AnchorProvider(connection, new Wallet(payer), {
		commitment: "confirmed",
	});
	const program = new Program(idl, provider);
	assert.equal(
		typeof program.methods.initializeOpenCourseV2,
		"function",
		"The program must expose open course initialization",
	);
	assert.equal(
		typeof program.methods.initializeHybridCohortV2,
		"function",
		"The program must expose hybrid cohort initialization",
	);
	assert.equal(
		typeof program.methods.initializeCohort,
		"function",
		"Build the A1 IDL first",
	);
	for (const [built, shared] of [
		["idl/lock_in.json", "lock_in.json"],
		["types/lock_in.ts", "lock_in.ts"],
	]) {
		assert.equal(
			await readFile(new URL(built, target), "utf8"),
			await readFile(
				new URL(`../../../contracts/anchor/${shared}`, import.meta.url),
				"utf8",
			),
			`Regenerate contracts/anchor/${shared}`,
		);
	}

	const ledger = await mkdtemp(join(tmpdir(), "lock-in-validator-"));
	const validator = spawn("solana-test-validator", [
		"--ledger",
		ledger,
		"--bind-address",
		"127.0.0.1",
		"--rpc-port",
		String(port),
		"--faucet-port",
		String(faucetPort),
		"--mint",
		payer.publicKey.toBase58(),
		"--upgradeable-program",
		idl.address,
		new URL("deploy/lock_in.so", target).pathname,
		payer.publicKey.toBase58(),
	]);
	let validatorOutput = "";
	validator.stdout.on("data", (buffer) => {
		validatorOutput = (validatorOutput + buffer).slice(-8000);
	});
	validator.stderr.on("data", (buffer) => {
		validatorOutput = (validatorOutput + buffer).slice(-8000);
	});
	const exited = new Promise((resolve) => {
		validator.once("error", (error) => {
			validatorOutput += error.message;
			resolve();
		});
		validator.once("exit", resolve);
	});
	t.after(async () => {
		validator.kill();
		await exited;
		await rm(ledger, { recursive: true, force: true });
	});
	for (let attempt = 0; ; attempt += 1) {
		const account = await connection
			.getAccountInfo(program.programId)
			.catch(() => null);
		if (account?.executable) break;
		assert(attempt < 60 && validator.exitCode === null, validatorOutput);
		await delay(500);
	}
	for (const wallet of [learner, stranger]) {
		await provider.sendAndConfirm(
			new Transaction().add(
				SystemProgram.transfer({
					fromPubkey: payer.publicKey,
					toPubkey: wallet.publicKey,
					lamports: 100_000_000,
				}),
			),
		);
	}
	const mint = await createMint(
		connection,
		payer,
		payer.publicKey,
		null,
		vectors.policy.decimals,
	);
	const wrongMint = await createMint(
		connection,
		payer,
		payer.publicKey,
		null,
		vectors.policy.decimals,
	);
	const learnerToken = (
		await getOrCreateAssociatedTokenAccount(
			connection,
			payer,
			mint,
			learner.publicKey,
		)
	).address;
	const strangerToken = (
		await getOrCreateAssociatedTokenAccount(
			connection,
			payer,
			mint,
			stranger.publicKey,
		)
	).address;
	const wrongToken = (
		await getOrCreateAssociatedTokenAccount(
			connection,
			payer,
			wrongMint,
			learner.publicKey,
		)
	).address;
	const slashToken = (
		await getOrCreateAssociatedTokenAccount(
			connection,
			payer,
			mint,
			slashDestination,
		)
	).address;
	await mintTo(connection, payer, mint, learnerToken, payer, principal - 1n);
	await mintTo(connection, payer, mint, strangerToken, payer, principal);
	await mintTo(connection, payer, wrongMint, wrongToken, payer, principal);

	const derive = (prefix, ...seeds) =>
		PublicKey.findProgramAddressSync(
			[
				Buffer.from(prefix),
				...seeds.map((seed) =>
					seed instanceof PublicKey ? seed.toBuffer() : seed,
				),
			],
			program.programId,
		)[0];
	const cohortId = [...Buffer.from("d36650cf14974f5a8b152fc7d28db6e4", "hex")];
	const policy = derive("cohort", payer.publicKey, Buffer.from(cohortId));
	const enrollment = derive("enrollment", policy);
	const permit = derive("permit", policy, learner.publicKey);
	const commitment = derive("commitment", policy, learner.publicKey);
	const vault = derive("vault", commitment);
	const now = Math.floor(Date.now() / 1000);
	const config = {
		cohortId,
		principal: new BN(principal.toString()),
		slashBps: vectors.policy.slashBps,
		slashDestination,
		enrollmentOpensAt: new BN(now - 60),
		enrollmentClosesAt: new BN(now + 600),
		courseDeadlineAt: new BN(now + 1200),
		reviewSeconds: new BN(vectors.policy.reviewSeconds),
		appealSeconds: new BN(vectors.policy.appealSeconds),
		appealReviewSeconds: new BN(vectors.policy.appealReviewSeconds),
		enrollmentCap: 1,
		rubricVersion: "solana-foundations-v1",
		verifier: verifier.publicKey,
		appealReviewer: reviewer.publicKey,
	};
	const initialize = await program.methods
		.initializeCohort(config)
		.accounts({ operator: payer.publicKey, policy, enrollment, mint })
		.rpc();
	const grant = (wallet, signer = payer) =>
		program.methods
			.grantPermit(wallet.publicKey)
			.accounts({
				operator: signer.publicKey,
				policy,
				permit: derive("permit", policy, wallet.publicKey),
			})
			.signers(signer === payer ? [] : [signer])
			.rpc();
	await assert.rejects(grant(learner, stranger), /UnauthorizedOperator/);
	const permitSignature = await grant(learner);
	const open = (wallet, walletToken = learnerToken, suppliedMint = mint) => {
		const walletCommitment = derive("commitment", policy, wallet.publicKey);
		return program.methods
			.openCommitment()
			.accounts({
				learner: wallet.publicKey,
				policy,
				enrollment,
				permit: derive("permit", policy, wallet.publicKey),
				commitment: walletCommitment,
				vault: derive("vault", walletCommitment),
				mint: suppliedMint,
				learnerToken: walletToken,
				tokenProgram: TOKEN_PROGRAM_ID,
			})
			.signers([wallet])
			.rpc();
	};
	await assert.rejects(open(stranger, strangerToken), /AccountNotInitialized/);
	await assert.rejects(open(learner, wrongToken, wrongMint), /WrongMint/);
	await assert.rejects(open(learner), /insufficient funds/);
	assert.equal(await connection.getAccountInfo(commitment), null);
	assert.equal(await connection.getAccountInfo(vault), null);
	assert.equal(
		(await program.account.cohortEnrollment.fetch(enrollment)).count,
		0,
	);
	await mintTo(connection, payer, mint, learnerToken, payer, 1n);
	const opened = await open(learner);
	assert.equal((await getAccount(connection, vault)).amount, principal);
	assert.equal((await getAccount(connection, learnerToken)).amount, 0n);
	const locked = await program.account.commitment.fetch(commitment);
	assert.deepEqual(locked.state, { active: {} });
	assert.equal(locked.outcome, null);
	await assert.rejects(
		open(learner),
		/already in use|AccountAlreadyInitialized/,
	);
	await grant(stranger);
	await assert.rejects(open(stranger, strangerToken), /EnrollmentCapReached/);

	const settle = (recipient) =>
		program.methods
			.settleCommitment()
			.accounts({
				policy,
				commitment,
				vault,
				mint,
				learner: learner.publicKey,
				learnerToken: recipient,
				slashToken: null,
				tokenProgram: TOKEN_PROGRAM_ID,
			})
			.rpc();
	await assert.rejects(settle(learnerToken), /CommitmentNotFinal/);
	const recordPass = (signer, receivedAt) =>
		program.methods
			.recordPass(receivedAt)
			.accounts({ verifier: signer.publicKey, policy, commitment })
			.signers([signer])
			.rpc();
	await assert.rejects(
		recordPass(reviewer, locked.lockedAt),
		/UnauthorizedVerifier/,
	);
	await assert.rejects(
		recordPass(verifier, locked.cutoffAt),
		/InvalidSubmissionTime/,
	);
	const passed = await recordPass(verifier, locked.lockedAt);
	await assert.rejects(settle(strangerToken), /ConstraintTokenOwner/);
	const otherLearnerToken = await createAccount(
		connection,
		payer,
		mint,
		learner.publicKey,
		Keypair.generate(),
	);
	await assert.rejects(settle(otherLearnerToken), /ConstraintAssociated/);
	const unrelatedVaultTokens = 1n;
	await mintTo(connection, payer, mint, vault, payer, unrelatedVaultTokens);
	const settled = await settle(learnerToken);
	await assert.rejects(settle(learnerToken), /CommitmentNotFinal/);
	await assert.rejects(
		open(learner),
		/already in use|AccountAlreadyInitialized/,
	);
	const final = await program.account.commitment.fetch(commitment);
	assert.deepEqual(final.state, { settled: {} });
	assert.deepEqual(final.outcome, { pass: {} });
	const refund = (await getAccount(connection, learnerToken)).amount;
	const remaining = (await getAccount(connection, vault)).amount;
	const slash = (await getAccount(connection, slashToken)).amount;
	assert.equal(refund, BigInt(expected.refund));
	assert.equal(slash, BigInt(expected.slash));
	assert.equal(remaining, unrelatedVaultTokens);
	assert.equal(refund + slash, principal);

	await mkdir(new URL("fixtures/", target), { recursive: true });
	await writeFile(
		new URL("fixtures/a1-local.json", target),
		`${JSON.stringify(
			{
				cluster: "localnet",
				programId: idl.address,
				cohortId: Buffer.from(cohortId).toString("hex"),
				policy: policy.toBase58(),
				enrollment: enrollment.toBase58(),
				mint: mint.toBase58(),
				learner: learner.publicKey.toBase58(),
				permit: permit.toBase58(),
				commitment: commitment.toBase58(),
				vault: vault.toBase58(),
				learnerToken: learnerToken.toBase58(),
				slashDestination: slashDestination.toBase58(),
				signatures: {
					initialize,
					permit: permitSignature,
					opened,
					passed,
					settled,
				},
				funds: {
					principal: principal.toString(),
					refund: refund.toString(),
					slash: slash.toString(),
					unrelatedVaultTokens: remaining.toString(),
				},
			},
			null,
			2,
		)}\n`,
	);

	await t.test(
		"A2 settles failure, overturned appeal and incident while enrollment is paused",
		async () => {
			async function openCase(id, appealSeconds) {
				const cohortId = Buffer.alloc(16, id);
				const policy = derive("cohort", payer.publicKey, cohortId);
				const enrollment = derive("enrollment", policy);
				const commitment = derive("commitment", policy, learner.publicKey);
				const vault = derive("vault", commitment);
				const permit = derive("permit", policy, learner.publicKey);
				await program.methods
					.initializeCohort({
						...config,
						cohortId: [...cohortId],
						appealSeconds: new BN(appealSeconds),
					})
					.accounts({ operator: payer.publicKey, policy, enrollment, mint })
					.rpc();
				await program.methods
					.grantPermit(learner.publicKey)
					.accounts({ operator: payer.publicKey, policy, permit })
					.rpc();
				const setPaused = (paused, operator = payer) =>
					program.methods
						.setEnrollmentPaused(paused)
						.accounts({ operator: operator.publicKey, policy, enrollment })
						.signers(operator === payer ? [] : [operator])
						.rpc();
				const open = () =>
					program.methods
						.openCommitment()
						.accounts({
							learner: learner.publicKey,
							policy,
							enrollment,
							permit,
							commitment,
							vault,
							mint,
							learnerToken,
							tokenProgram: TOKEN_PROGRAM_ID,
						})
						.signers([learner])
						.rpc();
				await assert.rejects(setPaused(true, stranger), /UnauthorizedOperator/);
				await setPaused(true);
				await assert.rejects(open(), /EnrollmentClosed/);
				await setPaused(false);
				const signature = await open();
				await setPaused(true);
				return { policy, commitment, vault, signature };
			}

			async function provisional({ policy, commitment }) {
				const learnerAccounts = {
					learner: learner.publicKey,
					policy,
					commitment,
				};
				const verifierAccounts = {
					verifier: verifier.publicKey,
					policy,
					commitment,
				};
				const fail = () =>
					program.methods
						.recordProvisionalFail()
						.accounts(verifierAccounts)
						.signers([verifier])
						.rpc();
				await assert.rejects(fail(), /CutoffPending/);
				const withdraw = await program.methods
					.requestWithdrawal()
					.accounts(learnerAccounts)
					.signers([learner])
					.rpc();
				const provisionalFail = await fail();
				return { withdraw, provisionalFail };
			}

			function claim({ policy, commitment, vault }, slashAccount) {
				const learnerProvider = new AnchorProvider(
					connection,
					new Wallet(learner),
					{ commitment: "confirmed" },
				);
				const learnerProgram = new Program(idl, learnerProvider);
				return learnerProgram.methods
					.settleCommitment()
					.accounts({
						policy,
						commitment,
						vault,
						mint,
						learner: learner.publicKey,
						learnerToken,
						tokenProgram: TOKEN_PROGRAM_ID,
						slashToken: slashAccount,
					})
					.rpc();
			}

			const failed = await openCase(2, 3);
			const failureActions = await provisional(failed);
			const { appealClosesAt } = await program.account.commitment.fetch(
				failed.commitment,
			);
			for (let attempt = 0; ; attempt += 1) {
				const timestamp = await connection.getBlockTime(
					await connection.getSlot("confirmed"),
				);
				if (timestamp !== null && timestamp >= appealClosesAt.toNumber()) break;
				assert(attempt < 40, "Validator did not reach the appeal deadline");
				await delay(400);
			}
			const finalized = await program.methods
				.finalizeUnappealedFail()
				.accounts({
					policy: failed.policy,
					commitment: failed.commitment,
				})
				.rpc();
			await assert.rejects(claim(failed, null), /InvalidSlashDestination/);
			await assert.rejects(
				claim(failed, strangerToken),
				/InvalidSlashDestination/,
			);
			assert.equal(
				(await getAccount(connection, failed.vault)).amount,
				principal,
			);
			await closeAccount(
				connection,
				payer,
				slashToken,
				payer.publicKey,
				slashRecipient,
			);
			assert.equal(await connection.getAccountInfo(slashToken), null);
			await assert.rejects(claim(failed, slashToken), /AccountNotInitialized/);
			const recovered = await getOrCreateAssociatedTokenAccount(
				connection,
				payer,
				mint,
				slashDestination,
			);
			assert(recovered.address.equals(slashToken));
			const claimed = await claim(failed, slashToken);
			const failVector = vectors.cases.find(
				(entry) => entry.httpFixture === "settledFail",
			);
			assert.equal(
				(await getAccount(connection, learnerToken)).amount,
				BigInt(failVector.refund),
			);
			assert.equal(
				(await getAccount(connection, slashToken)).amount,
				BigInt(failVector.slash),
			);
			assert.equal((await getAccount(connection, failed.vault)).amount, 0n);
			await assert.rejects(claim(failed, slashToken), /CommitmentNotFinal/);

			await mintTo(
				connection,
				payer,
				mint,
				learnerToken,
				payer,
				BigInt(failVector.slash),
			);
			const overturned = await openCase(3, 30);
			const appealActions = await provisional(overturned);
			const appealed = await program.methods
				.appeal()
				.accounts({
					learner: learner.publicKey,
					policy: overturned.policy,
					commitment: overturned.commitment,
				})
				.signers([learner])
				.rpc();
			const resolve = (signer) =>
				program.methods
					.resolveAppeal({ pass: {} })
					.accounts({
						reviewer: signer.publicKey,
						policy: overturned.policy,
						commitment: overturned.commitment,
					})
					.signers([signer])
					.rpc();
			await assert.rejects(resolve(verifier), /UnauthorizedReviewer/);
			const resolved = await resolve(reviewer);
			const appealClaimed = await claim(overturned, null);
			const appealVector = vectors.cases.find(
				(entry) => entry.httpFixture === "appealOverturned",
			);
			assert.equal(
				(await getAccount(connection, learnerToken)).amount,
				BigInt(appealVector.refund),
			);
			assert.equal((await getAccount(connection, overturned.vault)).amount, 0n);
			assert.equal(
				(await getAccount(connection, slashToken)).amount,
				BigInt(failVector.slash),
			);

			const incident = await openCase(4, 30);
			const cancel = (operator) =>
				program.methods
					.cancelIncident()
					.accounts({
						operator: operator.publicKey,
						policy: incident.policy,
						commitment: incident.commitment,
					})
					.signers(operator === payer ? [] : [operator])
					.rpc();
			await assert.rejects(cancel(stranger), /UnauthorizedOperator/);
			const cancelled = await cancel(payer);
			const incidentClaimed = await claim(incident, null);
			assert.equal(
				(await getAccount(connection, learnerToken)).amount,
				principal,
			);
			assert.equal((await getAccount(connection, incident.vault)).amount, 0n);

			await writeFile(
				new URL("fixtures/a2-local.json", target),
				JSON.stringify(
					{
						cluster: "localnet",
						programId: idl.address,
						mint: mint.toBase58(),
						failed: {
							commitment: failed.commitment.toBase58(),
							signatures: {
								opened: failed.signature,
								...failureActions,
								finalized,
								claimed,
							},
							funds: failVector,
						},
						overturned: {
							commitment: overturned.commitment.toBase58(),
							signatures: {
								opened: overturned.signature,
								...appealActions,
								appealed,
								resolved,
								claimed: appealClaimed,
							},
							funds: appealVector,
						},
						incident: {
							commitment: incident.commitment.toBase58(),
							signatures: {
								opened: incident.signature,
								cancelled,
								claimed: incidentClaimed,
							},
						},
					},
					null,
					2,
				),
			);
		},
	);
	await t.test(
		"Batch 3 splits and claims capped bonuses without changing refunds",
		() =>
			verifyBonusPoolV2({
				connection,
				provider,
				program,
				payer,
				mint,
				verifier,
				reviewer,
			}),
	);
	await t.test(
		"Self-paced funding uses chain time and allows one extension before settlement",
		() =>
			verifySelfPacedV2({
				connection,
				provider,
				program,
				payer,
				mint,
				verifier,
				reviewer,
			}),
	);
	await t.test(
		"Open courses reserve 10% rewards for permitless signup and settle each outcome",
		() =>
			verifyOpenCourseV2({
				connection,
				provider,
				program,
				payer,
				mint,
				verifier,
				reviewer,
			}),
	);
	await t.test(
		"Hybrid settles price and sponsored cashback alongside the existing stake lifecycle",
		() =>
			verifyHybridV2({
				connection,
				provider,
				program,
				payer,
				mint,
				verifier,
				reviewer,
			}),
	);
});
