export type QueryExecutor = {
    $queryRaw<T = unknown>(query: TemplateStringsArray, ...values: unknown[]): PromiseLike<T>;
};
type ExecuteExecutor = {
    $executeRaw(query: TemplateStringsArray, ...values: unknown[]): PromiseLike<number>;
};
export type RegistrationQuota = {
    key: string;
    count: number;
    expiresAt: Date;
    retryAfterSeconds: number;
    blocked: boolean;
};
/** Inside a transaction, quota commits with enrollment. Without a surrounding
 * transaction, this counts attempts (used for email verification/registration).
 * `email-code` is an independent quota so sending a code doesn't spend a signup.
 */
export declare function consumeRegistrationQuota(db: QueryExecutor, network: string | undefined, config: {
    limit: number;
    windowSeconds: number;
}, scope?: 'registration' | 'email-code' | 'registration-hour' | 'registration-burst' | 'email-code-hour' | 'email-code-burst' | 'verification-hour' | 'verification-burst' | 'verification-target'): Promise<RegistrationQuota>;
/** Must run after any rejected enrollment transaction has rolled back. */
export declare function recordRegistrationBlock(db: ExecuteExecutor, key: string, expiresAt: Date): Promise<void>;
export {};
