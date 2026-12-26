import db from "../db/config/knex.js";
import { AppError } from "../utils/appError.js";

const disableMerchantStatus = async (merchant_Id: string) => {
  const updatedMerchant = await db("merchants")
    .where("id", merchant_Id)
    .whereNot("status", "disable")
    .update({ status: "disable" })
    .returning(["id", "status"]);

  if (updatedMerchant.length == 0)
    throw new AppError(400, "already_exist", "merchant is already disabled!!");
  return updatedMerchant;
};

const enableMerchantStatus = async (merchant_Id: string) => {
  const updatedMerchant = await db("merchants")
    .where("id", merchant_Id)
    .whereNot("status", "active")
    .update({ status: "active" })
    .returning(["id", "status"]);

  if (updatedMerchant.length == 0)
    throw new AppError(400, "already_exist", "merchant is already enabled!!");
  return updatedMerchant;
};

const getMerchantBalance = async (merchantId: string) => {
  //find ledger account
  //using id check the debit and credit on that account
  //use credit-debit and show balance
  const account = await db("ledger_account")
    .where("type", "merchant")
    .where("owner_id", merchantId)
    .first();

  if (!account)
    throw new Error("account not exist for this merchant in ledger");

  const row = await db("ledger_entries as e")
    .where("e.account_id", account.id)
    .first(
      db.raw(
        "COALESCE(SUM(CASE WHEN e.direction = 'credit' THEN e.amount ELSE -e.amount END), 0) AS balance",
      ),
    );
  return Number(row.balance);
};

export { disableMerchantStatus, enableMerchantStatus, getMerchantBalance };
