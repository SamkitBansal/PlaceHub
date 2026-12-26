import { OAuth2Client } from "google-auth-library";
import { Prisma } from "@prisma/client";
import { prisma } from "../config/db";
import { env } from "../config/env";
import { AppError } from "../middleware/error.middleware";
import { issueSession } from "../utils/session";

export const oauthClient = new OAuth2Client(env.googleClientId, env.googleClientSecret, env.googleRedirectUri);

type Profile = { googleId: string; email: string; name: string; avatar: string | null };

// Google subject is the stable identity. Never overwrite another linked identity.
export async function saveGoogleUser(profile: Profile, users = prisma.user) {
    for (let attempt = 0; attempt < 2; attempt++) {
        try {
            const byGoogle = await users.findUnique({ where: { googleId: profile.googleId } });
            if (byGoogle) return await users.update({ where: { id: byGoogle.id }, data: profile });
            const byEmail = await users.findUnique({ where: { email: profile.email } });
            if (byEmail) {
                if (byEmail.googleId !== profile.googleId) {
                    throw new AppError(409, "Email belongs to a different account");
                }
                return await users.update({ where: { id: byEmail.id }, data: profile });
            }
            return await users.create({ data: profile });
        } catch (error) {
            // A concurrent first login may have created the user just before us.
            if (attempt === 0 && error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2002") continue;
            throw error;
        }
    }
    throw new AppError(409, "Account conflict");
}

export async function signInGoogle(code: string, verifier: string) {
    let profile: Profile;
    try {
        const { tokens } = await oauthClient.getToken({ code, codeVerifier: verifier });
        if (!tokens.id_token) throw new Error("Missing ID token");
        const ticket = await oauthClient.verifyIdToken({ idToken: tokens.id_token, audience: env.googleClientId });
        const p = ticket.getPayload();
        if (!p?.sub || !p.email || p.email_verified !== true) throw new Error("Unverified identity");
        profile = { googleId: p.sub, email: p.email, name: p.name || p.email, avatar: p.picture || null };
    } catch {
        throw new AppError(401, "Google authentication failed");
    }
    const user = await saveGoogleUser(profile);
    return { user, token: issueSession(user.id) };
}
