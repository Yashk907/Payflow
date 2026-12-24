import { Payment, PaymentType } from "../types/payment.js";
import { LedgerAccountRow, ledgerAccountType } from "../types/accounts.js";
import db from "../db/config/knex.js";
import { Knex } from "knex";
import { string } from "zod";

export const postLedgerTrans = async (
  payment: Payment,
  paymenttype: PaymentType,
  merchantId: string,
  trx: Knex.Transaction,
  feesBps = 200,
  fixedFee = 0,
) => {
  //take the amount in gatway_holding
  //credit fees to fees
  //credit remaining to respective merchant
  //input knex transaction,merchantId,amount,
  const fees = Math.round((payment.amount * feesBps) / 10000) + fixedFee;
  const merchantAmount = payment.amount - fees;

  if (merchantAmount <= 0)
    throw new Error(
      `fees ${fees} exceed payment ${payment.id} amount ${payment.amount}`,
    );
  const gateway_holding_id = await getAccountId("gateway_holding", trx);
  const platform_fees_id = await getAccountId("platform_fees", trx);
  const merchant_id = await getAccountId("merchant", trx, merchantId);

  const [txn] = await trx("ledger_transactions")
    .insert({
      type: paymenttype,
      merchant_id: merchantId,
      payment_id: payment.id,
      amount: payment.amount,
    })
    .returning("id");

  const entries = [
    {
      direction: "debit",
      amount: payment.amount,
      account_id: gateway_holding_id,
    },
    { direction: "credit", amount: fees, account_id: platform_fees_id },
    { direction: "credit", amount: merchantAmount, account_id: merchant_id },
  ]
    .filter((e) => e.amount > 0)
    .map((e) => ({ ...e, transaction_id: txn.id }));

  await trx("ledger_entries").insert(entries);
};

const getAccountId = async (
  accountType: ledgerAccountType,
  trx: Knex.Transaction,
  merchantId?: string,
) => {
  if (accountType === "merchant") {
    if (!merchantId) {
      throw new Error("merchantId is required for merchant accounts");
    }
    const row = await trx("ledger_account")
      .select("id")
      .where({ type: "merchant", owner_id: merchantId });
    if (row.length === 0)
      throw new Error(`Merchant does not exist with merchantID ${merchantId}`);
    return row[0].id;
  }

  const row = await trx("ledger_account")
    .select("id")
    .where({ type: accountType })
    .whereNull("owner_id");

  if (row.length > 1) {
    throw new Error(`multiple accounts exists for ${accountType}`);
  }

  if (row.length === 0)
    throw new Error(`account does not exist for ${accountType}`);
  return row[0].id;
};

type LedgerAccountId = Pick<LedgerAccountRow, "id">;
export const createLedgerAccount = async (
  accountType: ledgerAccountType,
  trx: Knex.Transaction,
  merchantId?: string,
) => {
  const row: Array<LedgerAccountId> = await trx("ledger_account")
    .insert({
      owner_id: merchantId ?? null,
      type: accountType,
    })
    .returning("id");

  return row[0].id;
};
