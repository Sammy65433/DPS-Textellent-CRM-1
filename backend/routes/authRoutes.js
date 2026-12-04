import express from "express";
import { requireAuth } from "../middleware/authMiddleware.js";
import { loginUser, setupPassword, getMe, forgotPassword, resetPassword } from "../controllers/authController.js";
import { createRateLimiter } from "../middleware/rateLimit.js";

const router = express.Router();

const credentialLimiter = createRateLimiter({
    windowMs: 15 * 60 * 1000,
    max: 10,
    message: "Too many sign-in attempts. Please wait 15 minutes and try again.",
});

const authLimiter = createRateLimiter({
    windowMs: 60 * 60 * 1000,
    max: 20,
    message: "Too many requests from this connection. Please try again later.",
});

router.post("/login", credentialLimiter, loginUser);
router.get("/me", requireAuth, getMe);
router.post("/setup-password", authLimiter, setupPassword);
router.post("/forgot-password", credentialLimiter, forgotPassword);
router.post("/reset-password", credentialLimiter, resetPassword);

export default router;
