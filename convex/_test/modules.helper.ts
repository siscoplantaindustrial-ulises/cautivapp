/// <reference types="vite/client" />
/**
 * Every deployable Convex module, for convex-test. Files with more than one dot
 * (tests, helpers, .d.ts) are not deployed by Convex, so they are left out too.
 */
export const modules = import.meta.glob(["../**/*.*s", "!../**/*.*.*s"]);
