"use client";

import { useEffect, useState } from "react";
import { Button } from "@/components/base/buttons/button";
import { Input } from "@/components/base/input/input";
import { InputNumber } from "@/components/base/input/input-number";
import { Select } from "@/components/base/select/select";
import { PROPERTY_TYPES } from "@/lib/format";
import type { Meta, Property, SubjectPlan } from "@/lib/types";

const KEEP = "__county";

type NumberKey = "beds" | "full_baths" | "half_baths" | "above_grade_sf" | "year_built" | "finished_basement_sf" | "total_finished_sf";

/**
 * A full finished basement is taken as 76.1% of the above-grade area (the client's rule of thumb);
 * partial basements scale it down by the share of the house they cover.
 */
export const BASEMENT_FINISH_RATIO = 0.761;
const BASEMENT_SHARE: Record<string, number> = { full: 1, "sub & full": 1, "2/3 bsmt": 2 / 3, "1/2 bsmt": 1 / 2, "1/3 bsmt": 1 / 3, none: 0 };

const basementEstimate = (aboveGrade: number, share: number) => (share === 0 ? 0 : Math.round((aboveGrade * BASEMENT_FINISH_RATIO * share) / 10) * 10);

interface Props {
    /** The subject as the county records it (before any plan was applied). */
    county: Property;
    plan: SubjectPlan | null;
    options: Meta["subject_options"];
    onApply: (p: SubjectPlan | null) => void;
    onClose: () => void;
}

/** Drop blank fields; an empty plan means "use the county record". */
function clean(p: SubjectPlan): SubjectPlan | null {
    const out = Object.fromEntries(
        Object.entries(p).filter(([, v]) => v !== null && v !== undefined && v !== "" && !(typeof v === "number" && Number.isNaN(v))),
    ) as SubjectPlan;
    return Object.keys(out).some((k) => k !== "note") ? out : null;
}

const Section = ({ title, hint, children }: { title: string; hint?: string; children: React.ReactNode }) => (
    <fieldset className="flex flex-col gap-3">
        <legend className="mb-1 text-sm font-semibold text-primary">{title}</legend>
        {hint && <p className="-mt-1 text-xs text-tertiary">{hint}</p>}
        <div className="grid grid-cols-2 gap-4 md:grid-cols-3 xl:grid-cols-4">{children}</div>
    </fieldset>
);

/**
 * Describe the house being sold or built when it differs from the county record
 * (e.g. a new 5-bedroom house replacing an older 3-bedroom one). Comps are ranked and priced against it.
 */
export function PlannedHouseForm({ county, plan, options, onApply, onClose }: Props) {
    const [draft, setDraft] = useState<SubjectPlan>(plan ?? {});
    const set = (patch: SubjectPlan) => setDraft((d) => ({ ...d, ...patch }));
    // true while the finished basement area is our estimate (it then follows above-grade changes)
    const [autoBasement, setAutoBasement] = useState(false);

    const num = (key: NumberKey, label: string, countyValue: number | null, min: number, max: number, extra?: { hint?: string; placeholder?: string }) => (
        <InputNumber
            label={label}
            hint={extra?.hint}
            placeholder={
                extra?.placeholder ??
                (countyValue !== null && countyValue !== undefined
                    ? `County: ${key === "year_built" ? countyValue : countyValue.toLocaleString()}`
                    : "County: not recorded")
            }
            minValue={min}
            maxValue={max}
            formatOptions={{ maximumFractionDigits: 0, useGrouping: key !== "year_built" }}
            value={(draft[key] as number | null | undefined) ?? Number.NaN}
            onChange={(n) => {
                if (key === "finished_basement_sf") setAutoBasement(false);
                set({ [key]: Number.isNaN(n) ? null : n });
            }}
        />
    );

    const choice = (
        key: "style" | "condition" | "basement" | "property_type",
        label: string,
        values: { id: string; label: string }[],
        countyValue: string | null,
        onPick?: (v: string | null) => void,
    ) => (
        <Select
            label={label}
            selectedKey={(draft[key] as string | null | undefined) ?? KEEP}
            onSelectionChange={(k) => {
                const v = k === KEEP || k === null ? null : String(k);
                set({ [key]: v });
                onPick?.(v);
            }}
            items={[{ id: KEEP, label: `Keep county (${countyValue ?? "not recorded"})` }, ...values]}
        >
            {(item) => <Select.Item id={item.id}>{item.label}</Select.Item>}
        </Select>
    );

    // live preview of the planned house's total finished area (above-grade + finished basement)
    const aboveGrade = draft.above_grade_sf ?? county.above_grade_sf ?? 0;
    const basementType = (draft.basement ?? county.basement ?? "").toLowerCase();
    const finishedBasement = draft.finished_basement_sf ?? (basementType === "none" ? 0 : (county.rec_room_sf ?? 0));
    const totalFinished = draft.total_finished_sf ?? (aboveGrade ? aboveGrade + finishedBasement : null);

    /** Picking a basement type fills an editable estimate: above-grade × 76.1% × share of the house covered. */
    const onBasement = (v: string | null) => {
        const share = v ? BASEMENT_SHARE[v.toLowerCase()] : undefined;
        if (share === undefined) {
            setAutoBasement(false);
            return set({ finished_basement_sf: null });
        }
        setAutoBasement(share > 0);
        set({ finished_basement_sf: basementEstimate(aboveGrade, share) });
    };
    useEffect(() => {
        const share = draft.basement ? BASEMENT_SHARE[draft.basement.toLowerCase()] : undefined;
        if (autoBasement && share) set({ finished_basement_sf: basementEstimate(aboveGrade, share) });
    }, [aboveGrade]); // eslint-disable-line react-hooks/exhaustive-deps

    const garageCounty = county.garage_cars ? `${county.garage_cars}-car` : county.garage ? "garage recorded" : "not recorded";

    return (
        <form
            className="flex flex-col gap-6 border-t border-secondary bg-secondary_alt p-5"
            aria-label="Planned house"
            onSubmit={(e) => {
                e.preventDefault();
                onApply(clean(draft));
                onClose();
            }}
        >
            <div className="flex flex-col gap-1">
                <h3 className="text-md font-semibold text-primary">House to sell or build</h3>
                <p className="text-sm text-tertiary">
                    Describe the house you are pricing when it differs from the county record, for example a new 5-bedroom house replacing the current one.
                    Comps are chosen and priced against these values. Leave a field on &ldquo;Keep county&rdquo; or blank to keep the county value. Reports
                    label these as agent input.
                </p>
            </div>

            <Section title="House">
                {choice(
                    "property_type",
                    "Property type",
                    (["DETACHED", "TOWNHOUSE", "CONDO", "DUPLEX"] as const).map((t) => ({ id: t, label: PROPERTY_TYPES[t] ?? t })),
                    PROPERTY_TYPES[county.property_type] ?? county.land_use,
                )}
                {choice(
                    "style",
                    "Style",
                    options.styles.map((x) => ({ id: x, label: x })),
                    county.style,
                )}
                {choice(
                    "condition",
                    "Condition",
                    options.conditions.map((x) => ({ id: x, label: x })),
                    county.condition,
                )}
                {num("year_built", "Year built", county.year_built, 1700, 2100)}
            </Section>

            <Section title="Size">
                {num("beds", "Bedrooms", county.beds, 0, 20)}
                {num("full_baths", "Full baths", county.full_baths, 0, 20)}
                {num("half_baths", "Half baths", county.half_baths, 0, 20)}
                {num("above_grade_sf", "Above-grade sq ft", county.above_grade_sf, 100, 30000)}
            </Section>

            <Section
                title="Basement"
                hint="Finished basement area adds to the total finished sq ft, which the total-finished $/sf method prices. Picking a basement type fills an estimate: a full basement is 76.1% of the above-grade sq ft (partial basements proportionally less). Edit it to the real finished area."
            >
                {choice(
                    "basement",
                    "Basement",
                    options.basements.map((x) => ({ id: x, label: x })),
                    county.basement,
                    onBasement,
                )}
                {num("finished_basement_sf", "Finished basement sq ft", county.rec_room_sf, 0, 15000)}
                {num("total_finished_sf", "Total finished sq ft (override)", null, 100, 30000, {
                    placeholder: totalFinished ? `Calculated: ${totalFinished.toLocaleString()}` : "Calculated",
                    hint: "Leave blank to use above-grade + finished basement.",
                })}
                <div className="flex flex-col justify-end gap-0.5 pb-2">
                    <span className="text-xs font-medium text-quaternary">Total finished</span>
                    <span className="text-lg font-semibold text-primary tabular-nums">{totalFinished ? `${totalFinished.toLocaleString()} sf` : "—"}</span>
                    <span className="text-xs text-tertiary">
                        {draft.total_finished_sf ? "override" : `${aboveGrade.toLocaleString()} above grade + ${finishedBasement.toLocaleString()} basement`}
                    </span>
                </div>
            </Section>

            <Section
                title="Garage"
                hint="Used to match comps with similar garages. A garage's value is not part of $/sf: a Garage line is added under Pricing → Adjustments for you to enter (the workbook's “ADD For Garage/ADU”)."
            >
                <Select
                    label="Garage"
                    selectedKey={draft.garage_cars === null || draft.garage_cars === undefined ? KEEP : String(draft.garage_cars)}
                    onSelectionChange={(k) => set({ garage_cars: k === KEEP || k === null ? null : Number(k) })}
                    items={[
                        { id: KEEP, label: `Keep county (${garageCounty})` },
                        { id: "0", label: "No garage" },
                        { id: "1", label: "1-car garage" },
                        { id: "2", label: "2-car garage" },
                        { id: "3", label: "3-car garage" },
                        { id: "4", label: "4-car garage" },
                    ]}
                >
                    {(item) => <Select.Item id={item.id}>{item.label}</Select.Item>}
                </Select>
            </Section>

            <Input
                label="Note (shown in the report sources)"
                placeholder="e.g. builder plans dated 11/2026"
                value={draft.note ?? ""}
                onChange={(v) => set({ note: v })}
            />
            <div className="flex flex-wrap gap-2">
                <Button type="submit" size="md">
                    Apply to this CMA
                </Button>
                {plan && (
                    <Button
                        size="md"
                        color="secondary"
                        onClick={() => {
                            onApply(null);
                            onClose();
                        }}
                    >
                        Use county record
                    </Button>
                )}
                <Button size="md" color="tertiary" onClick={onClose}>
                    Cancel
                </Button>
            </div>
        </form>
    );
}
