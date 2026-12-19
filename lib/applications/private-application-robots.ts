import type { Metadata } from "next";

/** Private per-application URLs must not be indexed or followed. */
export const privateApplicationRobots: NonNullable<Metadata["robots"]> = {
  index: false,
  follow: false,
};
