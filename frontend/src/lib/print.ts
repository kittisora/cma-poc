/**
 * Printing the CMA page (subject, estimate, map and comparable sales).
 *
 * The map is the tricky part: Leaflet sizes itself and loads tiles for the width it measures on screen, so a
 * plain window.print() prints a map cut to the screen layout with grey gaps. Before opening the print dialog we
 * switch the page to the print layout ("print-mode" on <html>, same width as the printed page), let the map
 * re-measure and wait for its tiles, then print and switch back.
 */

export const PRINT_PREPARE_EVENT = "cma:print-prepare";
export const PRINT_DONE_EVENT = "cma:print-done";

export type PrintPrepareDetail = { waitFor: (p: Promise<unknown>) => void };

const MAX_WAIT_MS = 5000;

export async function printCmaPage() {
    const html = document.documentElement;
    // Print on white even when the app is in dark mode.
    const wasDark = html.classList.contains("dark-mode");
    if (wasDark) html.classList.remove("dark-mode");
    html.classList.add("print-mode");

    const waits: Promise<unknown>[] = [];
    window.dispatchEvent(new CustomEvent<PrintPrepareDetail>(PRINT_PREPARE_EVENT, { detail: { waitFor: (p) => waits.push(p) } }));
    await Promise.race([Promise.all(waits), new Promise((r) => setTimeout(r, MAX_WAIT_MS))]);

    const done = () => {
        window.removeEventListener("afterprint", done);
        html.classList.remove("print-mode");
        if (wasDark) html.classList.add("dark-mode");
        window.dispatchEvent(new Event(PRINT_DONE_EVENT));
    };
    window.addEventListener("afterprint", done);
    window.print();
}

/** Resolves once every map tile inside `el` has loaded (or failed), checked after the map has settled. */
export function tilesLoaded(el: HTMLElement): Promise<void> {
    return new Promise((resolve) => {
        const start = Date.now();
        const check = () => {
            const pending = el.querySelectorAll("img.leaflet-tile:not(.leaflet-tile-loaded)").length;
            if (pending === 0 || Date.now() - start > MAX_WAIT_MS) resolve();
            else setTimeout(check, 100);
        };
        setTimeout(check, 400);
    });
}
