const ZERO = BigInt(0);
const PARTIES = ["learner", "creator", "sponsor", "escrow", "reserve"] as const;

export type PaymentStream = "coursePrice" | "stake" | "sponsorCashback";
export type LedgerParty = (typeof PARTIES)[number];
type PartyBalances = Record<LedgerParty, bigint>;
type Balances = Record<PaymentStream, PartyBalances>;

export type OpeningBalances = Partial<
  Record<PaymentStream, Partial<PartyBalances>>
>;

export type PaymentTransfer = Readonly<{
  stream: PaymentStream;
  from: LedgerParty;
  to: LedgerParty;
  amount: bigint;
}>;

export type TransferBatch = Readonly<{
  id: string;
  transfers: readonly PaymentTransfer[];
}>;

function copyBalances(input: OpeningBalances): Balances {
  const copyStream = (stream: PaymentStream): PartyBalances => {
    const balances: PartyBalances = {
      learner: ZERO,
      creator: ZERO,
      sponsor: ZERO,
      escrow: ZERO,
      reserve: ZERO,
    };
    for (const party of PARTIES) {
      const balance = input[stream]?.[party] ?? ZERO;
      if (typeof balance !== "bigint" || balance < ZERO) {
        throw new Error(`INVALID_OPENING_BALANCE: ${stream}/${party}`);
      }
      balances[party] = balance;
    }
    return balances;
  };

  return {
    coursePrice: copyStream("coursePrice"),
    stake: copyStream("stake"),
    sponsorCashback: copyStream("sponsorCashback"),
  };
}

function sum(balances: PartyBalances): bigint {
  return PARTIES.reduce((total, party) => total + balances[party], ZERO);
}

function sameTransfers(
  previous: readonly PaymentTransfer[],
  next: readonly PaymentTransfer[],
) {
  return (
    previous.length === next.length &&
    previous.every((transfer, index) => {
      const candidate = next[index];
      return (
        candidate.stream === transfer.stream &&
        candidate.from === transfer.from &&
        candidate.to === transfer.to &&
        candidate.amount === transfer.amount
      );
    })
  );
}

export class PaymentLedger {
  private readonly opening: Balances;
  private balances: Balances;
  private readonly posted = new Map<string, readonly PaymentTransfer[]>();

  constructor(opening: OpeningBalances) {
    this.opening = copyBalances(opening);
    this.balances = copyBalances(this.opening);
  }

  post(batch: TransferBatch): "POSTED" | "REPLAYED" {
    if (!batch.id.trim() || batch.transfers.length === 0) {
      throw new Error("INVALID_BATCH");
    }

    const previous = this.posted.get(batch.id);
    if (previous) {
      if (!sameTransfers(previous, batch.transfers)) {
        throw new Error(`IDEMPOTENCY_CONFLICT: ${batch.id}`);
      }
      return "REPLAYED";
    }

    const next = copyBalances(this.balances);
    for (const { stream, from, to, amount } of batch.transfers) {
      if (
        !Object.hasOwn(next, stream) ||
        !PARTIES.includes(from) ||
        !PARTIES.includes(to) ||
        from === to ||
        typeof amount !== "bigint" ||
        amount <= ZERO
      ) {
        throw new Error(`INVALID_TRANSFER: ${batch.id}`);
      }
      const balances = next[stream];
      if (balances[from] < amount)
        throw new Error(`INSUFFICIENT_BALANCE: ${stream}/${from}`);
      balances[from] -= amount;
      balances[to] += amount;
    }

    this.posted.set(
      batch.id,
      batch.transfers.map((transfer) => ({ ...transfer })),
    );
    this.balances = next;
    return "POSTED";
  }

  reconcile() {
    const summarize = (stream: PaymentStream) => ({
      opening: sum(this.opening[stream]),
      closing: sum(this.balances[stream]),
      openingByParty: { ...this.opening[stream] },
      closingByParty: { ...this.balances[stream] },
    });
    const streams = {
      coursePrice: summarize("coursePrice"),
      stake: summarize("stake"),
      sponsorCashback: summarize("sponsorCashback"),
    };
    const totals = Object.values(streams);
    return {
      streams,
      opening: totals.reduce((total, stream) => total + stream.opening, ZERO),
      closing: totals.reduce((total, stream) => total + stream.closing, ZERO),
      postedBatches: this.posted.size,
    };
  }
}
