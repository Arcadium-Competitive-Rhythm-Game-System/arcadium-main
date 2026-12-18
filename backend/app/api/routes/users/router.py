from pathlib import Path
from typing import Annotated, Literal
from uuid import uuid4

from fastapi import APIRouter, Form, HTTPException, Query, UploadFile, status
from fastapi.responses import JSONResponse, Response
from sqlalchemy import and_, delete, func, or_, select
from sqlalchemy.dialects.postgresql import insert as pg_insert
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import selectinload

from app.api.dependencies import CurrentUser, DbSession
from app.api.routes.users.responses import build_rating_out
from app.config import settings
from app.core.constants import MAX_COLLECTION_BYTES, SEED_PRESETS
from app.job.enqueue import enqueue_job, enqueue_tachi_seed
from app.logic.ratings import (
    ELO_FLOOR,
    elo_to_sieg,
    find_rating_for_filter,
    initial_rating,
)
from app.models import ChartRating, ChartTableLevel
from app.models.charts import Chart
from app.models.users import UserChart
from app.schemas.auth import UserRatingOut
from app.schemas.chart import ChartOut
from app.schemas.job import JobOut
from app.schemas.match import MatchOut
from app.schemas.user import (
    BMSProfileOut,
    LadderStatsOut,
    ProfileGenericOut,
    ProfilePlayerRatingOut,
    SeedOptionOut,
    SeedOptionsOut,
    SettingsOut,
    SetupIn,
    UserCollectionIn,
    UserCollectionListOut,
    UserCollectionOut,
    UserProfileInfoOut,
)
from app.services.chart import get_user_total_collection_count
from app.services.match import (
    SEARCH_WINDOW_START,
    get_active_match_by_userid,
)
from app.services.rating import get_player_rating, preset_seed_elo, seed_player_rating
from app.services.user import (
    get_activity,
    get_lamps,
    get_last_played_on_ladder,
    get_latest_matches,
    get_num_double_a,
    get_rank_on_ladder,
    get_rating_series,
    get_table_winrates,
    get_user_by_id,
)

router = APIRouter(prefix="/users", tags=["users"])

@router.get("/me/ratings", response_model=list[UserRatingOut])
def get_user_ratings(db: DbSession, user: CurrentUser):
    results = []
    
    for rating in user.ratings:

        results.append(build_rating_out(db, rating, user.id))

    return results

@router.get("/me/ratings/{game}/{playtype}/{ladder}", response_model=UserRatingOut)
def get_user_rating_filtered(game: str, playtype: str, ladder: str, db: DbSession, user: CurrentUser):

    if len(user.ratings) == 0:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "No rating on this ladder yet!")
    
    for rating in user.ratings:

        if rating.game == game and rating.playtype == playtype and rating.ladder == ladder:
            return build_rating_out(db, rating, user.id)

    raise HTTPException(status.HTTP_404_NOT_FOUND, "No rating on this ladder yet!")

@router.post("/me/ratings/{game}/{playtype}/{ladder}", response_model=UserRatingOut)
def set_up_user_rating(db: DbSession, user: CurrentUser, game: str, playtype: str, ladder: str, response: Response, body: SetupIn | None = None):

    rating = get_player_rating(db, user.id, game, playtype, ladder)
    if rating is not None:
        return build_rating_out(db, rating, user.id)

    if body and body.source == "preset":
        if body.preset is None:
            raise HTTPException(status.HTTP_400_BAD_REQUEST, "Pick a starting level.")
        level = SEED_PRESETS[body.preset]
        seed = {"elo": preset_seed_elo(db, ladder, level), "numScores": None, "preset": True}
    else:
        seed_key = f"{game}:{playtype}:{ladder}"
    
        if seed_key not in user.rating_seeds:
            enqueue_tachi_seed(db, user.id)
            db.commit()
            return JSONResponse(status_code=202, content={"message": "Your seed is being set up!"})
        seed = user.rating_seeds[seed_key]

    try:
        rating = seed_player_rating(db, user.id, game, playtype, ladder, seed)
        db.commit()
    except IntegrityError:
        db.rollback()
        rating = get_player_rating(db, user.id, game, playtype, ladder)

    if rating is None:
        raise HTTPException(status.HTTP_500_INTERNAL_SERVER_ERROR, "An error occurred processing a rating.")
    
    response.status_code = status.HTTP_201_CREATED
    return build_rating_out(db, rating, user.id)

@router.get("/me/ratings/{game}/{playtype}/{ladder}/seed-options", response_model=SeedOptionsOut)
def get_seed_options(db: DbSession, user: CurrentUser, game: str, playtype: str, ladder: str):
    presets = []
    for key, level in SEED_PRESETS.items():
        seed = {"elo": preset_seed_elo(db, ladder, level), "numScores": None, "preset": True}
        elo, _ = initial_rating(seed, ladder)
        presets.append(SeedOptionOut(key=key, level=level, elo=elo))

    tachi = None
    seed = user.rating_seeds.get(f"{game}:{playtype}:{ladder}")
    if seed:
        elo, _ = initial_rating(seed, ladder)
        tachi = SeedOptionOut(key="tachi", level=elo_to_sieg(elo), elo=elo)

    return SeedOptionsOut(presets=presets, tachi=tachi)

@router.get("/me/can-queue")
def can_queue(user: CurrentUser):
    able = False

    if user.tachi_api_key != "" and user.tachi_api_key:
        able = True

    return {
        "can_queue": able
    }

@router.get("/me/active-match", response_model=MatchOut | None)
def get_user_active_match(db: DbSession, user: CurrentUser):
    return get_active_match_by_userid(db, user.id)

@router.get("/me/get_table_search_counts/{game}/{playtype}/{ladder}", response_model=dict[str, int])
def get_table_search_counts(db: DbSession, user: CurrentUser, game: str, playtype: str, ladder: str):
    if not user:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "You are not logged in!")

    rating = find_rating_for_filter(user.ratings, game, playtype, ladder)

    if rating is None:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "A rating for this user doesn't exist.")

    low = max(ELO_FLOOR, rating.display_rating - SEARCH_WINDOW_START)
    high = rating.display_rating + SEARCH_WINDOW_START

    search = (
        select(
        ChartTableLevel.table_icon,
        func.count(func.distinct(ChartTableLevel.chart_id)).label("count"),
    
        )
        .join(ChartRating, ChartRating.chart_id == ChartTableLevel.chart_id)
        .where(
            ChartRating.ladder == ladder,
            ChartRating.rating.between(low, high),
        )
        .group_by(ChartTableLevel.table_icon)
    )
    
    if rating.use_collection and get_user_total_collection_count(db, user.id, game) > 0:
        search = search.where(ChartTableLevel.chart_id.in_(
            select(UserChart.chart_id).where(UserChart.user_id == user.id, UserChart.game == game)
        ))

    rows = db.execute(search).all()

    return {r.table_icon: r.count for r in rows}

@router.get("/profile/{id}/{game}/{playtype}/{ladder}", response_model=UserProfileInfoOut, status_code=200)
def get_profile_info(db: DbSession, id: int, game: str, playtype: str, ladder: str):
    user = get_user_by_id(db, id)

    if user is None:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "User doesn't exist!")

    player_rating = get_player_rating(db, user.id, game, playtype, ladder)

    num_aa = 0

    if game == "bms":
        num_aa = get_num_double_a(db, user.id, playtype, ladder)

    profile_generic = ProfileGenericOut(display_name=user.display_name, join_date=user.created_at, avatar_url=user.avatar_url)

    if player_rating is None:
        return UserProfileInfoOut(
            generic=profile_generic,
            ratings=[ProfilePlayerRatingOut.model_validate(r) for r in user.ratings]
        )

    rank, total = get_rank_on_ladder(db, player_rating)
    last_played = get_last_played_on_ladder(db, user.id, game, playtype, ladder);
    rating_series = get_rating_series(db, user.id, game, playtype, ladder)
    table_winrate = get_table_winrates(db, user.id, game, playtype, ladder)
    latest_matches = get_latest_matches(db, user.id, game, playtype, ladder)
    activity = get_activity(db, user.id, game, playtype, ladder)
    lamp_counts = get_lamps(db, user.id, game, playtype, ladder)

    ladder_stats = LadderStatsOut(rating_series=rating_series, matches=[MatchOut.model_validate(r) for r in latest_matches], activity=activity, lamp_counts=lamp_counts)

    return UserProfileInfoOut(
        generic=profile_generic,
        ratings=[ProfilePlayerRatingOut.model_validate(r) for r in user.ratings],
        ladder_stats=ladder_stats,
        rating_rank=rank,
        rating_total=total,
        last_played=last_played,
        bms=BMSProfileOut(num_aa=num_aa, table_winrate=table_winrate)
    )

@router.get("/me/settings", response_model=SettingsOut)
def get_user_profile_settings(db: DbSession, user: CurrentUser):
    key = user.tachi_api_key
    return SettingsOut(bokutachi_key_hint=f"••••••{key[-4:]}" if key else None)

@router.get("/me/collections/tables", response_model=list[str])
def get_tables_by_user_collection(db: DbSession, user: CurrentUser, game: str):
    tables = db.scalars(
        select(ChartTableLevel.table_icon, func.count(func.distinct(ChartTableLevel.chart_id)).label("count"))
    .join(UserChart, UserChart.chart_id == ChartTableLevel.chart_id)
    .where(UserChart.user_id == user.id, UserChart.game == game)
    .group_by(ChartTableLevel.table_icon)
    ).all()

    return tables

@router.post("/me/collections/upload", response_model=JobOut)
def upload_user_collection(db: DbSession, user: CurrentUser, file: UploadFile, game: str = Form(...)):
    # Creates a temporary file which is stored in /uploads. Gets deleted within the job

    upload_dir = Path(settings.media_dir) / "uploads"
    upload_dir.mkdir(parents=True, exist_ok=True)
    path = upload_dir / f"{uuid4()}.db"

    size = 0
    with path.open("wb") as out:
        while chunk := file.file.read(1024 * 1024):
            size += len(chunk)
            if size > MAX_COLLECTION_BYTES:
                out.close()
                path.unlink(missing_ok=True)
                raise HTTPException(status.HTTP_413_CONTENT_TOO_LARGE, "That file is too large.")
            out.write(chunk)

    job = enqueue_job(db, user.id, "import_collection", {"path": str(path), "game": game})
    db.commit()
    return job

@router.post("/me/collections/confirm", response_model=UserCollectionOut)
def confirm_user_collection_changes(db: DbSession, user: CurrentUser, body: UserCollectionIn):
    added = set(body.added)
    removed = set(body.removed)

    if removed:
        db.execute(delete(UserChart).where(
            UserChart.user_id == user.id,
            UserChart.game == body.game,
            UserChart.chart_id.in_(removed)
        ))
        
    inserted_ids: list[int] = []

    if added:
        valid = set(db.scalars(select(Chart.chart_id).where(Chart.chart_id.in_(added))))

        if valid:
            inserted_ids = list(db.scalars(
                pg_insert(UserChart)
                .values([{"user_id": user.id, "game": body.game, "chart_id": c} for c in valid]).on_conflict_do_nothing(index_elements=["user_id", "chart_id"])
                .returning(UserChart.chart_id)
            ))

    total = get_user_total_collection_count(db, user.id, body.game)

    db.commit()

    return UserCollectionOut(added=len(inserted_ids), removed=len(removed), total=total)

@router.get("/me/collections/list", response_model=UserCollectionListOut)
def list_collection(
    db: DbSession, 
    user: CurrentUser, 
    game: str, 
    table: str | None = None,
    search: str | None = None,
    sort: str | None = None,
    sort_dir: Literal["asc", "desc"] = "asc",
    limit: Annotated[int, Query(ge=1, le=100)] = 50,
    offset: Annotated[int, Query(ge=0)] = 0,
    min: Annotated[int, Query(ge=0, le=5000)] | None = None,
    max: Annotated[int, Query(ge=0, le=5000)] | None = None
    ):
    stmt = (
        select(Chart)
        .join(UserChart, UserChart.chart_id == Chart.chart_id)
        .where(UserChart.game == game, UserChart.user_id == user.id)
        .limit(limit)
        .offset(offset)
        .options(selectinload(Chart.ratings), selectinload(Chart.table_levels))
    )

    if table:
        stmt = stmt.outerjoin(
            ChartTableLevel,
            ChartTableLevel.chart_id == Chart.chart_id
        ).where(ChartTableLevel.table_icon == table)

    if search:
        stripped_search = search.strip()

        if stripped_search != "":
            stmt = stmt.where(or_(Chart.title.icontains(stripped_search, autoescape=True), Chart.artist.icontains(stripped_search, autoescape=True), Chart.subtitle.icontains(stripped_search, autoescape=True)))

    if sort:
        stmt = stmt.outerjoin(
            ChartRating, 
            and_(Chart.chart_id == ChartRating.chart_id, ChartRating.ladder == sort)
            )

        if min is not None:
            stmt = stmt.where(ChartRating.rating >= min)

        if max is not None:
            stmt = stmt.where(ChartRating.rating <= max)
        
        stmt = stmt.order_by(
                ChartRating.rating.desc().nulls_last() if sort_dir == "desc" else ChartRating.rating.asc().nulls_first(), Chart.chart_id
            )
    else:
        stmt = stmt.order_by(Chart.title.desc() if sort_dir == "desc" else Chart.title.asc(), Chart.chart_id)

    charts = db.scalars(stmt).all()

    total = get_user_total_collection_count(db, user.id, game)

    return UserCollectionListOut(charts=[ChartOut.model_validate(c) for c in charts], total=total)

@router.put("/me/update-collection-prefs/{game}/{playtype}/{ladder}/{collection_pref}")
def update_collection_prefs(db: DbSession, user: CurrentUser, collection_pref: bool, ladder: str, game: str, playtype: str):
    player_rating = get_player_rating(db, user.id, game, playtype, ladder)
    
    if player_rating is None:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Player rating for this user not found.")
    
    player_rating.use_collection = collection_pref
    
    db.commit()
    
    return {
        "msg": f"Collection updated to {collection_pref} for user {user.username}"
    }