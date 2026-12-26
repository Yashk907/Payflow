import z from "zod";
import { calculateAmount } from "../../utils/fees.js";
const orderSchema = z.object({
    amount : z.number().int().positive().max(1_000_000_000).refine((val)=> calculateAmount(val).merchantAmount>0,"amount is too small!!"),
    currency : z.literal('INR').default('INR'),
    receipt : z.string().trim().min(1).max(40).optional()
});


const orderIdSchema = z.uuid()

export {orderSchema,orderIdSchema};
