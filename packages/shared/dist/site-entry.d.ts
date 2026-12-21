export interface CardEntryRule {
    schemaVersion: 1;
    enabled: boolean;
    directUrl: string;
    readySelector: string;
    timeoutMs: number;
}
export declare function supportsCardEntryRule(value: string): boolean;
export declare function isCardEntryRule(value: unknown): value is CardEntryRule;
export declare const DEFAULT_CARD_ENTRY_RULE: CardEntryRule;
