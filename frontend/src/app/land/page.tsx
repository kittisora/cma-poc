import type { Metadata } from "next";
import { LandView } from "@/components/cma/land-view";

export const metadata: Metadata = { title: "Land finder" };

export default function Page() {
    return <LandView />;
}
