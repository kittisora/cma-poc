"use client";

import { useEffect, useMemo, useState } from "react";
import { BarChartSquare02, Download01, LinkExternal01, XClose } from "@untitledui/icons";
import dynamic from "next/dynamic";
import { useRouter } from "next/navigation";
import { LoadingIndicator } from "@/components/application/loading-indicator/loading-indicator";
import { Badge } from "@/components/base/badges/badges";
import { ButtonGroup, ButtonGroupItem } from "@/components/base/button-group/button-group";
import { Button } from "@/components/base/buttons/button";
import { InputNumber } from "@/components/base/input/input-number";
import { Select } from "@/components/base/select/select";
import { Toggle } from "@/components/base/toggle/toggle";
import { type AreaFilter, api } from "@/lib/api";
import { money } from "@/lib/format";
import type { LandFilter, LandParcel, LandSearch, Utility } from "@/lib/types";
import { useCma } from "@/providers/cma-provider";
import { AreaFilters, hasAreaFilter } from "./area-filters";
import { Callout } from "./callout";
import { LAND_HEX } from "./land-colors";
import { PageHeader } from "./page-header";
import { STAGE_LABEL } from "./permit-badge";

const LandMap = dynamic(() => import("./land-map"), {
    ssr: false,
    loading: () => <div className="h-[30rem] animate-pulse rounded-xl bg-secondary" aria-hidden="true" />,
});

const TABLE_LIMIT = 500;
const ALL_ZIPS = "__all";
const NO_AREA: AreaFilter = { area: null, subdivision: null, block: null, streets: [] };
const DEFAULTS: LandFilter = {
    kind: "vacant",
    zip: null,
    min_lot_sf: null,
    max_lot_sf: null,
    hide_unbuildable: true,
    hide_no_sewer: true,
    hide_tax_exempt: true,
    residential_only: true,
    max_building_share: 0.3,
    built_before: 1965,
};

const KIND_LABEL = { vacant: "Vacant lots", teardown: "Teardown candidates", all: "Both" } as const;

const UTIL_LABEL: Record<NonNullable<Utility>, string> = { available: "available", connected: "connected", none: "not available" };

const lotText = (p: LandParcel) =>
    p.lot_sf ? `${p.lot_sf.toLocaleString()} sf${p.lot_acres ? ` · ${p.lot_acres.toFixed(2)} ac` : ""}` : p.lot_acres ? `${p.lot_acres.toFixed(2)} ac` : "—";

const placeName = (p: LandParcel) => p.address ?? p.legal_description ?? `Parcel ${p.pin}`;

function Stat({ label, value, hint }: { label: string; value: number | string; hint?: string }) {
    return (
        <div className="flex flex-col gap-1 rounded-xl bg-primary px-4 py-4 shadow-xs ring-1 ring-secondary">
            <dt className="text-sm font-medium text-tertiary">{label}</dt>
            <dd className="text-display-xs font-semibold text-primary tabular-nums">{value}</dd>
            {hint && <dd className="text-xs text-quaternary">{hint}</dd>}
        </div>
    );
}

function BuildableBadge({ p }: { p: LandParcel }) {
    if (p.kind === "teardown") return <Badge type="pill-color" color="warning" size="sm">Teardown</Badge>;
    if (p.buildable === "yes") return <Badge type="pill-color" color="success" size="sm">Buildable</Badge>;
    if (p.buildable === "no") return <Badge type="pill-color" color="error" size="sm">Not buildable</Badge>;
    return <Badge type="pill-color" color="gray" size="sm">Not rated</Badge>;
}

function csvCell(v: unknown) {
    const s = v === null || v === undefined ? "" : String(v);
    return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}

function downloadCsv(rows: LandParcel[]) {
    const cols: [string, (p: LandParcel) => unknown][] = [
        ["Type", (p) => (p.kind === "teardown" ? "Teardown candidate" : "Vacant lot")],
        ["Address", (p) => p.address],
        ["City", (p) => p.city],
        ["ZIP", (p) => p.zip],
        ["Jurisdiction", (p) => p.jurisdiction],
        ["Parcel", (p) => p.pin],
        ["Legal description", (p) => p.legal_description],
        ["Area", (p) => p.area],
        ["Subdivision", (p) => p.subdivision],
        ["Lot sf", (p) => p.lot_sf],
        ["Acres", (p) => p.lot_acres],
        ["Zoning", (p) => p.zoning],
        ["Houses by lot size", (p) => p.potential_homes],
        ["Buildable (county)", (p) => (p.kind === "teardown" ? "existing house" : p.buildable)],
        ["County note", (p) => p.buildable_note],
        ["Water", (p) => p.water],
        ["Sewer", (p) => p.sewer],
        ["Street", (p) => p.street],
        ["Assessed land", (p) => p.assessed_land],
        ["Assessed building", (p) => p.assessed_building],
        ["Assessed total", (p) => p.assessed_total],
        ["Tax year", (p) => p.assessed_tax_year],
        ["Year built", (p) => p.year_built],
        ["House sf", (p) => p.house_sf],
        ["Owner", (p) => p.owner],
        ["Owner mailing address", (p) => p.owner_mailing],
        ["Last sale date", (p) => p.last_sale_date],
        ["Last sale price", (p) => p.last_sale_price],
        ["Open permit", (p) => (p.permit_stage ? STAGE_LABEL[p.permit_stage] : "")],
        ["County record", (p) => p.record_url],
        ["Latitude", (p) => p.lat],
        ["Longitude", (p) => p.lon],
    ];
    const text = [cols.map(([h]) => h).join(","), ...rows.map((p) => cols.map(([, f]) => csvCell(f(p))).join(","))].join("\n");
    const url = URL.createObjectURL(new Blob([text], { type: "text/csv;charset=utf-8" }));
    const a = Object.assign(document.createElement("a"), { href: url, download: `land-finder-${new Date().toISOString().slice(0, 10)}.csv` });
    a.click();
    URL.revokeObjectURL(url);
}

/** Lots that can be built on, from county records: vacant buildable lots and teardown / rebuild candidates. */
export function LandView() {
    const router = useRouter();
    const cma = useCma();
    const [area, setArea] = useState<AreaFilter>(NO_AREA);
    const [resetKey, setResetKey] = useState(0);
    const [f, setF] = useState<LandFilter>(DEFAULTS);
    const [zips, setZips] = useState<string[]>([]);
    const [data, setData] = useState<LandSearch | null>(null);
    const [loading, setLoading] = useState(false);
    const [error, setError] = useState("");
    const [selected, setSelected] = useState<LandParcel | null>(null);

    const set = (patch: Partial<LandFilter>) => setF((x) => ({ ...x, ...patch }));

    useEffect(() => {
        api.coverage()
            .then((c) => setZips([...new Set([...c.fairfax_zips, ...c.alexandria_zips])].sort()))
            .catch(() => setZips([]));
    }, []);

    const key = JSON.stringify([area, f]);
    useEffect(() => {
        const ctrl = new AbortController();
        setLoading(true);
        api.land({ ...area, ...f }, ctrl.signal)
            .then((d) => {
                setData(d);
                setError("");
                setSelected(null);
            })
            .catch((e: Error) => {
                if (e.name !== "AbortError") setError(e.message);
            })
            .finally(() => {
                if (!ctrl.signal.aborted) setLoading(false);
            });
        return () => ctrl.abort();
    }, [key]); // eslint-disable-line react-hooks/exhaustive-deps

    const rows = useMemo(() => data?.results.slice(0, TABLE_LIMIT) ?? [], [data]);
    const s = data?.summary;
    const showVacant = f.kind !== "teardown";
    const showTeardown = f.kind !== "vacant";

    const valueNewHouse = (p: LandParcel) => {
        cma.chooseSubject({
            pin: p.pin,
            address: placeName(p),
            city: p.city ?? "",
            zip: p.zip ?? "",
            lat: p.lat,
            lon: p.lon,
            property_type: p.property_type,
            land_use: p.land_use,
            subdivision: p.subdivision,
            area: p.area,
            legal_description: p.legal_description,
            provider: p.provider,
            permit_stage: p.permit_stage,
        });
        const year = Number((cma.meta?.today ?? new Date().toISOString()).slice(0, 4));
        cma.setPlan({ property_type: "DETACHED", year_built: year, note: "New house on this lot (from Land finder)" });
        router.push("/");
    };

    const excluded = Object.entries(s?.excluded ?? {});

    return (
        <div className="flex flex-col gap-6">
            <PageHeader
                title="Land finder"
                description="Lots you could build on, from Fairfax County and City of Alexandria public records: vacant lots the county rates as buildable, and teardown candidates (older houses on larger lots where the land holds most of the value). Public records don't show what is for sale; contact the owner or check the MLS."
            />

            <section aria-label="Filters" className="flex flex-col gap-4 rounded-xl bg-primary p-4 shadow-xs ring-1 ring-secondary md:p-5">
                <div className="flex flex-wrap items-end gap-x-6 gap-y-3">
                    <div className="flex flex-col gap-1.5">
                        <span id="kind-label" className="text-sm font-medium text-secondary">
                            Show
                        </span>
                        <ButtonGroup
                            aria-labelledby="kind-label"
                            size="sm"
                            disallowEmptySelection
                            selectedKeys={new Set([f.kind])}
                            onSelectionChange={(keys) => {
                                const k = [...keys][0];
                                if (k) set({ kind: k as LandFilter["kind"] });
                            }}
                        >
                            {(["vacant", "teardown", "all"] as const).map((k) => (
                                <ButtonGroupItem key={k} id={k}>
                                    {KIND_LABEL[k]}
                                </ButtonGroupItem>
                            ))}
                        </ButtonGroup>
                    </div>
                    <Select
                        label="ZIP"
                        className="w-40"
                        selectedKey={f.zip ?? ALL_ZIPS}
                        onSelectionChange={(k) => set({ zip: k === ALL_ZIPS || !k ? null : String(k) })}
                        items={[{ id: ALL_ZIPS, label: "All loaded ZIPs" }, ...zips.map((z) => ({ id: z, label: z }))]}
                    >
                        {(item) => <Select.Item id={item.id}>{item.label}</Select.Item>}
                    </Select>
                    <div className="flex flex-col gap-1.5">
                        <span id="lot-label" className="text-sm font-medium text-secondary">
                            Lot size (sq ft)
                        </span>
                        <div className="flex items-center gap-2" role="group" aria-labelledby="lot-label">
                            <InputNumber
                                aria-label="Minimum lot size, square feet"
                                size="sm"
                                className="w-32"
                                placeholder="Min"
                                minValue={0}
                                value={f.min_lot_sf ?? Number.NaN}
                                onChange={(n) => set({ min_lot_sf: Number.isNaN(n) || !n ? null : n })}
                            />
                            <span className="text-sm text-tertiary">to</span>
                            <InputNumber
                                aria-label="Maximum lot size, square feet"
                                size="sm"
                                className="w-32"
                                placeholder="Max"
                                minValue={0}
                                value={f.max_lot_sf ?? Number.NaN}
                                onChange={(n) => set({ max_lot_sf: Number.isNaN(n) || !n ? null : n })}
                            />
                        </div>
                    </div>
                    {showTeardown && (
                        <>
                            <div className="flex flex-col gap-1.5">
                                <span id="share-label" className="text-sm font-medium text-secondary">
                                    House under (% of value)
                                </span>
                                <InputNumber
                                    aria-labelledby="share-label"
                                    size="sm"
                                    className="w-28"
                                    minValue={5}
                                    maxValue={90}
                                    value={Math.round(f.max_building_share * 100)}
                                    onChange={(n) => !Number.isNaN(n) && n >= 5 && n <= 90 && set({ max_building_share: n / 100 })}
                                />
                            </div>
                            <div className="flex flex-col gap-1.5">
                                <span id="before-label" className="text-sm font-medium text-secondary">
                                    Built before
                                </span>
                                <InputNumber
                                    aria-labelledby="before-label"
                                    size="sm"
                                    className="w-28"
                                    minValue={1800}
                                    maxValue={2100}
                                    formatOptions={{ useGrouping: false }}
                                    value={f.built_before}
                                    onChange={(n) => !Number.isNaN(n) && n >= 1800 && n <= 2100 && set({ built_before: n })}
                                />
                            </div>
                        </>
                    )}
                </div>
                <AreaFilters value={area} onChange={setArea} resetKey={resetKey} shortcut={false} />
                <div className="flex flex-wrap items-end gap-x-6 gap-y-3">
                    {showVacant && (
                        <>
                            <Toggle
                                label="Hide lots the county rates not buildable"
                                hint="Flood plain, steep, no access, unusable"
                                isSelected={f.hide_unbuildable}
                                onChange={(v) => set({ hide_unbuildable: v })}
                            />
                            <Toggle label="Hide tax-exempt land" hint="Public, school, church, HOA land" isSelected={f.hide_tax_exempt} onChange={(v) => set({ hide_tax_exempt: v })} />
                            <Toggle label="Residential zoning only" isSelected={f.residential_only} onChange={(v) => set({ residential_only: v })} />
                        </>
                    )}
                    <Toggle label="Hide lots without public sewer" hint="Where the county records it" isSelected={f.hide_no_sewer} onChange={(v) => set({ hide_no_sewer: v })} />
                    {(hasAreaFilter(area) || JSON.stringify(f) !== JSON.stringify(DEFAULTS)) && (
                        <Button
                            size="sm"
                            color="secondary"
                            iconLeading={XClose}
                            onClick={() => {
                                setArea(NO_AREA);
                                setF(DEFAULTS);
                                setResetKey((k) => k + 1);
                            }}
                        >
                            Reset filters
                        </Button>
                    )}
                </div>
            </section>

            {error && (
                <Callout tone="error" title="Could not load lots" role="alert">
                    {error}
                </Callout>
            )}

            {data && s && (
                <>
                    <dl className="grid grid-cols-2 gap-4 md:grid-cols-4">
                        <Stat
                            label="Lots found"
                            value={data.total.toLocaleString()}
                            hint={[s.vacant && `${s.vacant} vacant`, s.teardown && `${s.teardown} teardown`].filter(Boolean).join(" · ") || undefined}
                        />
                        <Stat
                            label="Rated buildable by the county"
                            value={showVacant ? s.marked_buildable.toLocaleString() : "—"}
                            hint={showVacant ? "Fairfax County vacant lots" : "Teardowns already hold a house"}
                        />
                        <Stat label="Houses by lot size" value={s.potential_homes.toLocaleString()} hint="Rough ceiling at the zone's minimum lot" />
                        <Stat
                            label="Owner on record"
                            value={s.with_owner.toLocaleString()}
                            hint={s.open_permits ? `${s.open_permits} already have an open permit` : "City of Alexandria lots"}
                        />
                    </dl>

                    <div className="flex flex-col gap-2">
                        <LandMap parcels={data.results} selected={selected} onSelect={setSelected} />
                        <ul className="flex flex-wrap gap-x-5 gap-y-1 text-xs text-tertiary" aria-label="Map legend">
                            {[
                                [LAND_HEX.vacant, "Vacant, rated buildable"],
                                [LAND_HEX.unrated, "Vacant, not rated (Alexandria / unrated)"],
                                [LAND_HEX.teardown, "Teardown candidate"],
                            ].map(([c, l]) => (
                                <li key={l} className="flex items-center gap-1.5">
                                    <span className="size-2.5 rounded-full" style={{ background: c }} aria-hidden="true" />
                                    {l}
                                </li>
                            ))}
                            <li>Bigger dot = more houses by lot size</li>
                            {s.no_location > 0 && <li>{s.no_location} lots have no map location and are in the list only</li>}
                        </ul>
                    </div>

                    <section
                        aria-labelledby="land-table-heading"
                        className="flex flex-col gap-3 rounded-xl bg-primary p-4 shadow-xs ring-1 ring-secondary md:p-5"
                    >
                        <div className="flex flex-wrap items-center gap-2">
                            <h2 id="land-table-heading" className="flex-1 text-md font-semibold text-primary">
                                {data.total.toLocaleString()} {f.kind === "all" ? "lots" : KIND_LABEL[f.kind].toLowerCase()}
                                {f.zip ? ` · ${f.zip}` : ""}
                            </h2>
                            {loading && <LoadingIndicator type="line-simple" size="sm" />}
                            <Button size="sm" color="secondary" iconLeading={Download01} isDisabled={!data.total} onClick={() => downloadCsv(data.results)}>
                                Download CSV
                            </Button>
                        </div>
                        {Object.keys(s.by_zip).length > 1 && (
                            <p className="text-xs text-tertiary">
                                {Object.entries(s.by_zip)
                                    .map(([z, n]) => `${z} ${n}`)
                                    .join(" · ")}
                            </p>
                        )}
                        {data.total === 0 ? (
                            <p className="text-sm text-tertiary">No lots match these filters.</p>
                        ) : (
                            <div className="overflow-x-auto rounded-lg ring-1 ring-secondary">
                                <table className="w-full min-w-[68rem] text-sm">
                                    <caption className="sr-only">Lots</caption>
                                    <thead className="bg-secondary text-xs text-tertiary">
                                        <tr>
                                            {["Address", "Status", "Lot", "Zoning", "Assessed", "Owner / last sale", ""].map((h, i) => (
                                                <th key={i} scope="col" className="px-3 py-2 text-left font-medium whitespace-nowrap">
                                                    {h}
                                                </th>
                                            ))}
                                        </tr>
                                    </thead>
                                    <tbody className="divide-y divide-secondary">
                                        {rows.map((p) => (
                                            <tr
                                                key={p.pin}
                                                className={`cursor-pointer align-top hover:bg-primary_hover ${selected?.pin === p.pin ? "bg-brand-primary_alt" : ""}`}
                                                onClick={() => setSelected(p)}
                                            >
                                                <th scope="row" className="px-3 py-2 text-left font-medium text-primary">
                                                    {placeName(p)}
                                                    <span className="block text-xs font-normal text-quaternary">
                                                        {[p.area, p.subdivision, p.zip].filter(Boolean).join(" · ")}
                                                    </span>
                                                    <span className="block text-xs font-normal text-quaternary">
                                                        {p.jurisdiction} · {p.pin}
                                                    </span>
                                                </th>
                                                <td className="px-3 py-2 text-secondary">
                                                    <BuildableBadge p={p} />
                                                    {p.kind === "teardown" ? (
                                                        <span className="mt-1 block text-xs text-tertiary">
                                                            Built {p.year_built ?? "?"}
                                                            {p.house_sf ? ` · ${p.house_sf.toLocaleString()} sf house` : ""}
                                                        </span>
                                                    ) : (
                                                        p.buildable_note && <span className="mt-1 block text-xs text-tertiary">{p.buildable_note}</span>
                                                    )}
                                                    {(p.water || p.sewer) && (
                                                        <span className="block text-xs text-quaternary">
                                                            Water {p.water ? UTIL_LABEL[p.water] : "—"} · sewer {p.sewer ? UTIL_LABEL[p.sewer] : "—"}
                                                            {p.street ? ` · ${p.street.toLowerCase()} street` : ""}
                                                        </span>
                                                    )}
                                                    {p.permit_stage && (p.permit_stage === "active" || p.permit_stage === "pending") && (
                                                        <span className="block text-xs text-warning-primary">Permit {STAGE_LABEL[p.permit_stage].toLowerCase()}</span>
                                                    )}
                                                </td>
                                                <td className="px-3 py-2 whitespace-nowrap text-secondary tabular-nums">{lotText(p)}</td>
                                                <td className="px-3 py-2 text-secondary">
                                                    {p.zoning ?? "—"}
                                                    {p.potential_homes ? (
                                                        <span className="block text-xs text-tertiary">
                                                            Up to {p.potential_homes} house{p.potential_homes === 1 ? "" : "s"}
                                                            {p.min_lot_sf ? ` (${p.min_lot_sf.toLocaleString()} sf lots)` : ""}
                                                        </span>
                                                    ) : null}
                                                </td>
                                                <td className="px-3 py-2 whitespace-nowrap text-secondary tabular-nums">
                                                    {p.assessed_total ? money(p.assessed_total) : "—"}
                                                    {p.kind === "teardown" && p.building_share != null && (
                                                        <span className="block text-xs text-tertiary">
                                                            Land {money(p.assessed_land)} · house {Math.round(p.building_share * 100)}%
                                                        </span>
                                                    )}
                                                    {p.assessed_tax_year && <span className="block text-xs text-quaternary">{p.assessed_tax_year}</span>}
                                                </td>
                                                <td className="px-3 py-2 text-secondary">
                                                    {p.owner ? (
                                                        <>
                                                            {p.owner}
                                                            {p.owner_mailing && <span className="block text-xs text-tertiary">{p.owner_mailing}</span>}
                                                            {p.owner_elsewhere && <span className="block text-xs text-warning-primary">Owner mails elsewhere</span>}
                                                        </>
                                                    ) : (
                                                        <span className="text-xs text-tertiary">Owner on county record</span>
                                                    )}
                                                    {p.last_sale_date && (
                                                        <span className="block text-xs text-quaternary">
                                                            Last sale {p.last_sale_date}
                                                            {p.last_sale_price ? ` · ${money(p.last_sale_price)}` : ""}
                                                        </span>
                                                    )}
                                                </td>
                                                <td className="px-3 py-2">
                                                    <div className="flex flex-col items-start gap-1.5">
                                                        {p.record_url && (
                                                            <a
                                                                href={p.record_url}
                                                                target="_blank"
                                                                rel="noreferrer"
                                                                onClick={(e) => e.stopPropagation()}
                                                                className="inline-flex items-center gap-1 text-xs font-semibold whitespace-nowrap text-brand-secondary hover:underline"
                                                            >
                                                                County record <LinkExternal01 className="size-3" aria-hidden="true" />
                                                            </a>
                                                        )}
                                                        {p.lat != null ? (
                                                            <Button
                                                                size="sm"
                                                                color="link-color"
                                                                iconLeading={BarChartSquare02}
                                                                onClick={() => valueNewHouse(p)}
                                                            >
                                                                Value a new house
                                                            </Button>
                                                        ) : (
                                                            <span className="text-xs text-quaternary">No map location, so no comps</span>
                                                        )}
                                                    </div>
                                                </td>
                                            </tr>
                                        ))}
                                    </tbody>
                                </table>
                            </div>
                        )}
                        {data.total > TABLE_LIMIT && (
                            <p className="text-xs text-tertiary">
                                Showing the first {TABLE_LIMIT} of {data.total.toLocaleString()}; the map and the CSV have all of them.
                            </p>
                        )}
                        {excluded.length > 0 && (
                            <p className="text-xs text-tertiary">
                                Hidden by the filters: {excluded.map(([k, n]) => `${n} ${k}`).join(" · ")}.
                            </p>
                        )}
                        <p className="text-xs text-quaternary">
                            Sources: Fairfax County Tax Administration parcel records (buildable rating, utilities, zoning, assessed values) and the City of
                            Alexandria real estate records (land use, zoning, owner). &ldquo;Houses by lot size&rdquo; divides the lot by the zone&rsquo;s
                            minimum lot for one house (R-1 36,000 sf, R-2 18,000, R-3 10,500, R-4 8,400; Alexandria R-8 8,000 and so on). It is a rough
                            ceiling before frontage, setbacks, slopes and subdivision approval, and isn&rsquo;t given for planned (PDH), cluster or
                            townhouse zones. Teardown candidates are detached houses built before {f.built_before} whose building is assessed at under{" "}
                            {Math.round(f.max_building_share * 100)}% of the total, on lots of {f.min_lot_sf ? f.min_lot_sf.toLocaleString() : "10,000"} sf
                            or more. Fairfax owner names are on the county record (link).
                        </p>
                    </section>
                </>
            )}
            {!data && !error && (
                <div className="flex justify-center py-16">
                    <LoadingIndicator type="line-spinner" size="md" label="Finding lots…" />
                </div>
            )}
        </div>
    );
}
