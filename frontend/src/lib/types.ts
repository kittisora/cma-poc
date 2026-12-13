export interface SourceRef {
    dataset: string;
    record_id: string;
    retrieved_at: string | null;
    url: string | null;
    kind: string;
}

export interface Weights {
    distance: number;
    recency: number;
    living_area: number;
    beds: number;
    baths: number;
    lot_size: number;
    age: number;
    style: number;
    condition: number;
    features: number;
}

export type AreaScope = "radius" | "subdivision" | "block";

export interface Criteria {
    /** Where comps may come from: within the radius, or only the subject's subdivision (and block). */
    area_scope: AreaScope;
    max_distance_miles: number;
    lookback_months: number;
    max_results: number;
    min_comps: number;
    allowed_validity: string[];
    min_price: number;
    same_property_type: boolean;
    exclude_multi_parcel: boolean;
    living_area_tolerance_pct: number | null;
    /** Only comps built in this range (null = any year). */
    year_built_min: number | null;
    year_built_max: number | null;
    weights: Weights;
}

export interface FieldMapRow {
    workbook: string;
    status: string;
    source: string;
    note: string;
}

export interface Meta {
    target_zips: string[];
    ai_enabled: boolean;
    ai_model: string;
    ai_provider: "openai" | "anthropic" | null;
    today: string;
    data: {
        last_refresh: null | {
            id: number;
            provider: string;
            zips: string;
            started_at: string;
            finished_at: string;
            counts: Record<string, unknown>;
        };
        parcels: number;
        sales: number;
        latest_sale_date: string | null;
    };
    provider: {
        key: string;
        label: string;
        attribution: string;
        terms_url: string;
        terms_summary: string;
        datasets: { key: string; title: string; url: string }[];
    };
    /** Further public-record sources (e.g. City of Alexandria parcels). */
    extra_sources: SourceInfo[];
    /** Fairfax County ZIP codes loaded (TARGET_ZIPS plus ZIPs loaded from the app). */
    fairfax_zips: string[];
    default_criteria: Criteria;
    subject_options: { styles: string[]; basements: string[]; conditions: string[] };
    validity_options: { default: string[]; optional: string[] };
    field_map: FieldMapRow[];
}

export interface SearchResult {
    pin: string;
    address: string;
    city: string;
    zip: string;
    lat: number | null;
    lon: number | null;
    property_type: string | null;
    land_use: string | null;
    subdivision?: string | null;
    block?: string | null;
    lot?: string | null;
    street?: string | null;
    area?: string | null;
    area_group?: string | null;
    legal_description?: string | null;
    provider?: string | null;
    /** Most significant open permit stage on the parcel, if any. */
    permit_stage?: PermitStage | null;
}

export type PermitStage = "active" | "pending" | "completed" | "stale" | "inactive";

/** A building permit or site (land development) record from Fairfax County PLUS. */
export interface Permit {
    kind: "building" | "site";
    record_id: string;
    pin: string | null;
    type: string | null;
    project: string | null;
    status: string | null;
    stage: PermitStage;
    new_construction: boolean;
    address: string | null;
    zip: string | null;
    submitted: string | null;
    issued: string | null;
    closed: string | null;
    status_date: string | null;
    link: string | null;
    in_latest_source: boolean;
    lat?: number | null;
    lon?: number | null;
    subdivision?: string | null;
    block?: string | null;
    street?: string | null;
    site_address?: string | null;
}

export interface PermitSearch {
    total: number;
    results: Permit[];
    stages: Record<PermitStage, string>;
    summary: {
        by_stage: Partial<Record<PermitStage, number>>;
        by_type: Record<string, number>;
        new_construction: Partial<Record<PermitStage, number>>;
        parcels: number;
    };
}

/** A vacant lot or teardown candidate from the Land Finder (county public records). */
export interface LandParcel {
    pin: string;
    kind: "vacant" | "teardown";
    provider: string;
    jurisdiction: string;
    address: string | null;
    city: string | null;
    zip: string | null;
    lat: number | null;
    lon: number | null;
    subdivision: string | null;
    area: string | null;
    legal_description: string | null;
    land_use: string | null;
    property_type: string | null;
    lot_sf: number | null;
    lot_acres: number | null;
    zoning: string | null;
    density_per_acre: number | null;
    min_lot_sf: number | null;
    potential_homes: number | null;
    buildable: "yes" | "no" | "unknown";
    buildable_note: string | null;
    water: Utility;
    sewer: Utility;
    gas: Utility;
    street: string | null;
    tax_exempt: boolean | null;
    assessed_land: number | null;
    assessed_building: number | null;
    assessed_total: number | null;
    assessed_tax_year: number | null;
    building_share: number | null;
    year_built: number | null;
    house_sf: number | null;
    owner: string | null;
    owner_mailing: string | null;
    owner_elsewhere: boolean | null;
    last_sale_date: string | null;
    last_sale_price: number | null;
    permit_stage: PermitStage | null;
    record_url: string | null;
}

export type Utility = "available" | "connected" | "none" | null;

export interface LandSearch {
    total: number;
    results: LandParcel[];
    timing_ms: number;
    summary: {
        vacant: number;
        teardown: number;
        marked_buildable: number;
        with_sewer: number;
        potential_homes: number;
        with_owner: number;
        open_permits: number;
        no_location: number;
        by_zip: Record<string, number>;
        excluded: Record<string, number>;
    };
}

export interface LandFilter {
    kind: "vacant" | "teardown" | "all";
    zip?: string | null;
    min_lot_sf?: number | null;
    max_lot_sf?: number | null;
    hide_unbuildable: boolean;
    hide_no_sewer: boolean;
    hide_tax_exempt: boolean;
    residential_only: boolean;
    max_building_share: number;
    built_before: number;
}

export interface AreaOption {
    name: string;
    count: number;
    /** For areas: "Fairfax County" or "City of Alexandria". */
    group?: string;
}

export interface SourceInfo {
    key: string;
    label: string;
    attribution: string;
    terms_url: string;
    terms_summary: string;
    datasets: { key: string; title: string; url: string }[];
    last_refresh: null | { finished_at: string | null; zips: string; parcels: number | null };
}

export interface Property {
    pin: string;
    address: string | null;
    city: string | null;
    zip: string | null;
    lat: number | null;
    lon: number | null;
    property_type: string;
    land_use: string | null;
    subdivision: string | null;
    block: string | null;
    area: string | null;
    area_group: string | null;
    provider: string | null;
    /** Full legal description, as on the county (iCare) or city record. */
    legal_description: string | null;
    /** The jurisdiction's own property page (Fairfax iCare / Alexandria real estate). */
    record_url: string | null;
    garage_cars: number | null;
    /** Above-grade + finished basement from county records. */
    county_total_finished_sf: number | null;
    /** Fields replaced by the agent's planned-house description. */
    planned: string[];
    style: string | null;
    year_built: number | null;
    effective_year: number | null;
    year_remodeled: number | null;
    beds: number | null;
    full_baths: number | null;
    half_baths: number | null;
    baths_label: string | null;
    above_grade_sf: number | null;
    rec_room_sf: number | null;
    fireplaces: number | null;
    basement: string | null;
    garage: boolean | null;
    garage_evidence: string | null;
    condition: string | null;
    grade: string | null;
    exterior_wall: string | null;
    lot_sf: number | null;
    lot_acres: number | null;
    dwelling_count: number;
    assessed_total: number | null;
    assessed_tax_year: number | null;
    total_finished_sf: number | null;
    total_finished_source: string | null;
    sources: SourceRef[];
    notes: string[];
}

export interface Sale {
    sale_id: number;
    pin: string;
    sale_date: string;
    price: number | null;
    validity: string | null;
    deed_book: string | null;
    deed_page: string | null;
    deed_ref: string;
    multi_parcel: boolean;
    in_latest_source: boolean;
    retrieved_at: string | null;
}

export interface Factor {
    key: string;
    label: string;
    weight: number;
    score: number | null;
    subject_value: string | null;
    comp_value: string | null;
    detail: string;
}

export interface Comp {
    sale_id: number;
    rank: number;
    score: number;
    selected: boolean;
    address: string;
    pin: string;
    zip: string | null;
    lat: number | null;
    lon: number | null;
    distance_miles: number | null;
    months_before: number;
    sale: Sale;
    property: Property;
    ppsf_above_grade: number | null;
    total_finished_sf: number | null;
    total_finished_source: string | null;
    ppsf_total_finished: number | null;
    factors: Factor[];
    reason: string;
    strengths: string[];
    differences: string[];
    missing: string[];
    warnings: string[];
    /** Permits on the comp's parcel (most recent first). */
    permits: Permit[];
    source: SourceRef;
}

export interface Adjustment {
    label: string;
    amount: number;
    /** Garage/ADU area, shown as "SF" next to the amount (workbook column T). */
    sf?: number | null;
    note?: string | null;
    source?: string;
}

export interface BasisResult {
    basis: "above_grade" | "total_finished";
    label: string;
    available: boolean;
    reason_unavailable: string | null;
    subject_area: number | null;
    subject_area_source: string | null;
    comps: { sale_id: number; label: string; price: number; area: number; ppsf: number }[];
    comps_missing_area: string[];
    n: number;
    ppsf: { mean?: number; median?: number; high?: number; low?: number };
    indicated: { mean?: number; median?: number; high?: number; low?: number };
    estimate: number | null;
    range_low: number | null;
    range_high: number | null;
    base_value: number | null;
    appreciation_amount: number;
    adjustments_total: number;
    lines: string[];
    warnings: string[];
}

export interface Valuation {
    bases: { above_grade: BasisResult; total_finished: BasisResult };
    primary_basis: "above_grade" | "total_finished" | null;
    estimate: number | null;
    range_low: number | null;
    range_high: number | null;
    adjustments: Adjustment[];
    adjustments_total: number;
    appreciation_pct: number;
    point_statistic: "mean" | "median";
    warnings: string[];
}

export interface FunnelStep {
    key: string;
    label: string;
    removed: number;
    remaining: number;
    detail: string | null;
}

export interface Hint {
    change: string;
    eligible: number;
    added: number;
    patch: Partial<Criteria>;
}

export interface Analysis {
    subject: Property;
    subject_label: string;
    valuation_date: string;
    criteria: Criteria;
    plan: SubjectPlan | null;
    subject_permits: Permit[];
    /** Why there is no estimate, and the next step; null when there is an estimate. */
    estimate_blocker: null | {
        kind: "no_public_sales" | "no_house" | "no_area" | "no_comps" | "no_method";
        title: string;
        message: string;
        action: "describe" | "widen" | null;
    };
    /** County values the planned house replaced (field -> county value). */
    county_values: Record<string, string | number | null> | null;
    search: {
        window_start: string;
        pool_count: number;
        scope: AreaScope;
        scope_label: string;
        funnel: FunnelStep[];
        eligible_count: number;
        later_sales_excluded: number;
        limited: boolean;
        insufficient: boolean;
        limit_explanation: string | null;
        hints: Hint[];
    };
    selection_mode: "auto" | "manual";
    selected_sale_ids: number[];
    comps: Comp[];
    valuation: Valuation;
    sale_history: Sale[];
    latest_transfer: Sale | null;
    last_market_sale: Sale | null;
    change_since_last_sale: null | {
        label: string;
        amount: number;
        pct: number;
        last_sale_price: number;
        last_sale_date: string;
    };
    condition_evidence: { recorded: string[]; needs_inspection: string[]; note: string };
    warnings: string[];
    sources: SourceRef[];
    timing_ms: number;
}

export interface CMARequest {
    subject_pin: string;
    valuation_date: string;
    criteria: Criteria;
    selected_sale_ids: number[] | null;
    adjustments: Adjustment[];
    appreciation_pct: number;
    point_statistic: "mean" | "median";
    primary_basis: "auto" | "above_grade" | "total_finished";
    plan: SubjectPlan | null;
}

/** The house being sold or built when it differs from the county record. Blank = keep the county value. */
export interface SubjectPlan {
    property_type?: "DETACHED" | "TOWNHOUSE" | "CONDO" | "DUPLEX" | null;
    beds?: number | null;
    full_baths?: number | null;
    half_baths?: number | null;
    above_grade_sf?: number | null;
    total_finished_sf?: number | null;
    year_built?: number | null;
    style?: string | null;
    condition?: string | null;
    basement?: string | null;
    /** Finished area below grade; adds to total finished sq ft (and so to the price). */
    finished_basement_sf?: number | null;
    /** Garage car spaces; 0 = no garage. */
    garage_cars?: number | null;
    note?: string | null;
}

export interface Branding {
    company: string;
    agent_name: string;
    agent_title: string;
    phone: string;
    email: string;
    website: string;
    license_line: string;
    primary_color: string;
    logo_data_url: string | null;
    footer_note: string;
}

export interface ReportModel {
    title: string;
    prepared_for: string;
    prepared_on: string;
    valuation_date: string;
    branding: Branding;
    subject_rows: [string, string, string][];
    estimate: {
        estimate: string;
        range: string;
        basis: string;
        statistic: string;
        change: Analysis["change_since_last_sale"];
    };
    method_lines: string[];
    other_methods: { label: string; available: boolean; estimate: string | null; reason: string | null }[];
    adjustments: Adjustment[];
    comps: Record<string, string | number>[];
    map_png_b64: string | null;
    narrative: string;
    condition_evidence: Analysis["condition_evidence"];
    limitations: string[];
    sources: (SourceRef & { what: string })[];
    data_note: string;
    terms: { summary: string; url: string };
    disclaimer: string;
    fingerprint: string;
}

export interface ChatMessage {
    role: "user" | "assistant";
    content: string;
    tool_calls?: { tool: string; input: Record<string, unknown>; error: boolean }[];
}

/** A Fairfax County address found live in the county address file (its ZIP may not be loaded yet). */
export interface LookupResult {
    address: string;
    zip: string;
    city: string | null;
    pin: string | null;
    subdivision: string | null;
    jurisdiction: string | null;
    lat: number | null;
    lon: number | null;
    loaded: boolean;
}

export interface CoverageJob {
    state: "idle" | "running" | "succeeded" | "failed";
    zip?: string;
    started_at?: string;
    finished_at?: string | null;
    error?: string | null;
    counts?: { parcels: number | null; sales: number | null; seconds: number | null } | null;
}

export interface Coverage {
    fairfax_zips: string[];
    alexandria_zips: string[];
    job: CoverageJob;
}
