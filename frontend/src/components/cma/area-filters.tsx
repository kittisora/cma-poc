"use client";

import { useEffect, useState } from "react";
import { Building07, Grid01, MarkerPin02 } from "@untitledui/icons";
import type { Selection } from "react-aria-components";
import { MultiSelect } from "@/components/base/select/multi-select";
import { Select } from "@/components/base/select/select";
import { type AreaFilter, api } from "@/lib/api";
import type { AreaOption } from "@/lib/types";

const ANY = "__any";

const optionItems = (opts: AreaOption[]) =>
    opts.map((o) => ({
        id: o.name,
        label: o.name,
        supportingText: `${o.group ? `${o.group} · ` : ""}${o.count.toLocaleString()} address${o.count === 1 ? "" : "es"}`,
    }));

interface Props {
    value: AreaFilter;
    onChange: (v: AreaFilter) => void;
    /** Changing this remounts the boxes, clearing any half-typed text (used by "Clear filters"). */
    resetKey?: number;
    shortcut?: boolean;
}

/**
 * Area → Subdivision → Block → Streets. Each narrows the next. Areas are Census places in Fairfax County
 * (Fort Hunt, Mount Vernon, ...) and the City of Alexandria's small areas (Old Town, Potomac West, ...).
 * Several streets can be picked at once.
 */
export function AreaFilters({ value, onChange, resetKey = 0, shortcut = true }: Props) {
    const { area = null, subdivision = null, block = null, streets = [] } = value;
    const [options, setOptions] = useState<{ areas: AreaOption[]; subdivisions: AreaOption[]; blocks: AreaOption[]; streets: AreaOption[] }>({
        areas: [],
        subdivisions: [],
        blocks: [],
        streets: [],
    });
    const [error, setError] = useState("");

    useEffect(() => {
        const ctrl = new AbortController();
        api.areas({ area, subdivision, block }, ctrl.signal)
            .then((o) => {
                setOptions({ ...o, areas: o.areas ?? [] });
                setError("");
            })
            .catch((e: Error) => {
                if (e.name !== "AbortError") setError(`Could not load search filters: ${e.message}`);
            });
        return () => ctrl.abort();
    }, [area, subdivision, block]);

    const noSubdivisions = !!area && options.subdivisions.length === 0;
    const blockDisabled = !subdivision || options.blocks.length === 0;
    const streetItems = optionItems(options.streets);
    const selected: Selection = new Set(streets);

    return (
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-[minmax(0,1.1fr)_minmax(0,1.1fr)_minmax(0,0.6fr)_minmax(0,1fr)]">
            <Select.ComboBox
                key={`area-${resetKey}`}
                label="Area"
                placeholder="e.g. Fort Hunt, Old Town"
                icon={MarkerPin02}
                shortcut={shortcut}
                items={optionItems(options.areas)}
                selectedKey={area}
                onSelectionChange={(k) => onChange({ area: k === null ? null : String(k), subdivision: null, block: null, streets: [] })}
                menuTrigger="focus"
                hint={error || undefined}
            >
                {(item) => (
                    <Select.Item id={item.id} supportingText={item.supportingText}>
                        {item.label}
                    </Select.Item>
                )}
            </Select.ComboBox>
            <Select.ComboBox
                key={`sub-${resetKey}-${area}`}
                label="Subdivision"
                placeholder={noSubdivisions ? "None recorded in this area" : "Type to search subdivisions"}
                icon={Building07}
                shortcut={false}
                isDisabled={noSubdivisions}
                items={optionItems(options.subdivisions)}
                selectedKey={subdivision}
                onSelectionChange={(k) => onChange({ area, subdivision: k === null ? null : String(k), block: null, streets: [] })}
                menuTrigger="focus"
            >
                {(item) => (
                    <Select.Item id={item.id} supportingText={item.supportingText}>
                        {item.label}
                    </Select.Item>
                )}
            </Select.ComboBox>
            <Select
                key={`blk-${resetKey}-${area}-${subdivision}`}
                label="Block"
                placeholder={!subdivision ? "Choose a subdivision first" : blockDisabled ? "No blocks recorded" : "Any block"}
                icon={Grid01}
                isDisabled={blockDisabled}
                selectedKey={block ?? ANY}
                onSelectionChange={(k) => onChange({ area, subdivision, block: k === null || k === ANY ? null : String(k), streets: [] })}
                items={[{ id: ANY, label: "Any block" }, ...optionItems(options.blocks)]}
            >
                {(item) => (
                    <Select.Item id={item.id} supportingText={item.supportingText}>
                        {item.label}
                    </Select.Item>
                )}
            </Select>
            <MultiSelect
                key={`st-${resetKey}-${area}-${subdivision}-${block}`}
                label="Streets"
                placeholder={area || subdivision ? "All streets" : "Choose one or more streets"}
                items={streetItems}
                selectedKeys={selected}
                onSelectionChange={(keys) =>
                    onChange({ area, subdivision, block, streets: keys === "all" ? streetItems.map((s) => s.id) : [...keys].map(String) })
                }
                onReset={() => onChange({ area, subdivision, block, streets: [] })}
                onSelectAll={() => onChange({ area, subdivision, block, streets: streetItems.map((s) => s.id) })}
                selectedCountFormatter={(n) => (n === 1 ? streets[0] : `${n} streets`)}
                emptyStateTitle="No streets found"
            >
                {(item) => (
                    <MultiSelect.Item id={item.id} supportingText={item.supportingText} selectionIndicator="checkbox" selectionIndicatorAlign="left">
                        {item.label}
                    </MultiSelect.Item>
                )}
            </MultiSelect>
        </div>
    );
}

export const hasAreaFilter = (f: AreaFilter) => !!(f.area || f.subdivision || f.block || (f.streets && f.streets.length));
