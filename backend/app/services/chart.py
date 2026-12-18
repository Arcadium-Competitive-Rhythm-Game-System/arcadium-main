

from sqlalchemy import func, select
from sqlalchemy.orm import Session

from app.models.users import User, UserChart


def get_user_total_collection_count(db: Session, user_id: int, game: str) -> int:
    return db.scalar(
        select(func.count()).select_from(UserChart)
        .where(UserChart.user_id == user_id, UserChart.game == game)
    ) or 0