// what the bank decides, and whether the caller hears about it
export type BankOutcome = {
  status: "approved" | "declined";
  reason?: string;
  reply: "send" | "withhold" | "error";
};

const rate = (name: string, fallback: number) => Number(process.env[name] ?? fallback);

// the last two digits of the amount force a result, so tests are not flaky
const forced = (amount: number): BankOutcome | null => {
  switch (amount % 100) {
    case 1:
      return { status: "declined", reason: "insufficient_funds", reply: "send" };
    case 2:
      return { status: "approved", reply: "withhold" };
    case 3:
      return { status: "declined", reason: "insufficient_funds", reply: "withhold" };
    case 4:
      return { status: "approved", reply: "error" };
    default:
      return null;
  }
};

export const pickOutcome = (amount: number): BankOutcome => {
  const fixed = forced(amount);
  if (fixed) return fixed;

  // the decision and the reply are separate rolls: a lost reply still has an outcome
  const declined = Math.random() < rate("BANK_DECLINE_RATE", 0.1);
  const status = declined ? "declined" : "approved";
  const reason = declined ? "insufficient_funds" : undefined;

  const roll = Math.random();
  const errorRate = rate("BANK_ERROR_RATE", 0.05);
  const timeoutRate = rate("BANK_TIMEOUT_RATE", 0.05);
  const reply = roll < errorRate ? "error" : roll < errorRate + timeoutRate ? "withhold" : "send";

  return { status, reason, reply };
};
