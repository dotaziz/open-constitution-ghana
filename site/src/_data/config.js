// Cloudflare's public always-pass key. It works only with the matching test secret, so a live site must set its own.
const TURNSTILE_TEST_KEY = "1x00000000000000000000AA";

// READ_ONLY builds the site without the suggestion and review pages, for hosts with no Worker behind them.
const readOnly = process.env.READ_ONLY === "1";

export default {
  turnstileSiteKey: process.env.TURNSTILE_SITE_KEY || TURNSTILE_TEST_KEY,
  readOnly,
  reportUrl: process.env.REPORT_URL || "",
};
