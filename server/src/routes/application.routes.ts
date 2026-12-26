import { Router } from "express";
import * as controller from "../controllers/application.controller";
import { requireAuth, requireTrustedOrigin } from "../middleware/auth.middleware";

const router = Router();

router.use(requireAuth);

router.post("/", requireTrustedOrigin, controller.createApplication);

router.get("/", controller.getApplications);

router.get("/:id", controller.getApplicationById);

router.patch("/:id", requireTrustedOrigin, controller.updateApplication);

router.patch("/:id/status", requireTrustedOrigin, controller.updateStatus);

router.delete("/:id", requireTrustedOrigin, controller.deleteApplication);

export default router;