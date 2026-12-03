"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { Download01, SearchLg } from "@untitledui/icons";
import { LoadingIndicator } from "@/components/application/loading-indicator/loading-indicator";
import { Button } from "@/components/base/buttons/button";
import { Select } from "@/components/base/select/select";
import { api } from "@/lib/api";
import { PROPERTY_TYPES } from "@/lib/format";
import type { CoverageJob, LookupResult, SearchResult } from "@/lib/types";
import { Callout } from "./callout";

interface Props {
    onPick: (r: SearchResult) => void;
    shortcut?: boolean;
}

const localText = (r: SearchResult) =>
    [
        r.zip,
        r.area,
        r.subdivision,
        [r.lot && `Lot ${r.lot}`, r.block && `Blk ${r.block}`].filter(Boolean).join(" "),
        PROPERTY_TYPES[r.property_type ?? "OTHER"] ?? r.land_use,
        r.provider === "alexandria_arcgis" ? "City record only (no sales until MLS)" : null,
    ]
        .filter(Boolean)
        .join(" · ");

/**
 * Type any address. Loaded records (the Fairfax County ZIPs and the whole City of Alexandria) come first; an
 * address elsewhere in Fairfax County is found live in the county address file and its ZIP can be loaded on request.
 */
export function AddressBox({ onPick, shortcut = true }: Props) {
    const [text, setText] = useState("");
    const [found, setFound] = useState<{ q: string; local: SearchResult[]; county: LookupResult[] }>({ q: "", local: [], county: [] });
    const [searching, setSearching] = useState(false);
    const [pending, setPending] = useState<LookupResult | null>(null);
    const [job, setJob] = useState<CoverageJob | null>(null);
    const [error, setError] = useState("");
    // the text the box shows for the chosen address (not searched again); `picking` catches the text the
    // combobox fills in right after a choice, which includes the supporting details
    const picked = useRef<string | null>(null);
    const picking = useRef(false);
    const onInput = (v: string) => {
        if (picking.current) {
            picking.current = false;
            picked.current = v.trim();
        }
        setText(v);
    };

    // search as you type: loaded records first, then the live county address file when nothing matches
    useEffect(() => {
        const q = text.trim();
        if (q.length < 3 || q === picked.current) return;
        const ctrl = new AbortController();
        const t = setTimeout(async () => {
            setSearching(true);
            try {
                const local = (await api.search(q, "", ctrl.signal)).results;
                const county = local.length === 0 && q.length >= 4 ? (await api.lookup(q, ctrl.signal)).results.filter((c) => !c.loaded) : [];
                setFound({ q, local, county });
                setError("");
            } catch (e) {
                if ((e as Error).name !== "AbortError") setError((e as Error).message);
            } finally {
                if (!ctrl.signal.aborted) setSearching(false);
            }
        }, 220);
        return () => {
            clearTimeout(t);
            ctrl.abort();
        };
    }, [text]);

    // a ZIP load (started here or by someone else): poll until it finishes
    useEffect(() => {
        api.coverage()
            .then((c) => c.job.state === "running" && setJob(c.job))
            .catch(() => undefined);
    }, []);
    useEffect(() => {
        if (job?.state !== "running") return;
        const t = setInterval(async () => {
            try {
                const c = await api.coverage();
                setJob(c.job);
                if (c.job.state === "succeeded" && pending) {
                    const r = (await api.search(pending.address, pending.zip)).results.find((x) => x.pin === pending.pin) ?? null;
                    if (r) {
                        setPending(null);
                        picked.current = r.address;
                        setText(r.address);
                        onPick(r);
                    }
                }
            } catch {
                /* try again on the next tick */
            }
        }, 4000);
        return () => clearInterval(t);
    }, [job?.state, pending]); // eslint-disable-line react-hooks/exhaustive-deps

    const items = useMemo(
        () => [
            ...found.local.map((r, i) => ({ id: `L|${i}`, label: r.address, supportingText: localText(r) })),
            ...found.county.map((c, i) => ({
                id: `C|${i}`,
                label: c.address,
                supportingText: [`${c.city ?? ""} ${c.zip}`.trim(), c.subdivision, "Fairfax County · ZIP not loaded yet"].filter(Boolean).join(" · "),
            })),
        ],
        [found],
    );

    const q = text.trim();
    const hint =
        error ||
        (q.length < 3 || q === picked.current
            ? "Fairfax County and City of Alexandria addresses. Picking one fills in its area, subdivision, block and street."
            : searching
              ? "Searching…"
              : found.q !== q
                ? ""
                : found.local.length
                  ? `${found.local.length}${found.local.length >= 15 ? "+" : ""} matching address${found.local.length === 1 ? "" : "es"}`
                  : found.county.length
                    ? "Not in the loaded records yet: these Fairfax County addresses can be loaded."
                    : "No matching address in Fairfax County or the City of Alexandria.");

    const loadZip = async (zip: string) => {
        try {
            const j = await api.loadZip(zip);
            setJob(j);
            setError("");
        } catch (e) {
            setError((e as Error).message);
        }
    };

    return (
        <div className="flex flex-col gap-3">
            <Select.ComboBox
                label="Address"
                placeholder="Type any address, e.g. 1007 Oronoco St or 8203 Gleaves Ct"
                icon={SearchLg}
                shortcut={shortcut}
                size="lg"
                items={items}
                inputValue={text}
                onInputChange={onInput}
                defaultFilter={() => true}
                allowsEmptyCollection
                allowsCustomValue
                menuTrigger="input"
                onSelectionChange={(k) => {
                    if (k === null) return;
                    const [kind, idx] = String(k).split("|");
                    if (kind === "L") {
                        const r = found.local[Number(idx)];
                        if (!r) return;
                        picked.current = r.address;
                        picking.current = true;
                        setPending(null);
                        onPick(r);
                    } else {
                        const c = found.county[Number(idx)];
                        if (!c) return;
                        picked.current = c.address;
                        picking.current = true;
                        setPending(c);
                    }
                }}
                hint={hint}
            >
                {(item) => (
                    <Select.Item id={item.id} supportingText={item.supportingText}>
                        {item.label}
                    </Select.Item>
                )}
            </Select.ComboBox>

            {pending && (
                <Callout
                    tone={job?.state === "failed" && job.zip === pending.zip ? "error" : "info"}
                    title={`${pending.address}, ${pending.city ?? ""} ${pending.zip}`}
                    actions={
                        job?.state === "running" ? (
                            <span className="inline-flex items-center gap-2 text-sm text-secondary">
                                <LoadingIndicator type="line-simple" size="sm" />
                                Loading ZIP {job.zip}… this takes a few minutes.
                            </span>
                        ) : (
                            <Button size="sm" iconLeading={Download01} onClick={() => loadZip(pending.zip)}>
                                Load ZIP {pending.zip}
                            </Button>
                        )
                    }
                >
                    {job?.state === "failed" && job.zip === pending.zip
                        ? `Loading ZIP ${pending.zip} failed: ${job.error}. Try again.`
                        : `This Fairfax County address${pending.subdivision ? ` (${pending.subdivision})` : ""} is in ZIP ${pending.zip}, which is not loaded yet. Loading it brings in the county's addresses, houses, sales and permits for that ZIP (a few minutes); it then stays in the daily refresh and the address opens here.`}
                </Callout>
            )}
            {!pending && job?.state === "running" && <p className="text-xs text-tertiary">Loading Fairfax County ZIP {job.zip} in the background…</p>}
        </div>
    );
}
