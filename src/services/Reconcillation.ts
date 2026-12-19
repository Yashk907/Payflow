import { fetchPaymentStatus } from "./bankService.js";
import { canTransition, transitionPayment } from "./stateMachine.js";
import type { Payment, PaymentStatus } from "../types/payment.js";
import db from "../db/config/knex.js";
import type { Knex } from "knex";
import { postLedgerTrans } from "./ledgerService.js";

export const reconcilePayment = async (
  reference: string,
  order_id: string,
  trx?: Knex.Transaction,
) => {
  let PaymentStatus = await fetchPaymentStatus(reference);
  let status: PaymentStatus;
  if (!PaymentStatus) status = "unknown";
  else status = PaymentStatus.status == "approved" ? "captured" : "failed";
  let transitionAllowed = await transitionPayment(reference, status, trx);

  // refetch and retry
  let count = 0;
  while (!transitionAllowed && count < 2) {
    count++;
    PaymentStatus = await fetchPaymentStatus(reference);
    if (!PaymentStatus) status = "unknown";
    else status = PaymentStatus.status == "approved" ? "captured" : "failed";
    transitionAllowed = await transitionPayment(reference, status, trx);
  }

  if (!transitionAllowed) {
    console.error(`Error in transition of payment with reference ${reference}`);
    return;
  }

  // savepoint if called inside a transaction
  const updated = await (trx ?? db).transaction(async (tx) => {
    // read version for the guard
    const current = await tx("payments")
      .where("id", reference)
      .first("id", "amount", "status", "version");
    if (!current || !canTransition(current.status, status)) return false;

    const paymentUpdated = await tx("payments")
      .where({ id: reference, version: current.version })
      .update({ status, version: tx.raw("version + 1") });
    // changed by another service
    if (paymentUpdated === 0) return false;
    //add entry in ledger

    if (status === "captured") {
      const orders = await tx("orders")
        .where("id", order_id)
        .first("merchant_id");

      if (!orders)
        throw new Error(`order ${order_id} not found for payment ${reference}`);
      const payment: Payment = {
        id: current.id,
        status: current.status,
        amount: current.amount,
      };
      await postLedgerTrans(payment, "payment", orders.merchant_id, tx);
    }

    await tx("orders").update("status", status).where("id", order_id);
    return true;
  });

  if (!updated) {
    console.error(`Payment ${reference} changed during reconcile, not updated`);
    return;
  }
  console.log("Reconcillation is done");
};
