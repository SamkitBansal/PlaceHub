import { ApplicationStatus } from "@prisma/client";
import { prisma } from "../config/db";
import { AppError } from "../middleware/error.middleware";

import {
  CreateApplicationInput,
  UpdateApplicationInput,
} from "../validators/application.validator";

export const createApplication = async (
  userId: string,
  data: CreateApplicationInput
) => {
  const status = data.status ?? "APPLIED";

  return prisma.application.create({
    data: {
      ...data,
      userId,
      status,
      source: "MANUAL",
      lastStatusAt: new Date(),
      history: {
        create: {
          newStatus: status,
        },
      },
    },
  });
};

export const getApplications = async (
  userId: string
) => {
  return prisma.application.findMany({
    where: { userId },
    orderBy: {
      appliedAt: "desc",
    },
  });
};

export const getApplicationById = async (
  userId: string,
  id: string
) => {
  return prisma.application.findFirst({
    where: {
      id,
      userId,
    },
    include: {
      events: { orderBy: { startsAt: "asc" } },
      history: {
        orderBy: {
          changedAt: "desc",
        },
      },
    },
  });
};

export const updateApplication = async (
  userId: string,
  id: string,
  data: UpdateApplicationInput
) => {
  const result = await prisma.application.updateMany({
    where: { id, userId },
    data,
  });

  if (result.count === 0) return null;

  return getApplicationById(userId, id);
};

export const updateStatus = async (
  userId: string,
  id: string,
  status: ApplicationStatus
) => {
  return prisma.$transaction(async (tx) => {
    const application = await tx.application.findFirst({
      where: { id, userId },
    });

    if (!application) return null;

    if (application.status === status) {
      return application;
    }

    const result = await tx.application.updateMany({
      where: {
        id,
        userId,
        status: application.status,
      },
      data: { status, lastStatusAt: new Date() },
    });

    if (result.count === 0) {
      throw new AppError(409, "Application status changed. Please retry.");
    }

    await tx.statusHistory.create({
      data: {
        applicationId: id,
        previousStatus: application.status,
        newStatus: status,
      },
    });

    return tx.application.findFirst({
      where: { id, userId },
    });
  });
};

export const deleteApplication = async (
  userId: string,
  id: string
) => {
  const result = await prisma.application.deleteMany({
    where: { id, userId },
  });

  return result.count > 0;
};