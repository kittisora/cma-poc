import type { LandParcel } from "@/lib/types";

/** Marker colours: buildable vacant lot, vacant lot the records don't rate, teardown candidate. */
export const LAND_HEX = { vacant: "#16a34a", unrated: "#0ea5e9", teardown: "#f59e0b" } as const;

export const landColor = (p: LandParcel) => (p.kind === "teardown" ? LAND_HEX.teardown : p.buildable === "yes" ? LAND_HEX.vacant : LAND_HEX.unrated);
