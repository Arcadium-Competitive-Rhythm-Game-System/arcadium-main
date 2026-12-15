import { useEffect, useState } from "react"
import { useAuth } from "../hooks/useAuth";
import type { UserCollectionList } from "../util/NetworkModels";
import { Button, Input, Listbox, ListboxButton, ListboxOption, ListboxOptions } from "@headlessui/react";
import { ArrowDown, ArrowUp, ChevronDown, LoaderCircle, Search } from "lucide-react";
import { api, cn } from "../util/helpers";
import ForegroundCard from "../Components/General/ForegroundCard";
import { ladder as ladderNames } from "../util/dictionaryCorrections";

type SortKey = "title" | "rating";
type Ladder = "ec" | "hc" | "all";

const SORT_OPTIONS: { key: SortKey; label: string }[] = [
    { key: "title", label: "Title" },
    { key: "rating", label: "Rating" }
];

const LADDERS: Ladder[] = ["ec", "hc"];

const EMPTY_RANGE = { min: "", max: "" };

export default function CollectionsPage() {
    const { user, loading } = useAuth();

    const [collection, setCollection] = useState<UserCollectionList>();
    const [limit, setLimit] = useState<number>(50);
    const [offset, setOffset] = useState<number>(0);

    const [search, setSearch] = useState<string>("");
    const [sortKey, setSortKey] = useState<SortKey>("title");
    const [descending, setDescending] = useState<boolean>(false);

    // Decides which ladder's rating the sort and the min/max filter use
    const [ladder, setLadder] = useState<Ladder | null>(null);
    const [range, setRange] = useState(EMPTY_RANGE);

    useEffect(() => {
        api<UserCollectionList>("/users/me/collections/list?game=bms&limit=50&offset=0")
        .then(collection => {
            setCollection(collection);
        })
    }, [limit, offset]);

    const handleSort = (key: SortKey) => {
        if (key === sortKey) {
            setDescending(prev => !prev);
            return;
        }

        setSortKey(key);
        setDescending(false);
    }

    const handleRange = (bound: "min" | "max", value: string) => {
        setRange(prev => ({ ...prev, [bound]: value }));
    }

    const clearFilters = () => {
        setLadder(null);
        setSearch("");
        setSortKey("title");
    }

    if (loading)
        return <LoaderCircle className=" m-auto size-20 animate-spin"/>

    return (
        <div className="w-5/6 lg:w-1/2 mx-auto">
            <ForegroundCard className="mt-10 gap-5">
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

                    <div className="flex flex-row gap-1 rounded-lg border border-zinc-700 bg-background p-1">
                        {SORT_OPTIONS.map(option => {
                            const active = option.key === sortKey;

                            return (
                                <Button
                                    key={option.key}
                                    onClick={() => handleSort(option.key)}
                                    aria-label={`Sort by ${option.label}${active ? (descending ? ", descending" : ", ascending") : ""}`}
                                    className={cn(
                                        "flex-1 inline-flex items-center justify-center gap-1 px-4 py-2 rounded-md font-sanchez font-semibold text-subtext cursor-pointer transition-colors duration-150",
                                        active ? "bg-highlight text-white" : "hover:bg-zinc-500/50"
                                    )}
                                >
                                    {option.label}
                                    {active && (descending ? <ArrowDown className="size-4" /> : <ArrowUp className="size-4" />)}
                                </Button>
                            )
                        })}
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

                    <div className="flex flex-row items-center gap-2">
                        {(["min", "max"] as const).map(bound => (
                            <Input
                                disabled={ladder == null}
                                key={bound}
                                type="number"
                                min={0}
                                value={range[bound]}
                                onChange={(e) => handleRange(bound, e.currentTarget.value)}
                                placeholder={bound === "min" ? "Min" : "Max"}
                                aria-label={`${bound === "min" ? "Minimum" : "Maximum"} ${ladder == null ? "All" : ladderNames[ladder]} rating`}
                                className="[appearance:textfield] [&::-webkit-inner-spin-button]:appearance-none [&::-webkit-outer-spin-button]:appearance-none w-24 bg-background p-2 rounded-md font-mono focus:outline-none data-focus:ring-1 data-focus:ring-highlight data-hover:bg-zinc-800/80 duration-200"
                            />
                        ))}
                    </div>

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
        </div>
    )
}