/**
 * The quiz's wire types moved to `lib/api-types.ts` so the API layer no longer
 * imports from a feature folder. Re-exported here so existing feature imports
 * keep working unchanged.
 */
export type * from "../../../lib/api-types";
