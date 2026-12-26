import express from "express";
import { paymentIdSchena, paymentReqSchema } from "../db/schemas/payments.js";
import { createPayment, getPaymentInfo } from "../controller/paymentController.js";
import { success } from "zod";
import { requireAuth } from "../middleware/requireAuth.js";
import { loadOrder } from "../middleware/paymentAuth.js";
import { idempotency } from "../middleware/idempotency.js";
import { AppError } from "../utils/appError.js";


const paymentRouter = express.Router();
paymentRouter.use(requireAuth);
paymentRouter.post('/create',loadOrder,idempotency,async (req,res,next)=>{
    try {
        const input = paymentReqSchema.parse(req.body)

        const { httpStatus, payment } = await createPayment(req.merchant!.id, input)

        return res.status(httpStatus).send({
            success : true,
            payment : payment
        })
    } catch (err) {
        next(err)
    }
})

paymentRouter.get('/:id',async(req,res)=>{
    const id = paymentIdSchena.parse(req.params.id);
    const merchantId = req.merchant?.id;
    if(!merchantId) throw new AppError(401, "invalid_creds", "you are not authorized!!");
    const payment  = await getPaymentInfo(id,merchantId);
    return res.status(200).send({
        success : true,
        payment
    })
})



export default paymentRouter;