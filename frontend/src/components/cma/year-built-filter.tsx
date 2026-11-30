"use client";

import { useEffect, useState } from "react";
import { Button } from "@/components/base/buttons/button";
import { InputNumber } from "@/components/base/input/input-number";

interface Props {
    min: number | null;
    max: number | null;
    /** The subject's (or planned house's) year built, for the "Same year" shortcut. */
    subjectYear?: number | null;
    onChange: (min: number | null, max: number | null) => void;
}

const valid = (n: number) => !Number.isNaN(n) && n >= 1700 && n <= 2100;

/** Only comps whose house was built in a range, e.g. 2026 to 2026 for new construction. Blank = any year. */
export function YearBuiltFilter({ min, max, subjectYear, onChange }: Props) {
    // typed values are applied only once they are a full year (not while "202" is half typed)
    const [lo, setLo] = useState<number>(min ?? Number.NaN);
    const [hi, setHi] = useState<number>(max ?? Number.NaN);
    useEffect(() => setLo(min ?? Number.NaN), [min]);
    useEffect(() => setHi(max ?? Number.NaN), [max]);

    const commit = (a: number, b: number) => {
        const nextLo = valid(a) ? a : null;
        const nextHi = valid(b) ? b : null;
        if ((Number.isNaN(a) || nextLo !== null) && (Number.isNaN(b) || nextHi !== null) && (nextLo !== min || nextHi !== max)) {
            onChange(nextLo, nextHi);
        }
    };

    return (
        <div className="flex flex-col gap-1.5">
            <span id="year-built-label" className="text-sm font-medium text-secondary">
                Comps built in
            </span>
            <div className="flex flex-wrap items-center gap-2" role="group" aria-labelledby="year-built-label">
                <InputNumber
                    aria-label="Built from year"
                    size="sm"
                    className="w-28"
                    placeholder="From"
                    minValue={1700}
                    maxValue={2100}
                    formatOptions={{ useGrouping: false }}
                    value={lo}
                    onChange={(n) => {
                        setLo(n);
                        commit(n, hi);
                    }}
                />
                <span className="text-sm text-tertiary">to</span>
                <InputNumber
                    aria-label="Built to year"
                    size="sm"
                    className="w-28"
                    placeholder="To"
                    minValue={1700}
                    maxValue={2100}
                    formatOptions={{ useGrouping: false }}
                    value={hi}
                    onChange={(n) => {
                        setHi(n);
                        commit(lo, n);
                    }}
                />
                {subjectYear ? (
                    <Button size="sm" color="secondary" onClick={() => onChange(subjectYear, subjectYear)}>
                        Same year ({subjectYear})
                    </Button>
                ) : null}
                {(min || max) && (
                    <Button size="sm" color="link-gray" onClick={() => onChange(null, null)}>
                        Any year
                    </Button>
                )}
            </div>
        </div>
    );
}
