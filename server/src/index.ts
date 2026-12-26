import "./config/env";
import app from "./app";
import { prisma } from "./config/db";
import redis from "./config/redis";

const PORT = process.env.PORT || 5000;

async function startServer() {
    try {
        await prisma.$connect();
        console.log("PostgreSQL connected successfully");

        await redis.ping();

        app.listen(PORT, () => {
            console.log(`Server running on port ${PORT}`);
        });

    } catch (error) {
        console.error("Server startup failed:", error);
        process.exit(1);
    }
}

startServer();