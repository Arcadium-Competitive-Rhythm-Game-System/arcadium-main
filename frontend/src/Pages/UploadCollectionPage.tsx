import { useRef, useState, type ChangeEvent } from "react";
import ArcButton from "../Components/General/ArcButton";
import ForegroundCard from "../Components/General/ForegroundCard";
import LoadingSpinner from "../Components/General/LoadingSpinner";
import type { CollectionDiff, Job, UserCollectionOut } from "../util/NetworkModels";
import { api, cn, waitForJob } from "../util/helpers";

const PREVIEW_LIMIT = 50;
type DiffVariant = "added" | "removed";

const VARIANT_STYLES: Record<DiffVariant, string> = {
    added: "bg-green-900/25 hover:bg-green-900/75",
    removed: "bg-red-900/25 hover:bg-red-900/75",
};

export default function UploadCollection() {
    const inputRef = useRef<HTMLInputElement>(null);

    const [dbLoading, setDBLoading] = useState<boolean>(false);
    const [error, setError] = useState<string | null>(null);
    const [diff, setDiff] = useState<CollectionDiff | null>(null);
    const [saved, setSaved] = useState<UserCollectionOut | null>(null);
    const [confirming, setConfirming] = useState<boolean>(false);

    const handleDbUpload = async (e: ChangeEvent<HTMLInputElement>) => {
        const file = e.target.files?.[0];
        e.target.value = "";
        if (!file) return;

        const form = new FormData();
        form.append("file", file);
        form.append("game", "bms");

        setDBLoading(true);
        setError(null);
        setDiff(null);
        setSaved(null);

        try {
            const job = await api<Job>("/users/me/collections/upload", { method: "POST", body: form });
            const done = await waitForJob<CollectionDiff>(job.id, 1500, 120_000);
            setDiff(done.result);
            console.log(done.result);
        } catch (err) {
            setError(err instanceof Error ? err.message : "Something went wrong uploading your collection.")
        } finally {
            setDBLoading(false);
        }
    }

    const handleConfirm = async () => {
        if (!diff) return;

        setConfirming(true);
        setError(null);

        try {
            const result = await api<UserCollectionOut>("/users/me/collections/confirm", {
                method: "POST",
                body: JSON.stringify({
                    game: "bms",
                    added: diff.added.map(c => c.chart_id),
                    removed: diff.removed.map(c => c.chart_id)
                }),
            });
            
            setSaved(result);
            setDiff(null);
        } catch (err) {
            setError(err instanceof Error ? err.message : "Something went wrong saving your collection.");
        } finally {
            setConfirming(false);
        }
    }

    return (
        <div className="w-5/6 lg:w-1/2 mx-auto mt-5">
            <p className="font-archivo text-subtext text-xl tracking-[0.2em]">Upload Your Collection</p>
            <p className="text-sanchez text-subtext">Select your songdata.db for Beatoraja/LR2oraja or song.db for LR2/openLR2</p>

            <input ref={inputRef} type="file" accept=".db" hidden onChange={handleDbUpload} />

            <div className="flex justify-around mt-10">
                <ArcButton disabled={dbLoading || confirming} onClick={() => inputRef.current?.click()}>Upload Your Collection</ArcButton>
            </div>

            <div className="mt-5 flex flex-col gap-4">
                {error && (
                    <ForegroundCard>
                        <p className="font-sanchez text-red-400">{error}</p>
                    </ForegroundCard>
                )}

                {saved && (
                    <ForegroundCard>
                        <p className="font-sanchez text-lg">
                            Collection saved!
                        </p>
                    </ForegroundCard>
                )}

                {
                    dbLoading ? <LoadingSpinner className="size-10" /> : diff ? (
                        <div className="flex flex-col gap-3 cont-sanchez">
                            <ForegroundCard className="grid grid-cols-2 sm:grid-cols-4 gap-2 text-center">
                                <Stat label="Scanned" value={diff.files_scanned} />
                                <Stat label="Matched" value={diff.matched} />
                                <Stat label="Added" value={diff.added.length} />
                                <Stat label="Removed" value={diff.removed.length} />
                            </ForegroundCard>

                            <div className="flex flex-row gap-3 justify-end">
                                <ArcButton disabled={confirming || (diff.added.length === 0 && diff.removed.length === 0)}
                                onClick={handleConfirm}
                                className="bg-zinc-700">{confirming ? "Saving" : "Confirm Changes"}</ArcButton>
                                <ArcButton disabled={confirming} onClick={() => setDiff(null)} className="bg-zinc-700">Cancel</ArcButton>

                            </div>
                            

                            <DiffList title="Adding" variant="added" charts={diff.added} />
                            <DiffList title="Removing" variant="removed" charts={diff.removed} />
                        </div>) : !saved && (
                            <ForegroundCard>
                                <p className="font-sanchez text-subtext">No song database detected...</p>
                            </ForegroundCard>
                        )
                }

            </div>
        </div>
    )
}

function Stat({ label, value }: { label: string; value: number }) {
    return (
        <div>
            <p className="text-2xl font-mono">{value}</p>
            <p className="font-archivo mt-2 text-xs text-subtext tracking-[0.2em] uppercase">{label}</p>
        </div>
    );
}

function DiffList({ title, variant, charts }: { title: string; variant: DiffVariant; charts: CollectionDiff["added"] }) {
    if (charts.length === 0) return null;

    return (
        <div>
            <p className="text-subtext text-sm mb-1">
                {title} ({charts.length}){charts.length > PREVIEW_LIMIT && ` — showing first ${PREVIEW_LIMIT}`}
            </p>
            <ul className="text-sm">
                {charts.slice(0, PREVIEW_LIMIT).map(chart => (
                    <ForegroundCard
                        key={chart.chart_id}
                        className={cn(VARIANT_STYLES[variant], "mt-3 flex flex-row gap-4 items-center px-5 py-4 border-b border-zinc-800 last:border-b-0 transition-colors duration-150 cursor-pointer") }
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
                    </ForegroundCard>
                ))}
            </ul>
        </div>
    );
}