"use client";

import type { FC, PropsWithChildren } from "react";
import { useEffect, useState } from "react";
import { BarChartSquare02, Calculator, Database02, LogOut01, Map01, Moon01, Stars02, Sun, Tool02 } from "@untitledui/icons";
import { useTheme } from "next-themes";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { MobileNavigationHeader } from "@/components/application/app-navigation/base-components/mobile-header";
import { NavList } from "@/components/application/app-navigation/base-components/nav-list";
import type { NavItemType } from "@/components/application/app-navigation/config";
import { BadgeWithDot } from "@/components/base/badges/badges";
import { ButtonUtility } from "@/components/base/buttons/button-utility";
import { Tooltip, TooltipTrigger } from "@/components/base/tooltip/tooltip";
import { UntitledLogo } from "@/components/foundations/logo/untitledui-logo";
import { PROVIDER_LABEL } from "@/lib/format";
import { useCma } from "@/providers/cma-provider";

const NAV: (NavItemType & { href: string })[] = [
    { label: "CMA", href: "/", icon: BarChartSquare02 },
    { label: "Permits", href: "/permits", icon: Tool02 },
    { label: "Land finder", href: "/land", icon: Map01 },
    { label: "Workbook check", href: "/workbook", icon: Calculator },
    { label: "Data & sources", href: "/data", icon: Database02 },
];

const ThemeToggle = ({ onDark = false }: { onDark?: boolean }) => {
    const { resolvedTheme, setTheme } = useTheme();
    const [mounted, setMounted] = useState(false);
    useEffect(() => {
        setMounted(true);
    }, []);
    const dark = mounted && resolvedTheme === "dark";
    if (onDark) {
        const Icon = dark ? Sun : Moon01;
        return (
            <button
                type="button"
                aria-label={dark ? "Light mode" : "Dark mode"}
                title={dark ? "Light mode" : "Dark mode"}
                onClick={() => setTheme(dark ? "light" : "dark")}
                className="flex size-9 items-center justify-center rounded-lg text-white/80 outline-white transition hover:bg-white/10 hover:text-white focus-visible:outline-2"
            >
                <Icon className="size-5" aria-hidden="true" />
            </button>
        );
    }
    return (
        <ButtonUtility
            size="sm"
            color="tertiary"
            icon={dark ? Sun : Moon01}
            tooltip={dark ? "Light mode" : "Dark mode"}
            tooltipPlacement="bottom"
            onClick={() => setTheme(dark ? "light" : "dark")}
        />
    );
};

const StatusBadges = ({ onDark = false }: { onDark?: boolean }) => {
    const { meta } = useCma();
    if (!meta) return null;
    if (onDark) {
        const pill = "inline-flex items-center gap-1.5 rounded-full bg-white/10 px-2.5 py-1 text-xs font-medium text-white/90 ring-1 ring-white/20";
        return (
            <div className="flex flex-wrap items-center gap-2">
                <span className={pill} title={meta.provider.attribution}>
                    <span className="size-1.5 rounded-full bg-brand-300" aria-hidden="true" />
                    Public records · latest sale {meta.data.latest_sale_date ?? "—"}
                </span>
                <span className={pill}>
                    <span className={`size-1.5 rounded-full ${meta.ai_enabled ? "bg-success-400" : "bg-white/50"}`} aria-hidden="true" />
                    {meta.ai_enabled ? `AI · ${PROVIDER_LABEL[meta.ai_provider ?? ""] ?? ""} ${meta.ai_model}` : "AI off"}
                </span>
            </div>
        );
    }
    return (
        <div className="flex flex-wrap items-center gap-2">
            <Tooltip title="Data source" description={meta.provider.attribution} placement="bottom">
                <TooltipTrigger>
                    <BadgeWithDot type="modern" color="brand" size="md">
                        Public records · latest sale {meta.data.latest_sale_date ?? "—"}
                    </BadgeWithDot>
                </TooltipTrigger>
            </Tooltip>
            <BadgeWithDot type="modern" color={meta.ai_enabled ? "success" : "gray"} size="md">
                {meta.ai_enabled ? `AI · ${PROVIDER_LABEL[meta.ai_provider ?? ""] ?? ""} ${meta.ai_model}` : "AI off"}
            </BadgeWithDot>
        </div>
    );
};

const isActive = (href: string, path: string) => (href === "/" ? path === "/" : path === href || path.startsWith(`${href}/`));

export function AppShell({ children }: PropsWithChildren) {
    const pathname = usePathname() || "/";
    const { meta } = useCma();
    const activeHref = NAV.find((n) => isActive(n.href, pathname))?.href;

    return (
        <div className="app-bg flex min-h-dvh flex-col print:min-h-0 print:bg-white">
            <a
                href="#main"
                className="sr-only z-50 rounded-md bg-primary px-3 py-2 text-sm font-semibold text-primary focus:not-sr-only focus:fixed focus:top-2 focus:left-2"
            >
                Skip to content
            </a>

            <div className="contents print:hidden">
                <MobileNavigationHeader>
                    <aside className="flex h-full max-w-full flex-col gap-5 overflow-auto bg-primary pt-4">
                        <div className="px-4">
                            <UntitledLogo className="h-8" />
                        </div>
                        <NavList activeUrl={activeHref} items={NAV} />
                        <div className="mt-auto flex flex-col gap-3 p-4">
                            <StatusBadges />
                            <div className="flex items-center gap-2">
                                <ThemeToggle />
                                <a href="/logout" className="inline-flex items-center gap-1.5 text-sm font-semibold text-secondary hover:text-primary">
                                    <LogOut01 className="size-4" aria-hidden="true" />
                                    Sign out
                                </a>
                            </div>
                        </div>
                    </aside>
                </MobileNavigationHeader>
            </div>

            <header className="sticky top-0 z-30 bg-gradient-to-r from-brand-950 via-brand-900 to-brand-700 shadow-lg shadow-brand-950/20 max-lg:hidden print:hidden">
                <div className="mx-auto flex h-16 w-full max-w-[1760px] items-center gap-8 px-6">
                    <Link href="/" aria-label="Genuario CMA home" className="rounded-md outline-white focus-visible:outline-2 focus-visible:outline-offset-4">
                        <UntitledLogo className="h-9" tone="light" />
                    </Link>
                    <nav aria-label="Sections">
                        <ul className="flex items-center gap-1">
                            {NAV.map((item) => {
                                const current = activeHref === item.href;
                                const Icon = item.icon as FC<{ className?: string }> | undefined;
                                return (
                                    <li key={item.href}>
                                        <Link
                                            href={item.href}
                                            aria-current={current ? "page" : undefined}
                                            className={`flex items-center gap-2 rounded-lg px-3 py-2 text-sm font-semibold outline-white transition focus-visible:outline-2 ${
                                                current ? "bg-white text-brand-800 shadow-sm" : "text-white/80 hover:bg-white/10 hover:text-white"
                                            }`}
                                        >
                                            {Icon && <Icon className="size-4.5" aria-hidden="true" />}
                                            {item.label}
                                        </Link>
                                    </li>
                                );
                            })}
                        </ul>
                    </nav>
                    <div className="ml-auto flex items-center gap-2">
                        <StatusBadges onDark />
                        <ThemeToggle onDark />
                        <a
                            href="/logout"
                            className="ml-1 inline-flex items-center gap-1.5 rounded-lg px-3 py-2 text-sm font-semibold text-white/85 outline-white ring-1 ring-white/25 transition hover:bg-white/10 hover:text-white focus-visible:outline-2"
                        >
                            <LogOut01 className="size-4" aria-hidden="true" />
                            Sign out
                        </a>
                    </div>
                </div>
            </header>

            <div id="main" className="mx-auto flex w-full max-w-[1760px] flex-1 flex-col px-4 py-6 md:px-6">
                {children}
            </div>

            <footer className="border-t-2 border-brand-600 bg-primary">
                <div className="mx-auto flex w-full max-w-[1760px] flex-wrap items-center gap-x-2 gap-y-1 px-4 py-4 text-xs text-tertiary md:px-6">
                    <span>Data: Fairfax County and City of Alexandria, Virginia public records via ArcGIS Online.</span>
                    <span>Not MLS data. Not an appraisal.</span>
                    {meta && (
                        <a href={meta.provider.terms_url} target="_blank" rel="noreferrer" className="font-semibold text-brand-secondary hover:underline">
                            County data terms
                        </a>
                    )}
                    <span className="ml-auto inline-flex items-center gap-1 print:hidden">
                        <Stars02 className="size-3.5" aria-hidden="true" />
                        Ranking and pricing run in tested backend code; AI only explains.
                    </span>
                </div>
            </footer>
        </div>
    );
}
