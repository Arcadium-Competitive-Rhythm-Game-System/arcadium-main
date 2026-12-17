import { useEffect, useRef, useState } from "react"
import { useAuth } from "../hooks/useAuth";
import type { UserCollectionList } from "../util/NetworkModels";
import { Button, Input, Listbox, ListboxButton, ListboxOption, ListboxOptions } from "@headlessui/react";
import { ArrowDown, ArrowUp, ChevronDown, ChevronUp, LoaderCircle, Search } from "lucide-react";
import { api, cn } from "../util/helpers";
import ForegroundCard from "../Components/General/ForegroundCard";
import { ladder as ladderNames } from "../util/dictionaryCorrections";
import ArcButton from "../Components/General/ArcButton";
import { useDebounce } from "../hooks/useDebounce";
import { Link } from "react-router";

type Ladder = "ec" | "hc";
type sort = "asc" | "desc";

const LADDERS: Ladder[] = ["ec", "hc"];
const PAGE_SIZE = 50;

export default function CollectionsPage() {
    const { user, loading } = useAuth();

    const [collection, setCollection] = useState<UserCollectionList>();
    const [tables, setTables] = useState<string[]>([]);

    const [hasMore, setHasMore] = useState<boolean>(false);
    const [error, setError] = useState<string>();
    const [loadingInitial, setLoadingInitial] = useState<boolean>(true);
    const [loadingMore, setLoadingMore] = useState<boolean>(false);

    const [search, setSearch] = useState<string>("");
    const [sortDir, setSortDir] = useState<sort>("asc");

    // Decides which ladder's rating the sort and the min/max filter use
    const [ladder, setLadder] = useState<Ladder | null>(null);
    const [table, setTable] = useState<string | null>(null);
    const [rangeMin, setRangeMin] = useState<string>("");
    const [rangeMax, setRangeMax] = useState<string>("");

    const debouncedMin = useDebounce(rangeMin, 400);
    const debouncedMax = useDebounce(rangeMax, 400);
    const debouncedSearch = useDebounce(search, 400);

    const requestId = useRef(0);
    const sentinalRef = useRef<HTMLDivElement>(null);

    const pageUrl = (offset: number) => {
        let base_endpoint = '/users/me/collections/list';
        let gameParam = '?game=bms';
        let limitParam = `&limit=${PAGE_SIZE}`;
        let offsetParam = `&offset=${offset}`;
        let sort_dir = `&sort_dir=${sortDir}${ladder != null ? `&sort=${ladder}` : ``}`;
        let min = `${debouncedMin != "" ? `&min=${debouncedMin}` : ``}`;
        let max = `${debouncedMax != "" ? `&max=${debouncedMax}` : ``}`;
        let searchParam = `${debouncedSearch != null ? `&search=${debouncedSearch}` : ``}`;
        let searchTable = `${table != null ? `&table=${table}` : ``}`;

        return base_endpoint + gameParam + limitParam + offsetParam + sort_dir + min + max + searchParam + searchTable;
    }

    useEffect(() => {
        api<string[]>("/users/me/collections/tables?game=bms")
            .then(data => setTables(data))
    }, [])

    useEffect(() => {
        const id = ++requestId.current;

        api<UserCollectionList>(pageUrl(0))
            .then(collection => {
                if (id !== requestId.current) return;

                setCollection(collection)

                setHasMore(collection.charts.length === PAGE_SIZE);
            })
            .catch(err => {
                if (id !== requestId.current) return;
                setError(err instanceof Error ? err.message : "Couldn't load your collection.")
            })
            .finally(() => {
                if (id === requestId.current) setLoadingInitial(false);
            })
    }, [sortDir, ladder, debouncedMin, debouncedMax, debouncedSearch, table]);

    useEffect(() => {
        const el = sentinalRef.current;
        if (!el || !hasMore || loadingInitial || loadingMore) return;

        const observer = new IntersectionObserver(
            entries => { if (entries[0].isIntersecting) loadMore(); },
            { rootMargin: "300px" }
        );

        observer.observe(el);
        return () => observer.disconnect();

    }, [hasMore,
        loadingInitial, 
        loadingMore, 
        collection?.charts.length, 
        rangeMin, 
        rangeMax, 
        search, 
        sortDir
    ])

    const handleRange = (bound: "min" | "max", value: string) => {
        if (bound == "min")
            setRangeMin(value);

        if (bound == "max")
            setRangeMax(value);
    }

    const clearFilters = () => {
        setLadder(null);
        setSearch("");
        setSortDir("asc");
        setRangeMin("");
        setRangeMax("");
        setTable(null);
    }

    const changeSortDir = () => sortDir == "desc" ? setSortDir("asc") : setSortDir('desc');

    const loadMore = () => {
        if (loadingMore || !hasMore || !collection) return;

        const id = requestId.current;
        setLoadingMore(true);

        api<UserCollectionList>(pageUrl(collection?.charts.length))
            .then(collection => {
                if (id !== requestId.current) return;
                setCollection(prev => prev ? { ...prev, charts: [...prev.charts, ...collection.charts] } : collection);
                setHasMore(collection.charts.length === PAGE_SIZE)
            })
            .catch(err => {
                if (id !== requestId.current) return;
                setError(err instanceof Error ? err.message : "Couldn't load more charts.")
            })
            .finally(() => setLoadingMore(false));
    }

    if (loading)
        return <LoaderCircle className=" m-auto size-20 animate-spin" />

    return (
        <div className="w-5/6 lg:w-1/2 mx-auto">
            <div className="flex mt-10 justify-end">
                <div className="flex flex-col">
                    <Link to="/upload-collection"><ArcButton>Upload BMS Collection</ArcButton></Link>
                </div>

            </div>
            <ForegroundCard className="mt-2 gap-5">
                <div className="flex flex-col lg:flex-row gap-4 lg:items-center">
                    <div className="relative flex-1">
                        <Search className="absolute left-3 top-1/2 -translate-y-1/2 size-4 text-subtext pointer-events-none" />
                        <Input
                            type="search"
                            value={search}
                            onChange={(e) => setSearch(e.currentTarget.value)}
                            placeholder="Search by title or artist"
                            aria-label="Search charts"
                            className="w-full bg-background py-3 pl-10 pr-3 rounded-md font-sanchez focus:outline-none data-focus:ring-1 data-focus:ring-highlight data-hover:bg-zinc-800/80 duration-200"
                        />
                    </div>
                </div>

                <div className="flex flex-col sm:flex-row sm:flex-wrap gap-5 sm:items-center">
                    <Listbox value={ladder} onChange={setLadder}>
                        <ListboxButton
                            aria-label="Rating ladder"
                            className="group flex items-center justify-between gap-2 w-40 bg-background p-2 rounded-md font-sanchez font-semibold cursor-pointer focus:outline-none data-focus:ring-1 data-focus:ring-highlight data-hover:bg-zinc-800/80 duration-200"
                        >
                            {ladder == null ? "Ladder Sort" : ladderNames[ladder]}

                            <ChevronDown className="size-4 text-subtext group-data-open:rotate-180 transition-transform duration-200" />
                        </ListboxButton>

                        <ListboxOptions
                            anchor={{ to: "bottom start", gap: 8 }}
                            transition
                            className="w-(--button-width) bg-foreground p-1 rounded-md border border-zinc-700 font-sanchez focus:outline-none transition duration-150 ease-out data-closed:opacity-0"
                        >
                            <ListboxOption
                                value={null}
                                className="p-2 rounded-md cursor-pointer data-focus:bg-zinc-500/30 data-selected:text-highlight"
                            >
                                Ladder Sort
                            </ListboxOption>
                            {LADDERS.map(option => (
                                <ListboxOption
                                    key={option}
                                    value={option}
                                    className="p-2 rounded-md cursor-pointer data-focus:bg-zinc-500/30 data-selected:text-highlight"
                                >
                                    {ladderNames[option]}
                                </ListboxOption>
                            ))}
                        </ListboxOptions>
                    </Listbox>

                    <ArcButton onClick={() => changeSortDir()} className="bg-zinc-800 rounded-full p-2">{sortDir == "asc" ? <ChevronUp /> : <ChevronDown />}</ArcButton>

                    <div className="flex flex-row items-center gap-2">
                        <Input
                            disabled={ladder == null}
                            type="number"
                            min={0}
                            value={rangeMin}
                            onChange={(e) => handleRange("min", e.currentTarget.value)}
                            placeholder="Min"
                            className="[appearance:textfield] [&::-webkit-inner-spin-button]:appearance-none [&::-webkit-outer-spin-button]:appearance-none w-24 bg-background p-2 rounded-md font-mono focus:outline-none data-focus:ring-1 data-focus:ring-highlight data-hover:bg-zinc-800/80 duration-200"
                        />
                        <Input
                            disabled={ladder == null}
                            type="number"
                            min={0}
                            value={rangeMax}
                            onChange={(e) => handleRange("max", e.currentTarget.value)}
                            placeholder="Max"
                            className="[appearance:textfield] [&::-webkit-inner-spin-button]:appearance-none [&::-webkit-outer-spin-button]:appearance-none w-24 bg-background p-2 rounded-md font-mono focus:outline-none data-focus:ring-1 data-focus:ring-highlight data-hover:bg-zinc-800/80 duration-200"
                        />

                    </div>

                    <Listbox value={table} onChange={setTable}>
                        <ListboxButton
                            aria-label="Tables"
                            className="group flex items-center justify-between gap-2 w-40 bg-background p-2 rounded-md font-sanchez font-semibold cursor-pointer focus:outline-none data-focus:ring-1 data-focus:ring-highlight data-hover:bg-zinc-800/80 duration-200"
                        >
                            {table == null ? "Filter By Table" : table}

                            <ChevronDown className="size-4 text-subtext group-data-open:rotate-180 transition-transform duration-200" />
                        </ListboxButton>

                        <ListboxOptions
                            anchor={{ to: "bottom start", gap: 8 }}
                            transition
                            className="w-(--button-width) bg-foreground p-1 rounded-md border border-zinc-700 font-sanchez focus:outline-none transition duration-150 ease-out data-closed:opacity-0"
                        >
                            <ListboxOption
                                value={null}
                                className="p-2 rounded-md cursor-pointer data-focus:bg-zinc-500/30 data-selected:text-highlight"
                            >
                                All
                            </ListboxOption>
                            {tables.map(option => (
                                <ListboxOption
                                    key={option}
                                    value={option}
                                    className="p-2 rounded-md cursor-pointer data-focus:bg-zinc-500/30 data-selected:text-highlight"
                                >
                                    {option}
                                </ListboxOption>
                            ))}
                        </ListboxOptions>
                    </Listbox>

                    <Button
                        onClick={() => clearFilters()}
                        className="sm:ml-auto font-sanchez text-sm text-subtext hover:text-highlight cursor-pointer duration-150"
                    >
                        Clear filters
                    </Button>
                </div>
            </ForegroundCard>

            {collection?.charts.map((chart) => (
                <ForegroundCard
                    key={chart.chart_id}
                    className="mt-3 flex flex-row gap-4 items-center px-5 py-4 border-b border-zinc-800 last:border-b-0 hover:bg-foreground transition-colors duration-150"
                >
                    <div className="flex-1 min-w-0">
                        <p className="font-sanchez font-bold truncate" title={`${chart.title ?? "Untitled"} ${chart.subtitle ?? ""}`}>
                            {chart.title ?? "Untitled"}
                            {chart.subtitle && <span className="ml-2 font-normal text-subtext">{chart.subtitle}</span>}
                        </p>
                        <p className="font-sanchez text-sm text-subtext truncate">{chart.artist ?? "Unknown artist"}</p>

                        <div className="flex flex-wrap gap-1.5 mt-2">
                            {chart.table_levels.map(level => (
                                <span
                                    key={`${level.table_icon}${level.table_level}`}
                                    className="border border-zinc-400/50 px-2 py-0.5 rounded-xl font-sanchez text-xs"
                                >
                                    {level.table_icon}{level.table_level}
                                </span>
                            ))}
                        </div>
                    </div>

                    <div className="flex flex-row gap-5 shrink-0">
                        {chart.ratings.toSorted((a, b) => a.ladder.localeCompare(b.ladder)).map(rating => (
                            <div key={rating.ladder} className="text-right">
                                <p className="font-archivo text-xs tracking-[0.2em] text-subtext uppercase">{rating.ladder}</p>
                                <p className="font-mono font-bold">{Math.round(rating.rating)}</p>
                            </div>
                        ))}
                    </div>
                </ForegroundCard>
            ))}

            <div ref={sentinalRef} className="h-1"/>

            {loadingMore && <LoaderCircle className="mx-auto my-6 size-8 animate-spin text-subtext" />}
        </div>
    )
}