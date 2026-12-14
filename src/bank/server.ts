import express, { Request, Response, NextFunction } from "express";
import { z } from "zod";
import { pickOutcome } from "./outcome.js";

type StoredPayment = {
  ref: string;
  amount: number;
  status: "approved" | "declined";
  reason?: string;
};

const app = express();
app.use(express.json());

const PORT = Number(process.env.BANK_PORT ?? 4000);
const LATENCY_MS = Number(process.env.BANK_LATENCY_MS ?? 200);

// in memory: restarting the bank forgets every payment
const payments = new Map<string, StoredPayment>();

const chargeSchema = z.object({
  reference: z.string().min(1),
  amount: z.number().int().positive(),
});

const wait = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

// declined is 402, same as the PayFlow client expects
const httpStatus = (payment: StoredPayment) => (payment.status === "approved" ? 201 : 402);

app.post("/bank/payments", async (req, res) => {
  const { reference, amount } = chargeSchema.parse(req.body);
  await wait(LATENCY_MS);

  // same reference never charges twice
  const existing = payments.get(reference);
  if (existing) {
    if (existing.amount !== amount) {
      return res.status(409).json({ error: "reference_reused_with_different_amount" });
    }
    return res.status(httpStatus(existing)).json(existing);
  }

  const outcome = pickOutcome(amount);
  // a server error happens before the bank records anything
  if (outcome.reply === "error") return res.status(500).json({ error: "bank_internal_error" });

  const payment: StoredPayment = { ref: reference, amount, status: outcome.status };
  if (outcome.reason) payment.reason = outcome.reason;
  payments.set(reference, payment);

  // timeout: the outcome is stored but the caller never hears back
  if (outcome.reply === "withhold") return;

  return res.status(httpStatus(payment)).json(payment);
});

app.get("/bank/payments/:ref", async (req, res) => {
  await wait(LATENCY_MS);
  const payment = payments.get(String(req.params.ref));
  if (!payment) return res.status(404).json({ error: "not_found" });
  return res.status(payment.status === "approved" ? 200 : 402).json(payment);
});

app.use((err: unknown, _req: Request, res: Response, _next: NextFunction) => {
  if (err instanceof z.ZodError) {
    return res.status(400).json({ error: "validation_error", details: err.issues });
  }
  console.error(err);
  return res.status(500).json({ error: "bank_internal_error" });
});

app.listen(PORT, () => {
  console.log(`bank simulator listening on port ${PORT}`);
});
