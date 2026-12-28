import type { Country } from "@/lib/checks/types";
import { BANKS, IFSC_CODES, ROUTING_NUMBERS } from "./banks";
import { GST_STATES } from "./gst-states";

/**
 * The built-in data the checks look things up in: our made-up banks and their codes, and the GST state codes.
 * Each run loads it from the database (lib/reference.ts) and hands it to the checks, so the checks stay plain
 * code with no database inside. If the database cannot be reached, the copy in these code files is used.
 * The database is filled from these same files, so the two start equal.
 */
export interface Reference {
  banks: { name: string; country: Country }[];
  ifsc: Record<string, { bank: string; branch: string }>;
  routing: Record<string, string>;
  states: Record<string, string>;
  source: "database" | "code";
}

export const CODE_REFERENCE: Reference = { banks: BANKS, ifsc: IFSC_CODES, routing: ROUTING_NUMBERS, states: GST_STATES, source: "code" };

/** The reference a check uses: the one the run loaded, or the code copy (unit tests, and when the database is down). */
export const refOf = (input: { ref?: Reference }) => input.ref ?? CODE_REFERENCE;
