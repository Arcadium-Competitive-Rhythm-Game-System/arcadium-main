from sqlalchemy.orm import Session

from app.models import PlayerRating
from app.services.chart import get_user_total_collection_count
from app.services.match import get_standing


def build_rating_out(db: Session, rating: PlayerRating, user_id: int) -> dict:
    rank, total, wins, losses = get_standing(db, rating, user_id)
    
    return {
        "game": rating.game,
        "playtype": rating.playtype,
        "ladder": rating.ladder,
        "display_rating": rating.display_rating,
        "placed": rating.placed,
        "games_played": rating.games_played,
        "use_collection": rating.use_collection,
        "collection_count": get_user_total_collection_count(db, user_id, rating.game),
        "selected_tables": rating.selected_tables,
        "rank": rank,
        "total": total,
        "wins": wins,
        "losses": losses
    }