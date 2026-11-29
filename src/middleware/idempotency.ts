import { createHash } from "node:crypto";
import { NextFunction, Request, Response } from "express";
import db from "../db/config/knex.js";
import { AppError } from "../utils/appError.js";

const LOCK_SECONDS = 30;
const MAX_KEY_LENGTH = 255;

// sorted keys, so {a,b} and {b,a} hash the same
const canonical = (value: unknown): string => {
  if (Array.isArray(value)) return `[${value.map(canonical).join(",")}]`;
  if (value && typeof value === "object") {
    const obj = value as Record<string, unknown>;
    return `{${Object.keys(obj)
      .sort()
      .map((k) => `${JSON.stringify(k)}:${canonical(obj[k])}`)
      .join(",")}}`;
  }
  return JSON.stringify(value) ?? "null";
};

const hashRequest = (req: Request): string =>
  createHash("sha256")
    .update(`${req.method} ${req.baseUrl}${req.path}\n${canonical(req.body)}`)
    .digest("hex");

// Same key + same request replays the stored response; same key + different request is rejected.
export const idempotency = async (req: Request, res: Response, next: NextFunction) => {
  const key = req.header("idempotency-key");
  if (!key || key.length > MAX_KEY_LENGTH) {
    throw new AppError(400, "idempotency_key_required", "Idempotency-Key header is required (max 255 chars)");
  }

  const merchantId = req.merchant!.id;
  const requestHash = hashRequest(req);
  // lock expiry uses the DB clock so app servers can't disagree
  const lockUntil = db.raw(`now() + interval '${LOCK_SECONDS} seconds'`);

  // the primary key makes this claim atomic: exactly one concurrent request inserts
  const [claimed] = await db("idempotency_keys")
    .insert({ merchant_id: merchantId, key, request_hash: requestHash, locked_until: lockUntil })
    .onConflict(["merchant_id", "key"])
    .ignore()
    .returning("key");

  if (!claimed) {
    const row = await db("idempotency_keys").where({ merchant_id: merchantId, key }).first();
    // released by a 5xx between the insert and this read: ask the client to retry
    if (!row) throw new AppError(409, "request_in_progress", "A request with this key is in progress");

    if (row.request_hash !== requestHash) {
      throw new AppError(422, "idempotency_key_reuse", "Idempotency-Key was used with a different request");
    }

    if (row.status === "completed") {
      res.setHeader("Idempotent-Replayed", "true");
      return res.status(row.response_code).json(row.response_body);
    }

    // in_progress: take over only if the previous holder's lock expired
    const [takenOver] = await db("idempotency_keys")
      .update({ locked_until: lockUntil })
      .where({ merchant_id: merchantId, key, status: "in_progress" })
      .andWhere("locked_until", "<", db.fn.now())
      .returning("key");
    if (!takenOver) {
      res.setHeader("Retry-After", "1");
      throw new AppError(409, "request_in_progress", "A request with this key is in progress");
    }
  }

  // Persist before the response is sent, so a retry right after never sees in_progress.
  const send = res.json.bind(res);
  res.json = (body) => {
    const done =
      res.statusCode >= 500
        ? // never cache a server error: free the key so the client can retry
          db("idempotency_keys").where({ merchant_id: merchantId, key }).del()
        : db("idempotency_keys")
            .where({ merchant_id: merchantId, key })
            .update({
              status: "completed",
              response_code: res.statusCode,
              response_body: JSON.stringify(body),
            });
    done
      .catch((err) => console.error(`idempotency: failed to store result for key ${key}`, err))
      .finally(() => send(body));
    return res;
  };

  next();
};
