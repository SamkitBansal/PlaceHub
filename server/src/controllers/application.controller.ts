import type { Response, NextFunction } from "express";
import type { AuthRequest } from "../middleware/auth.middleware";
import * as applicationService from "../services/application.service";

import {
  createApplicationSchema,
  updateApplicationSchema,
  updateStatusSchema,
} from "../validators/application.validator";

export const createApplication = async (
  req: AuthRequest,
  res: Response,
  next: NextFunction
) => {
  try {
    const result = createApplicationSchema.safeParse(req.body);

    if (!result.success) {
      return res.status(400).json({
        success: false,
        message: "Invalid application data",
        errors: result.error.issues,
      });
    }

    const application =
      await applicationService.createApplication(
        req.userId!,
        result.data
      );

    return res.status(201).json(application);
  } catch (error) {
    next(error);
  }
};

export const getApplications = async (
  req: AuthRequest,
  res: Response,
  next: NextFunction
) => {
  try {
    const applications =
      await applicationService.getApplications(req.userId!);

    return res.json(applications);
  } catch (error) {
    next(error);
  }
};

export const getApplicationById = async (
  req: AuthRequest,
  res: Response,
  next: NextFunction
) => {
  try {
    const application =
      await applicationService.getApplicationById(
        req.userId!,
        String(req.params.id)
      );

    if (!application) {
      return res.status(404).json({
        success: false,
        message: "Application not found",
      });
    }

    return res.json(application);
  } catch (error) {
    next(error);
  }
};

export const updateApplication = async (
  req: AuthRequest,
  res: Response,
  next: NextFunction
) => {
  try {
    const result = updateApplicationSchema.safeParse(req.body);

    if (!result.success) {
      return res.status(400).json({
        success: false,
        message: "Invalid application data",
        errors: result.error.issues,
      });
    }

    const application =
      await applicationService.updateApplication(
        req.userId!,
        String(req.params.id),
        result.data
      );

    if (!application) {
      return res.status(404).json({
        success: false,
        message: "Application not found",
      });
    }

    return res.json(application);
  } catch (error) {
    next(error);
  }
};

export const updateStatus = async (
  req: AuthRequest,
  res: Response,
  next: NextFunction
) => {
  try {
    const result = updateStatusSchema.safeParse(req.body);

    if (!result.success) {
      return res.status(400).json({
        success: false,
        message: "Invalid status",
      });
    }

    const application =
      await applicationService.updateStatus(
        req.userId!,
        String(req.params.id),
        result.data.status, result.data.repeat
      );

    if (!application) {
      return res.status(404).json({
        success: false,
        message: "Application not found",
      });
    }

    return res.json(application);
  } catch (error) {
    next(error);
  }
};

export const deleteApplication = async (
  req: AuthRequest,
  res: Response,
  next: NextFunction
) => {
  try {
    const deleted =
      await applicationService.deleteApplication(
        req.userId!,
        String(req.params.id)
      );

    if (!deleted) {
      return res.status(404).json({
        success: false,
        message: "Application not found",
      });
    }

    return res.status(200).json({
      success: true,
      message: "Application deleted successfully",
    });
  } catch (error) {
    next(error);
  }
};
