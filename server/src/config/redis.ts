import Redis from "ioredis";
import { env } from "./env";

const redis = new Redis(
    env.redisUrl,
    {
        maxRetriesPerRequest: 1,
        connectTimeout: 5000,
        retryStrategy: (attempt) => attempt <= 3 ? Math.min(attempt * 300, 1000) : null
    }
);

redis.on("connect", () => {
    console.log("Redis connected successfully");
});

redis.on("error", (error) => {
    console.error("Redis connection error:", error);
});

export default redis;