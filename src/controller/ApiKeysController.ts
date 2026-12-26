import { SrvRecord } from "node:dns";
import db from "../db/config/knex.js";
import {
  generateKey,
  hashesMatch,
  hashKey,
  parseKey,
} from "../utils/ApiKey.js";
import { AppError } from "../utils/appError.js";

const createApiKey = async (merchantId: string) => {
  const { fullKey, prefix_key, keyHash } = generateKey();
  const key = await db("api_keys").insert({
    merchant_id: merchantId,
    key_prefix: prefix_key,
    key_hash: keyHash,
  });

  return fullKey;
};

const revokeKey = async (key: string, merchant_Id: string) => {
  const parsedkey = parseKey(key);
  if (!parsedkey) throw new AppError(400, "invalid_key", "Invalid key");

  const revoked = await db.transaction(async (trx) => {
    const hashedKey = await trx("api_keys")
      .select("key_hash", "revoked_at")
      .where("key_prefix", parsedkey.prefix)
      .where("merchant_id", merchant_Id)
      .first();
    if (!hashedKey || !hashesMatch(hashKey(key), hashedKey.key_hash))
      throw new AppError(404, "key_not_exist", "key not exists");
    if (hashedKey.revoked_at)
      throw new AppError(
        400,
        "key_already_revoked",
        "this key is already revoked",
      );

    const revoked = await trx("api_keys")
      .update("revoked_at", trx.fn.now())
      .where("key_prefix", parsedkey.prefix)
      .where("merchant_id", merchant_Id)
      .returning("revoked_at");

    return revoked;
  });
  return revoked;
};

type listKeys = {
  key_prefix: string;
  created_at: Date;
  revoked_at: Date | null;
};
const listKey = async (merchantId: string) => {
  const keys : listKeys[]= await db("api_keys")
    .select("key_prefix", "created_at", "revoked_at")
    .where("merchant_id", merchantId)
    .orderBy("created_at", "desc");

  return keys;
};
export { createApiKey, revokeKey,listKey };
