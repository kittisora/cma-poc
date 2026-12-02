"""Which workbook fields the county data supplies, which need another source, and
which need agent input. Shown in the app (Data & sources) and in docs/DATA_VERIFICATION.md."""

FIELD_MAP = [
    {"workbook": "ADDRESS", "status": "county", "source": "MAR ADDRESS_1 / ZIP / PARCEL_PIN",
     "note": "Authoritative site address and parcel ID; joins to tax tables by exact PARID."},
    {"workbook": "LOT SIZE / LOT AREA (sf)", "status": "county", "source": "Land SF / ACRES (sum of land lines)",
     "note": "Area only; lot dimensions (e.g. '18 x 94 ft') are not published."},
    {"workbook": "AGE (year built)", "status": "county", "source": "Dwelling YRBLT, EFFYR, YRREMOD", "note": ""},
    {"workbook": "STYLE", "status": "county", "source": "Dwelling STYLE_DESC",
     "note": "County styles are story-based ('2 Story', 'Split Level'); architectural styles such as Colonial or "
             "Federal are listing data."},
    {"workbook": "BEDS", "status": "county", "source": "Dwelling RMBED (+ USER10 basement bedrooms/dens)",
     "note": "Missing on about 2% of dwellings in 22308/22309."},
    {"workbook": "BATHS", "status": "county", "source": "Dwelling FIXBATH / FIXHALF", "note": ""},
    {"workbook": "FIREPLACE", "status": "county", "source": "Dwelling WBFP_PF", "note": ""},
    {"workbook": "BASEMENT", "status": "county", "source": "Dwelling BSMT_DESC, USER9_DESC, RECROMAREA",
     "note": "Basement type and finished (rec room) area. Planned houses: a full basement is estimated at 76.1% of "
             "above-grade area (editable)."},
    {"workbook": "ASSESSOR ABOVE GRADE SQFT", "status": "county", "source": "Dwelling SFLA",
     "note": "County data dictionary: 'Above grade living area total sq ft'."},
    {"workbook": "LISTING TOTAL SQFT (total finished)", "status": "partial",
     "source": "Listing / agent input; otherwise SFLA + RECROMAREA",
     "note": "Without a listing figure, total finished = county above-grade + finished basement (rec room) area, "
             "for the subject and comps alike. A listing figure, when entered, replaces it."},
    {"workbook": "EXTERIOR", "status": "county", "source": "Dwelling EXTWALL_DESC", "note": ""},
    {"workbook": "GARAGE", "status": "partial", "source": "Dwelling Additions (attached garage, carport), BSMTCAR",
     "note": "Car spaces from attached-garage area (~250 sf a car) or basement-garage cars. Detached garages, ADUs "
             "and off-street parking are not in the published tables — agent input."},
    {"workbook": "CONDITION", "status": "partial", "source": "Dwelling CDU_DESC, GRADE_DESC",
     "note": "Mass-appraisal ratings, not an inspection. Listing condition ('Excellent', 'Newly Built') is agent "
             "input."},
    {"workbook": "IMPROVEMENTS", "status": "agent_or_mls", "source": "Listing remarks / agent input",
     "note": "Only the remodel year is recorded by the county."},
    {"workbook": "LIST PRICE", "status": "agent_or_mls", "source": "MLS", "note": "Not a public-record field."},
    {"workbook": "SOLD PRICE", "status": "county", "source": "Sales PRICE (recorded consideration)",
     "note": "Use with SALEVAL_DESC validity; seller concessions are not recorded."},
    {"workbook": "SOLD DATE", "status": "county", "source": "Sales SALEDT (recording/sale date)", "note": ""},
    {"workbook": "PRICE per SQFT (assessor)", "status": "calculated", "source": "PRICE ÷ SFLA", "note": ""},
    {"workbook": "PRICE per SQFT (total finished)", "status": "calculated",
     "source": "PRICE ÷ total finished", "note": "Total finished from the listing when entered, else county above-grade "
                                                  "+ finished basement."},
    {"workbook": "TERMS (financing)", "status": "agent_or_mls", "source": "MLS", "note": "Not recorded by the county."},
    {"workbook": "DOM (days on market)", "status": "agent_or_mls", "source": "MLS", "note": "Not recorded by the county."},
    {"workbook": "Appreciation %", "status": "client_decision", "source": "Agent/client assumption",
     "note": "Workbook leaves it blank (0%) and excludes it from TOTAL."},
    {"workbook": "ADD for Garage/ADU", "status": "client_decision", "source": "Agent assumption",
     "note": "Editable per CMA; never applied automatically."},
]
