// Provision ONLY an offline public key here. Private keys never enter the repo
// or client bundles. Neither remote JSON nor a website can alter this trust table.
export const SITE_RULES_ENABLED = true;
export const SITE_RULE_TRUSTED_KEYS = Object.freeze({
    'prod-1': 'd3422ac1a76de4c7d47d05bbba93c3f311eee9a5351cd95c7413a993f61ab7df',
});
//# sourceMappingURL=trust.js.map