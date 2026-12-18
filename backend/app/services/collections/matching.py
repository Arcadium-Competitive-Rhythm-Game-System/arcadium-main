from itertools import batched

from sqlalchemy import select
from sqlalchemy.orm import Session

from app.models.charts import Chart


def match_bms_charts(db: Session, md5s: set[str]) -> set[str]:
    matched: set[str] = set()

    for batch in batched(list(md5s), 5000):
        matched.update(db.scalars(
            select(Chart.chart_id).where(Chart.md5.in_(batch))
        ))

    return matched