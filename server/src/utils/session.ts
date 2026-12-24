import jwt from "jsonwebtoken";
import { env } from "../config/env";

export const SESSION_COOKIE = "placehub_session";
export const cookieOptions = {
    httpOnly: true,
    secure: env.production,
    sameSite: "lax" as const,
    path: "/"
};
const issuer = "placehub";
const audience = "placehub-web";

export function issueSession(userId: string) {
    return jwt.sign({}, env.jwtSecret, {
        algorithm: "HS256", subject: userId, issuer, audience,
        expiresIn: env.jwtExpiresInSeconds
    });
}

export function verifySession(token: string): string {
    const payload = jwt.verify(token, env.jwtSecret, { algorithms: ["HS256"], issuer, audience });
    if (typeof payload === "string" || typeof payload.sub !== "string" ||
        !payload.sub || typeof payload.exp !== "number") {
        throw new Error("Invalid session");
    }
    return payload.sub;
}
