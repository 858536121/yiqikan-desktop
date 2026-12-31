export type RegistrationTarget = {
    kind: 'device';
    publicKey: string;
} | {
    kind: 'email-register';
    email: string;
} | {
    kind: 'email-code';
    email: string;
    purpose: 'register' | 'reset';
};
export type RegistrationImage = {
    challengeId: string;
    image: string;
    expiresInSeconds: number;
};
export declare const REGISTRATION_VERIFICATION_REQUIRED = "REGISTRATION_VERIFICATION_REQUIRED";
export declare const REGISTRATION_GUARDRAILS: {
    readonly networkPerHour: 1000;
    readonly networkPerMinute: 120;
    readonly challengePerHour: 1000;
    readonly challengePerMinute: 120;
    readonly targetChallengesPerMinute: 5;
    readonly challengeSeconds: 300;
    readonly grantSeconds: 120;
    readonly answerAttempts: 5;
};
export declare function isRegistrationImage(value: unknown): value is RegistrationImage;
/** A verification is scoped to one operation; never cache it as an IP bypass. */
export declare function withRegistrationVerification<T>(operation: (verificationToken?: string) => Promise<T>, target: RegistrationTarget, verify: (target: RegistrationTarget) => Promise<string>): Promise<T>;
