import { Router } from "express";
import { callback, logout, me, start } from "../controllers/auth.controller";
import { requireAuth, requireTrustedOrigin } from "../middleware/auth.middleware";

const router = Router();
router.get("/google", start);
router.get("/google/callback", callback);
router.get("/me", requireAuth, me);
router.post("/logout", requireTrustedOrigin, logout);
export default router;
