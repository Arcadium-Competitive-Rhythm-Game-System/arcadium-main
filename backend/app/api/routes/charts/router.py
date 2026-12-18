from typing import Annotated

from fastapi import APIRouter, Query
from sqlalchemy import func, select
from sqlalchemy.orm import selectinload

from app.api.dependencies import CurrentUser, DbSession
from app.logic.ratings import ELO_FLOOR
from app.models import Chart, ChartRating, ChartTableLevel
from app.models.users import UserChart
from app.schemas.chart import ChartOut
from app.services.chart import get_user_total_collection_count
from app.services.match import SEARCH_WINDOW_START
from app.services.rating import get_player_rating

router = APIRouter(prefix="/chart", tags=["chart"])

@router.get("", response_model=list[ChartOut])
def get_charts(
    db: DbSession,
    ladder: Annotated[str, Query(pattern="^(ec|hc)$")] = "ec",
    min_rating: float | None = None,
    max_rating: float | None = None,
    limit: Annotated[int, Query(ge=1, le=100)] = 50,
    offset: Annotated[int, Query(ge=0)] = 0
):
    stmt = (
        select(Chart)
        .join(ChartRating, ChartRating.chart_id == Chart.chart_id)
        .where(ChartRating.ladder == ladder)
        .options(selectinload(Chart.ratings), selectinload(Chart.table_levels))
    )

    if min_rating is not None:
        stmt = stmt.where(ChartRating.rating >= min_rating)
    if max_rating is not None:
        stmt = stmt.where(ChartRating.rating <= max_rating)

    stmt = stmt.order_by(ChartRating.rating).limit(limit).offset(offset)
    return db.scalars(stmt).all()

# This is weirdly for casual while the users router version is for ranked ... lmao what. It needs to be combined at some point
@router.get("/get_table_search_counts/{game}/{playtype}/{ladder}/{elo}", response_model=dict[str, int])
def get_table_search_counts(db: DbSession, user: CurrentUser, elo: int, game: str, playtype: str, ladder: str):

    low = max(ELO_FLOOR, elo - SEARCH_WINDOW_START)
    high = elo + SEARCH_WINDOW_START
    
    rating = get_player_rating(db, user.id, game, playtype, ladder)

    use_collection = rating is not None and rating.use_collection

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
    
    use_collection = use_collection and get_user_total_collection_count(db, user.id, game) > 0
    
    if use_collection:
        search = search.where(ChartTableLevel.chart_id.in_(
            select(UserChart.chart_id).where(UserChart.user_id == user.id, UserChart.game == game)
        ))

    rows = db.execute(search).all()

    return {r.table_icon: r.count for r in rows}