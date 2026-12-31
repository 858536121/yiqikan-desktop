export const REGISTRATION_VERIFICATION_REQUIRED = 'REGISTRATION_VERIFICATION_REQUIRED';
export const REGISTRATION_GUARDRAILS = {
    networkPerHour: 1000, networkPerMinute: 120,
    challengePerHour: 1000, challengePerMinute: 120, targetChallengesPerMinute: 5,
    challengeSeconds: 300, grantSeconds: 120, answerAttempts: 5,
};
export function isRegistrationImage(value) {
    const v = value;
    return !!v && typeof v.challengeId === 'string' && /^[a-f0-9-]{36}$/.test(v.challengeId) &&
        typeof v.image === 'string' && v.image.length <= 150000 && /^data:image\/png;base64,[A-Za-z0-9+/]+=*$/.test(v.image) &&
        Number.isInteger(v.expiresInSeconds) && v.expiresInSeconds > 0 && v.expiresInSeconds <= 300;
}
/** A verification is scoped to one operation; never cache it as an IP bypass. */
export async function withRegistrationVerification(operation, target, verify) {
    let token;
    for (let attempt = 0; attempt < 3; attempt++) {
        try {
            return await operation(token);
        }
        catch (error) {
            if (error?.code !== REGISTRATION_VERIFICATION_REQUIRED || attempt === 2)
                throw error;
            token = await verify(target);
            if (!/^[a-f0-9]{64}$/.test(token))
                throw new Error('验证结果无效，请重试');
        }
    }
    throw new Error('验证未完成，请重试');
}
//# sourceMappingURL=registration.js.map