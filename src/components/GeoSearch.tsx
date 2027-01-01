import { arranged, withParent } from "../search/collections";
import { useEffect, useMemo, useRef, useState } from "react";
import { CircleMarker, MapContainer, TileLayer, Tooltip, useMapEvents } from "react-leaflet";
import type { LatLngBounds, Map as LeafletMap } from "leaflet";
import Slider from "@mui/material/Slider";
import "leaflet/dist/leaflet.css";
import { searchSlugs } from "../search/client";

const HOME: [number, number] = [41, -48];
const FIRST = 1810;
const LAST = 1870;

// slug, title, date, date as a number (18460109), collection, type, has images
type Letter = [string, string, string, number | null, number, number, 0 | 1];
type Place = { name: string; page: string; lat: number; lng: number; items: Letter[] };
type MapData = {
    collections: string[];
    types: string[];
    places: Place[];
    unmapped: { name: string; page: string; count: number }[];
};

const keyOf = (p: Place) => `${p.name}|${p.lat.toFixed(1)}|${p.lng.toFixed(1)}`;
const letters = (n: number) => `${n.toLocaleString()} ${n === 1 ? "item" : "items"}`;
const field =
    "h-11 w-full rounded-lg border border-accent-200 bg-paper-light px-3 text-base text-ink focus:outline-none focus:ring-2 focus:ring-accent-200";

function WatchView({ onMove }: { onMove: (b: LatLngBounds, zoom: number) => void }) {
    const map = useMapEvents({ moveend: report, resize: report });
    function report() {
        onMove(map.getBounds(), map.getZoom());
    }
    useEffect(report, [map]);
    return null;
}

export default function GeoSearch() {
    const start = useMemo(() => new URLSearchParams(window.location.search), []);
    const year = (k: string, d: number) => Math.min(LAST, Math.max(FIRST, Number(start.get(k)) || d));

    const [data, setData] = useState<MapData | null>(null);
    const [failed, setFailed] = useState(false);
    const [query, setQuery] = useState(start.get("q") || "");
    const [found, setFound] = useState<{ slugs: Set<string>; total: number } | null>(null);
    const [searchError, setSearchError] = useState(false);
    const [years, setYears] = useState<[number, number]>([year("start", FIRST), year("end", LAST)]);
    const [collection, setCollection] = useState(start.get("collection") || "");
    const [type, setType] = useState(start.get("type") || "");
    const [images, setImages] = useState(start.get("images") === "1");
    const [selected, setSelected] = useState<string | null>(start.get("place"));
    const [bounds, setBounds] = useState<LatLngBounds | null>(null);
    const [zoom, setZoom] = useState(3);
    const [shown, setShown] = useState(50);
    const map = useRef<LeafletMap | null>(null);
    const panel = useRef<HTMLDivElement | null>(null);

    useEffect(() => {
        fetch("/map-data.json")
            .then((r) => (r.ok ? r.json() : Promise.reject(r.status)))
            .then(setData)
            .catch(() => setFailed(true));
    }, []);

    // Words are looked up in the full search index, so transcriptions are searched too
    useEffect(() => {
        const q = query.trim();
        setSearchError(false);
        if (!q) return setFound(null);
        let current = true;
        const wait = setTimeout(() => {
            searchSlugs(q)
                .then((slugs) => current && setFound({ slugs: new Set(slugs), total: slugs.length }))
                .catch(() => current && setSearchError(true));
        }, 300);
        return () => {
            current = false;
            clearTimeout(wait);
        };
    }, [query]);

    // Keep the address up to date so a view can be shared
    useEffect(() => {
        const p = new URLSearchParams();
        if (query.trim()) p.set("q", query.trim());
        if (years[0] !== FIRST) p.set("start", String(years[0]));
        if (years[1] !== LAST) p.set("end", String(years[1]));
        if (collection) p.set("collection", collection);
        if (type) p.set("type", type);
        if (images) p.set("images", "1");
        if (selected) p.set("place", selected);
        const wait = setTimeout(() => window.history.replaceState(null, "", p.size ? `?${p}` : window.location.pathname), 300);
        return () => clearTimeout(wait);
    }, [query, years, collection, type, images, selected]);

    const allYears = years[0] === FIRST && years[1] === LAST;
    const matching = useMemo(() => {
        if (!data) return [];
        return data.places
            .map((p) => ({
                ...p,
                key: keyOf(p),
                items: p.items.filter(
                    (i) =>
                        (!found || found.slugs.has(i[0])) &&
                        (allYears || (i[3] !== null && i[3] >= years[0] * 10000 && i[3] < (years[1] + 1) * 10000)) &&
                        (!collection || withParent(data.collections[i[4]]).includes(collection)) &&
                        (!type || data.types[i[5]] === type) &&
                        (!images || i[6] === 1),
                ),
            }))
            .filter((p) => p.items.length)
            .sort((a, b) => b.items.length - a.items.length); // big circles first, small ones on top
    }, [data, found, years, allYears, collection, type, images]);

    const inView = matching.filter((p) => !bounds || bounds.contains([p.lat, p.lng]));
    const total = matching.reduce((n, p) => n + p.items.length, 0);
    const place = matching.find((p) => p.key === selected);
    const placeLetters = useMemo(
        () => (place ? [...place.items].sort((a, b) => (a[3] ?? 99999999) - (b[3] ?? 99999999)) : []),
        [place],
    );
    const filtered = Boolean(query || collection || type || images || !allYears);

    const choose = (p: Place | null, fly = false) => {
        setSelected(p ? keyOf(p) : null);
        setShown(50);
        panel.current?.scrollTo({ top: 0 });
        if (p && fly) map.current?.flyTo([p.lat, p.lng], Math.max(map.current.getZoom(), 6), { duration: 0.8 });
    };
    const reset = () => {
        setQuery("");
        setYears([FIRST, LAST]);
        setCollection("");
        setType("");
        setImages(false);
        choose(null);
        map.current?.setView(HOME, 3);
    };

    if (failed)
        return <p className="py-8 text-lg text-ink">The map could not be loaded. Please refresh the page to try again.</p>;

    return (
        <div className="overflow-hidden rounded-xl border border-accent-100 bg-paper-light shadow-sm">
            {/* Filters */}
            <div className="grid gap-4 border-b border-accent-100 p-4 sm:grid-cols-2 lg:grid-cols-[2fr_1.4fr_1fr_1.6fr] lg:items-end">
                <label className="text-sm font-medium text-ink">
                    Search the letters
                    <input
                        type="search"
                        value={query}
                        onChange={(e) => setQuery(e.target.value)}
                        placeholder="A name, subject or phrase"
                        className={`${field} mt-1 font-normal`}
                    />
                </label>
                <label className="text-sm font-medium text-ink">
                    Collection
                    <select value={collection} onChange={(e) => setCollection(e.target.value)} className={`${field} mt-1 font-normal`}>
                        <option value="">All collections</option>
                        {data && arranged(data.collections).flatMap((c) => [
                            ...(data.collections.includes(c.value) || c.children ? [<option key={c.value} value={c.value}>{c.label}</option>] : []),
                            ...(c.children || []).filter((k) => data.collections.includes(k.value)).map((k) => (
                                <option key={k.value} value={k.value}>{`\u00a0\u00a0\u00a0\u00a0${k.label}`}</option>
                            )),
                        ])}
                    </select>
                </label>
                <label className="text-sm font-medium text-ink">
                    Type
                    <select value={type} onChange={(e) => setType(e.target.value)} className={`${field} mt-1 font-normal`}>
                        <option value="">All types</option>
                        {data && [...data.types].sort().map((t) => <option key={t}>{t}</option>)}
                    </select>
                </label>
                <div className="px-2 text-sm font-medium text-ink">
                    Years: {years[0]}–{years[1]}
                    <Slider
                        value={years}
                        min={FIRST}
                        max={LAST}
                        onChange={(_, v) => setYears(v as [number, number])}
                        getAriaLabel={(i) => (i ? "Last year" : "First year")}
                        valueLabelDisplay="auto"
                        sx={{ color: "#37474F", display: "block" }}
                    />
                </div>
            </div>
            <div className="flex flex-wrap items-center gap-x-6 gap-y-2 border-b border-accent-100 px-4 py-2.5 text-base text-ink">
                <span aria-live="polite">
                    {data ? `${letters(total)} from ${matching.length} ${matching.length === 1 ? "place" : "places"}` : "Loading the map…"}
                </span>
                <label className="flex items-center gap-2">
                    <input type="checkbox" checked={images} onChange={(e) => setImages(e.target.checked)} className="h-4 w-4 accent-[#37474F]" />
                    Only items with images
                </label>
                {(filtered || selected) && (
                    <button type="button" onClick={reset} className="underline underline-offset-4 hover:no-underline">
                        Start over
                    </button>
                )}
                {!allYears && <span className="text-sm text-ink-muted">Undated items are hidden while years are set.</span>}
                {found && found.total > found.slugs.size && (
                    <span className="text-sm text-ink-muted">Only the best 1,000 of {found.total.toLocaleString()} matches are used. Add a word to narrow it.</span>
                )}
                {searchError && <span className="text-sm text-red-800">The word search is not responding. Please try again.</span>}
            </div>

            <div className="grid md:h-[72vh] md:grid-cols-[minmax(0,1fr)_22rem] lg:grid-cols-[minmax(0,1fr)_26rem]">
                {/* Map */}
                <div className="relative z-0 h-[55vh] md:h-full">
                    <MapContainer className="h-full w-full" center={HOME} zoom={3} minZoom={2} worldCopyJump ref={map}>
                        <TileLayer
                            attribution='&copy; <a href="https://www.maptiler.com/copyright/">MapTiler</a> &copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors'
                            url="https://api.maptiler.com/maps/dataviz/{z}/{x}/{y}.png?key=xtsVilWwgs7xgbwS6FUT"
                        />
                        <WatchView
                            onMove={(b, z) => {
                                setBounds(b);
                                setZoom(z);
                            }}
                        />
                        {matching.map((p) => {
                            const on = p.key === selected;
                            return (
                                <CircleMarker
                                    key={p.key}
                                    center={[p.lat, p.lng]}
                                    radius={(4 + Math.sqrt(p.items.length) * 0.85) * Math.min(1.4, zoom / 4)}
                                    pathOptions={{
                                        color: "#ffffff",
                                        weight: on ? 3 : 1.5,
                                        fillColor: on ? "#a3341f" : "#37474F",
                                        fillOpacity: on ? 0.95 : 0.75,
                                    }}
                                    eventHandlers={{ click: () => choose(p) }}
                                >
                                    <Tooltip direction="top">
                                        <strong>{p.name}</strong> · {letters(p.items.length)}
                                    </Tooltip>
                                </CircleMarker>
                            );
                        })}
                    </MapContainer>
                </div>

                {/* Places, or the letters of one place */}
                <div ref={panel} className="max-h-[70vh] overflow-y-auto border-t border-accent-100 md:max-h-none md:border-l md:border-t-0">
                    {place ? (
                        <>
                            <div className="sticky top-0 z-10 border-b border-accent-100 bg-paper-light px-4 py-3">
                                <button type="button" onClick={() => choose(null)} className="text-sm text-ink-muted hover:underline">
                                    ← All places
                                </button>
                                <h2 className="font-serif text-2xl font-medium text-ink">{place.name}</h2>
                                <p className="text-sm">
                                    {letters(place.items.length)}
                                    {place.page && (
                                        <>
                                            {" · "}
                                            <a href={`/geography/${place.page}`} className="text-ink underline underline-offset-4">
                                                Open the page for this place
                                            </a>
                                        </>
                                    )}
                                </p>
                            </div>
                            <ul className="divide-y divide-accent-100">
                                {placeLetters.slice(0, shown).map((i) => (
                                    <li key={i[0]}>
                                        <a href={`/item/${encodeURIComponent(i[0])}`} className="block px-4 py-3 hover:bg-accent-50">
                                            <span className="block text-base leading-snug text-ink">{i[1]}</span>
                                            <span className="text-sm text-ink-muted">
                                                {i[2] || "Undated"}
                                                {!i[6] && " · no images yet"}
                                            </span>
                                        </a>
                                    </li>
                                ))}
                            </ul>
                            {placeLetters.length > shown && (
                                <button
                                    type="button"
                                    onClick={() => setShown(shown + 100)}
                                    className="m-4 rounded-lg border border-accent-200 px-4 py-2 text-base text-ink hover:bg-accent-50"
                                >
                                    Show more ({(placeLetters.length - shown).toLocaleString()} left)
                                </button>
                            )}
                        </>
                    ) : (
                        <>
                            <div className="sticky top-0 z-10 border-b border-accent-100 bg-paper-light px-4 py-3">
                                <h2 className="font-serif text-2xl font-medium text-ink">Places on this part of the map</h2>
                                <p className="text-sm">Choose a place here or on the map to see what was written there.</p>
                            </div>
                            <ul className="divide-y divide-accent-100">
                                {inView.map((p) => (
                                    <li key={p.key}>
                                        <button
                                            type="button"
                                            onClick={() => choose(p, true)}
                                            className="flex w-full items-baseline justify-between gap-4 px-4 py-2.5 text-left text-base text-ink hover:bg-accent-50"
                                        >
                                            <span>{p.name}</span>
                                            <span className="tabular-nums text-ink-muted">{p.items.length.toLocaleString()}</span>
                                        </button>
                                    </li>
                                ))}
                            </ul>
                            {data && !inView.length && (
                                <p className="p-4 text-base">
                                    {matching.length ? "Nothing in this area. Zoom out or drag the map." : "Nothing matches. Try fewer filters."}
                                </p>
                            )}
                            {data && !filtered && data.unmapped.length > 0 && (
                                <details className="border-t border-accent-100 px-4 py-3 text-base text-ink">
                                    <summary className="cursor-pointer">
                                        {letters(data.unmapped.reduce((n, u) => n + u.count, 0))} from places not on the map yet
                                    </summary>
                                    <ul className="mt-2 space-y-1">
                                        {data.unmapped.map((u) => (
                                            <li key={u.name}>
                                                {u.page ? (
                                                    <a href={`/geography/${u.page}`} className="underline underline-offset-4">{u.name}</a>
                                                ) : (
                                                    u.name
                                                )}{" "}
                                                ({u.count})
                                            </li>
                                        ))}
                                    </ul>
                                </details>
                            )}
                        </>
                    )}
                </div>
            </div>
        </div>
    );
}
