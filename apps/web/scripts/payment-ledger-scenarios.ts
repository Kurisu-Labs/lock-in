import type {
  OpeningBalances,
  PaymentTransfer,
  TransferBatch,
} from "./payment-ledger";

interface PaymentScenario {
  offer: "paid + cashback" | "hybrid";
  outcome: "PASS" | "FAIL" | "WITHDRAW" | "TIMEOUT";
  opening: OpeningBalances;
  reserve: TransferBatch;
  resolve: TransferBatch;
}

const units = (whole: number) => BigInt(whole) * BigInt(1_000_000);
const price = units(30);
const stake = units(20);
const sponsorship = units(5);

const paidOpening = {
  coursePrice: { learner: price },
  sponsorCashback: { sponsor: sponsorship },
};
const hybridOpening = { ...paidOpening, stake: { learner: stake } };

const reservePaid = [
  { stream: "coursePrice", from: "learner", to: "escrow", amount: price },
  {
    stream: "sponsorCashback",
    from: "sponsor",
    to: "escrow",
    amount: sponsorship,
  },
] as const satisfies readonly PaymentTransfer[];
const reserveHybrid = [
  ...reservePaid,
  { stream: "stake", from: "learner", to: "escrow", amount: stake },
] as const satisfies readonly PaymentTransfer[];

const creatorPayment = {
  stream: "coursePrice",
  from: "escrow",
  to: "creator",
  amount: price,
} as const;
const sponsorReturn = {
  stream: "sponsorCashback",
  from: "escrow",
  to: "sponsor",
  amount: sponsorship,
} as const;
const returnAll = [
  { stream: "coursePrice", from: "escrow", to: "learner", amount: price },
  { stream: "stake", from: "escrow", to: "learner", amount: stake },
  sponsorReturn,
] as const satisfies readonly PaymentTransfer[];

// Each outcome supplies a transfer list with arbitrary example allocations.
export const paymentScenarios: readonly PaymentScenario[] = [
  {
    offer: "paid + cashback",
    outcome: "PASS",
    opening: paidOpening,
    reserve: { id: "reserve", transfers: reservePaid },
    resolve: {
      id: "resolve",
      transfers: [
        creatorPayment,
        {
          stream: "sponsorCashback",
          from: "escrow",
          to: "learner",
          amount: sponsorship,
        },
      ],
    },
  },
  {
    offer: "hybrid",
    outcome: "FAIL",
    opening: hybridOpening,
    reserve: { id: "reserve", transfers: reserveHybrid },
    resolve: {
      id: "resolve",
      transfers: [
        creatorPayment,
        { stream: "stake", from: "escrow", to: "learner", amount: units(18) },
        { stream: "stake", from: "escrow", to: "reserve", amount: units(2) },
        sponsorReturn,
      ],
    },
  },
  {
    offer: "hybrid",
    outcome: "WITHDRAW",
    opening: hybridOpening,
    reserve: { id: "reserve", transfers: reserveHybrid },
    resolve: { id: "resolve", transfers: returnAll },
  },
  {
    offer: "hybrid",
    outcome: "TIMEOUT",
    opening: hybridOpening,
    reserve: { id: "reserve", transfers: reserveHybrid },
    resolve: { id: "resolve", transfers: returnAll },
  },
];
