import express from "express";
import cors from "cors";
import cookieParser from "cookie-parser";
import { env } from "./config/env";
import authRoutes from "./routes/auth.routes";
import { errorHandler } from "./middleware/error.middleware";
import analyticsRoutes from "./routes/analytics.routes";
import extractionRoutes from "./routes/extraction.routes";
import gmailRoutes from "./routes/gmail.routes";
import applicationRoutes from "./routes/application.routes";


const app = express();

app.use(cors({
    origin: env.clientUrl,
    credentials: true
}));

app.use(express.json());
app.use(cookieParser());
app.use("/api/auth", authRoutes);
app.use("/api/applications", applicationRoutes);
app.use("/api/gmail", gmailRoutes);
app.use("/api/extraction", extractionRoutes);
app.use("/api/analytics", analyticsRoutes);

app.get("/api/health", (req, res) => {
    res.status(200).json({
        success: true,
        message: "PlaceHub API is running"
    });
});

app.use(errorHandler);

export default app;
