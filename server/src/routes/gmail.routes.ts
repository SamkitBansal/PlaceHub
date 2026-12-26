import { Router } from "express";
import { requireAuth, requireTrustedOrigin } from "../middleware/auth.middleware";
import * as controller from "../controllers/gmail.controller";

const router = Router();
router.use(requireAuth);
router.post("/connect", requireTrustedOrigin, controller.connectGmail);
router.get("/callback", controller.handleGmailCallback);
router.get("/status", controller.getGmailStatus);
router.post("/sync", requireTrustedOrigin, controller.syncEmails);
router.get("/emails", controller.getEmails);
router.delete("/disconnect", requireTrustedOrigin, controller.disconnectGmail);
export default router;
