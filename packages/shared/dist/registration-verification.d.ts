import { type QueryExecutor, type RegistrationQuota } from './registration-quota';
export declare function registrationSubject(target: unknown): string;
export declare const legacyRegistrationSubject: (id: string) => string;
export declare const registrationAnswerHash: (id: string, answer: string) => string;
export declare class RegistrationGuardError extends Error {
    readonly code: string;
    readonly quota: RegistrationQuota;
    readonly status: number;
    constructor(code: string, message: string, quota: RegistrationQuota);
}
export declare class RegistrationLimitError extends RegistrationGuardError {
    get key(): string;
    get blockedUntil(): Date;
    get retryAfterSeconds(): number;
    constructor(quota: RegistrationQuota);
}
/** `db` must be a transaction so grant use and the quota decision commit
 * atomically. Device enrollment shares that transaction; Web email counts one
 * attempt once this guard passes. The configured quota is a verification trigger.
 */
export declare function enforceRegistrationGuard(db: QueryExecutor, network: string | undefined, config: {
    limit: number;
    windowSeconds: number;
}, subjectHash: string, token?: unknown, scope?: 'registration' | 'email-code', verifiedAccount?: boolean): Promise<void>;
/** Call inside a short transaction. Only the image renderer receives answer. */
export declare function issueRegistrationImage(db: QueryExecutor, network: string, subjectHash: string): Promise<{
    challengeId: `${string}-${string}-${string}-${string}-${string}`;
    answer: string;
    expiresInSeconds: 300;
}>;
/** Return a failure instead of throwing so wrong-answer counts COMMIT. */
export declare function solveRegistrationImage(db: QueryExecutor, network: string, subjectHash: string, id: unknown, answer: unknown): Promise<{
    ok: false;
    error: string;
} | {
    ok: true;
    verificationToken: string;
    expiresInSeconds: 120;
}>;
