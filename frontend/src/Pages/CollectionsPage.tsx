import { useEffect, useState } from "react"
import { useAuth } from "../hooks/useAuth";
import type { UserCollectionList } from "../util/NetworkModels";
import { LoaderCircle } from "lucide-react";
import { api } from "../util/helpers";
import ForegroundCard from "../Components/General/ForegroundCard";

export default function CollectionsPage() {
    const { user, loading } = useAuth();

    const [collection, setCollection] = useState<UserCollectionList>();
    const [limit, setLimit] = useState<number>(50);
    const [offset, setOffset] = useState<number>(0);

    useEffect(() => {
        api<UserCollectionList>("/users/me/collections/list?game=bms&limit=50&offset=0")
        .then(collection => {
            setCollection(collection);
        })
    }, [limit, offset]);

    if (loading)
        return <LoaderCircle className=" m-auto size-20 animate-spin"/>

    return (
        <div className="w-5/6 lg:w-1/2 mx-auto">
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
                        {chart.ratings.map(rating => (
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