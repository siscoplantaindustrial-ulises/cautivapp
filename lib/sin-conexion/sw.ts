/** Clerk's browser script (`https://<instance>/npm/@clerk/...`): without it the session never loads. Same rule as public/sw.js. */
export const clerkCdn = (url: string): boolean => /^https:\/\/[^/]+\/npm\/@clerk\/[^?]+\.js(\?|$)/.test(url);
