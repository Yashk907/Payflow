import express from "express";
import {
  merchantSignUp,
  merchantSignIn,
} from "../controller/AuthController.js";
import merchantSchema, { apikeyidSchema } from "../db/schemas/merchant.js";
import Jwt from "jsonwebtoken";
import { merchantAuthMiddleware } from "../middleware/merchantAuth.js";
import {
  disableMerchantStatus,
  enableMerchantStatus,
  getMerchantBalance,
} from "../controller/merchantController.js";
import { success } from "zod";
import { createApiKey, listKey, revokeKey } from "../controller/ApiKeysController.js";

const merchantRouter = express.Router();

merchantRouter.post("/signUp", async (req, res) => {
  const input = merchantSchema.parse(req.body);
  const merchant = await merchantSignUp(input);
  return res.status(201).json({
    success: true,
    data: merchant,
  });
});

merchantRouter.post("/signIn", async (req, res) => {
  const { email, password } = req.body;
  const merchantId = await merchantSignIn({ email, password });

  const secret = process.env.PASSWORD_HASH;
  if (typeof secret === "string") {
    const token = Jwt.sign({ _id: merchantId }, secret, {
      expiresIn: "1d",
    });
    res.cookie("token", token);
  } else {
    console.error("env import fail for token generation");
    throw Error("env key is missing");
  }

  return res.status(200).json({
    success: true,
    message: "merchant successfully signed in",
  });
});

merchantRouter.get("/getInfo", merchantAuthMiddleware, async (req, res) => {
  return res.status(200).json({
    message: req.merchant,
  });
});

merchantRouter.post(
  "/disableMerchant",
  merchantAuthMiddleware,
  async (req, res) => {
    if (!req.merchant?.id) {
      throw Error("merchnat is missing!");
    }
    const merchant = await disableMerchantStatus(req.merchant?.id);

    return res.status(200).json({
      success: true,
      data: merchant,
    });
  },
);

merchantRouter.post(
  "/enableMerchant",
  merchantAuthMiddleware,
  async (req, res) => {
    if (!req.merchant?.id) {
      throw Error("merchnat is missing!");
    }
    const merchant = await enableMerchantStatus(req.merchant?.id);

    return res.status(200).json({
      success: true,
      data: merchant,
    });
  },
);

merchantRouter.get("/getBalance", merchantAuthMiddleware, async (req, res) => {
  if (!req.merchant?.id) {
    throw Error("merchnat is missing!");
  }
  const balance = await getMerchantBalance(req.merchant.id);

  return res.status(200).json({
    success: true,
    balance: balance,
  });
});

merchantRouter.post(
  "/createApiKey",
  merchantAuthMiddleware,
  async (req, res) => {
    if (!req.merchant?.id) throw Error("merchant is missing!!");
    const apikey = await createApiKey(req.merchant.id);
    return res.status(201).send({
      success: true,
      apikey,
    });
  },
);

merchantRouter.post(
  "/revokeApiKey",
  merchantAuthMiddleware,
  async (req, res) => {
    const key = apikeyidSchema.parse(req.body.key);

    if (!req.merchant?.id) throw Error("merchant is missing!!");
    const revoked = await revokeKey(key,req.merchant.id);
    return res.status(200).send({
      success: true,
      revoked
    });
  },
);

merchantRouter.get("/getKeyList",merchantAuthMiddleware,async(req,res)=>{
    if (!req.merchant?.id) throw Error("merchant is missing!!");
    const keys = await listKey(req.merchant.id);
    return res.status(200).send({
      success: true,
      keys : keys
    });
})

export default merchantRouter;
