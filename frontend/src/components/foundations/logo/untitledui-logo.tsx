"use client";

import type { HTMLAttributes } from "react";
import { cx } from "@/utils/cx";
import { CmaMark } from "./untitledui-logo-minimal";

/** App logo used by the navigation components. */
export const UntitledLogo = ({ tone = "default", ...props }: HTMLAttributes<HTMLDivElement> & { tone?: "default" | "light" }) => {
    return (
        <div {...props} className={cx("flex h-8 w-max items-center gap-2.5", props.className)}>
            <CmaMark inverse={tone === "light"} className={cx("aspect-square h-full shrink-0", tone === "light" && "rounded-[7px] shadow-md")} />
            <span className={cx("text-md font-semibold tracking-tight whitespace-nowrap", tone === "light" ? "text-white" : "text-primary")}>
                Genuario <span className={tone === "light" ? "text-brand-200" : "text-brand-secondary"}>CMA</span>
            </span>
        </div>
    );
};
