"use client";

import { useEffect, useState } from "react";
import { BarChartSquare02, Home02, MarkerPin02 } from "@untitledui/icons";

const TITLE = "Welcome To Wakefield CMA Automation.";
const SUBTITLE = "Find Comparable to Subjects Properties.";

/** Types the title out letter by letter; shows it at once for people who turn off motion. */
function useTyped(text: string, msPerChar = 55) {
    const [n, setN] = useState(0);
    useEffect(() => {
        const reduce = typeof window !== "undefined" && window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;
        if (reduce) {
            setN(text.length);
            return;
        }
        setN(0);
        const t = setInterval(() => setN((x) => (x >= text.length ? (clearInterval(t), x) : x + 1)), msPerChar);
        return () => clearInterval(t);
    }, [text, msPerChar]);
    return { typed: text.slice(0, n), done: n >= text.length };
}

/** Faded line drawing of houses on a street, drawn in the brand colour. */
function HouseArt({ className }: { className?: string }) {
    return (
        <svg
            viewBox="0 0 900 420"
            fill="none"
            stroke="currentColor"
            strokeWidth="3"
            strokeLinejoin="round"
            strokeLinecap="round"
            className={className}
            aria-hidden="true"
        >
            {/* ground */}
            <path d="M10 380 H890" />
            {/* main house */}
            <path d="M330 380 V215 L480 105 L630 215 V380" />
            <path d="M305 230 L480 95 L655 230" />
            <path d="M560 150 V105 H595 V176" />
            <rect x="452" y="290" width="56" height="90" rx="3" />
            <circle cx="497" cy="337" r="3" fill="currentColor" />
            <rect x="360" y="250" width="62" height="52" rx="2" />
            <path d="M391 250 V302 M360 276 H422" />
            <rect x="538" y="250" width="62" height="52" rx="2" />
            <path d="M569 250 V302 M538 276 H600" />
            <circle cx="480" cy="190" r="22" />
            <path d="M480 168 V212 M458 190 H502" />
            {/* garage wing */}
            <path d="M630 380 V265 H790 V380" />
            <path d="M620 270 L710 225 L800 270" />
            <rect x="655" y="300" width="110" height="80" rx="2" />
            <path d="M655 320 H765 M655 340 H765 M655 360 H765" />
            {/* small house left */}
            <path d="M120 380 V280 L200 225 L280 280 V380" />
            <path d="M108 290 L200 218 L292 290" />
            <rect x="185" y="320" width="34" height="60" rx="2" />
            <rect x="140" y="300" width="32" height="30" rx="2" />
            <rect x="232" y="300" width="32" height="30" rx="2" />
            {/* trees */}
            <path d="M60 380 V320" />
            <circle cx="60" cy="300" r="30" />
            <path d="M840 380 V330" />
            <circle cx="840" cy="305" r="34" />
            <path d="M820 380 V345" />
            {/* walkway */}
            <path d="M465 380 L440 410 M495 380 L520 410" />
        </svg>
    );
}

export function WelcomeHero() {
    const { typed, done } = useTyped(TITLE);
    const steps = [
        { icon: MarkerPin02, title: "Choose an area", text: "Area, subdivision, block or streets — Fairfax County and the City of Alexandria." },
        { icon: Home02, title: "Pick the subject", text: "Or describe the house you are building: beds, baths, basement, garage." },
        { icon: BarChartSquare02, title: "Get the value", text: "Comparable sales ranked by similarity, priced by $/sf, exported to PDF and Excel." },
    ];

    return (
        <section
            aria-labelledby="welcome-title"
            className="relative isolate overflow-hidden rounded-2xl bg-linear-to-br from-brand-primary_alt via-primary to-primary px-6 py-14 shadow-xs ring-1 ring-secondary md:px-12 md:py-20"
        >
            <style>{`
                @keyframes cma-caret { 0%, 49% { opacity: 1 } 50%, 100% { opacity: 0 } }
                @keyframes cma-rise { from { opacity: 0; transform: translateY(8px) } to { opacity: 1; transform: none } }
                @keyframes cma-drift { from { transform: translateX(0) } to { transform: translateX(-12px) } }
                @media (prefers-reduced-motion: reduce) { .cma-anim { animation: none !important; opacity: 1 !important; transform: none !important } }
            `}</style>
            <HouseArt className="cma-anim pointer-events-none absolute -right-10 bottom-0 -z-10 w-[min(110%,58rem)] [animation:cma-drift_12s_ease-in-out_infinite_alternate] text-fg-brand-primary opacity-[0.13] md:right-0" />
            <div className="pointer-events-none absolute inset-0 -z-10 bg-linear-to-r from-primary/90 via-primary/50 to-transparent" aria-hidden="true" />

            <div className="flex max-w-3xl flex-col gap-4">
                <h1
                    id="welcome-title"
                    aria-label={TITLE}
                    className="min-h-[2.5em] text-display-sm font-semibold tracking-tight text-primary md:min-h-[1.25em] md:text-display-md"
                >
                    <span aria-hidden="true">{typed}</span>
                    <span
                        aria-hidden="true"
                        className="cma-anim ml-0.5 inline-block h-[0.9em] w-[3px] translate-y-[0.1em] [animation:cma-caret_1s_steps(1)_infinite] bg-fg-brand-primary"
                    />
                </h1>
                <p
                    className="cma-anim text-xl font-medium text-brand-secondary md:text-display-xs"
                    style={{ opacity: done ? undefined : 0, animation: done ? "cma-rise 0.7s ease-out both" : undefined }}
                >
                    {SUBTITLE}
                </p>
                <p
                    className="cma-anim max-w-2xl text-md text-tertiary"
                    style={{ opacity: done ? undefined : 0, animation: done ? "cma-rise 0.7s ease-out 0.25s both" : undefined }}
                >
                    Start above: choose an area and the property. The app finds recorded sales on or before the valuation date, ranks them by similarity (never
                    by price), and prices the subject with the workbook&apos;s price-per-square-foot method.
                </p>
            </div>

            <ol className="mt-10 grid max-w-4xl grid-cols-1 gap-4 md:grid-cols-3">
                {steps.map((s, i) => (
                    <li
                        key={s.title}
                        className="cma-anim flex gap-3 rounded-xl bg-primary/80 p-4 shadow-xs ring-1 ring-secondary backdrop-blur-sm"
                        style={{ opacity: done ? undefined : 0, animation: done ? `cma-rise 0.6s ease-out ${0.45 + i * 0.15}s both` : undefined }}
                    >
                        <span className="flex size-9 shrink-0 items-center justify-center rounded-lg bg-brand-secondary text-fg-brand-primary">
                            <s.icon className="size-5" aria-hidden="true" />
                        </span>
                        <div className="flex flex-col gap-0.5">
                            <span className="text-sm font-semibold text-primary">
                                {i + 1}. {s.title}
                            </span>
                            <span className="text-sm text-tertiary">{s.text}</span>
                        </div>
                    </li>
                ))}
            </ol>
        </section>
    );
}
