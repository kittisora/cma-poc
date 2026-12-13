"use client";

import { useEffect } from "react";
import L from "leaflet";
import "leaflet/dist/leaflet.css";
import { CircleMarker, MapContainer, Tooltip, useMap } from "react-leaflet";
import { money } from "@/lib/format";
import type { LandParcel } from "@/lib/types";
import { BasemapLayers } from "./basemap-layers";
import { landColor } from "./land-colors";

function Fit({ points }: { points: [number, number][] }) {
    const map = useMap();
    const key = JSON.stringify(points.slice(0, 400));
    useEffect(() => {
        if (points.length === 1) map.setView(points[0], 17);
        else if (points.length > 1) map.fitBounds(L.latLngBounds(points), { padding: [30, 30], maxZoom: 17 });
    }, [map, key]); // eslint-disable-line react-hooks/exhaustive-deps
    return null;
}

function FlyTo({ target }: { target: LandParcel | null }) {
    const map = useMap();
    useEffect(() => {
        if (target?.lat != null && target.lon != null) map.setView([target.lat, target.lon], Math.max(map.getZoom(), 17));
    }, [map, target]);
    return null;
}

export default function LandMap({
    parcels,
    selected,
    onSelect,
}: {
    parcels: LandParcel[];
    selected: LandParcel | null;
    onSelect?: (p: LandParcel) => void;
}) {
    const located = parcels.filter((p) => p.lat != null && p.lon != null);
    const points = located.map((p) => [p.lat!, p.lon!] as [number, number]);
    return (
        <div className="isolate h-[30rem] overflow-hidden rounded-xl shadow-xs ring-1 ring-secondary" role="region" aria-label="Map of lots">
            <MapContainer center={[38.77, -77.08]} zoom={12} scrollWheelZoom={false} style={{ height: "100%" }}>
                <BasemapLayers />
                <Fit points={points} />
                <FlyTo target={selected} />
                {located.map((p) => {
                    const isSel = selected?.pin === p.pin;
                    return (
                        <CircleMarker
                            key={p.pin}
                            center={[p.lat!, p.lon!]}
                            radius={isSel ? 11 : Math.min(12, 5 + (p.potential_homes ?? 1))}
                            pathOptions={{ color: isSel ? "#111827" : "#fff", weight: isSel ? 3 : 1.5, fillColor: landColor(p), fillOpacity: 0.9 }}
                            eventHandlers={{ click: () => onSelect?.(p) }}
                        >
                            <Tooltip>
                                <strong>{p.address ?? p.legal_description ?? p.pin}</strong>
                                <div>
                                    {p.kind === "teardown" ? `Teardown candidate · built ${p.year_built ?? "?"}` : "Vacant lot"}
                                    {p.lot_sf ? ` · ${p.lot_sf.toLocaleString()} sf` : ""}
                                </div>
                                <div>{p.zoning}</div>
                                {p.potential_homes ? <div>Up to {p.potential_homes} house{p.potential_homes === 1 ? "" : "s"} by lot size</div> : null}
                                {p.assessed_total ? <div>Assessed {money(p.assessed_total)}</div> : null}
                            </Tooltip>
                        </CircleMarker>
                    );
                })}
            </MapContainer>
        </div>
    );
}
