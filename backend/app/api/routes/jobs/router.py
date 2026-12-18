from fastapi import APIRouter, HTTPException, status
from sqlalchemy import func

from app.api.dependencies import CurrentUser, DbSession, FoundJob
from app.job.enqueue import enqueue_job
from app.schemas.job import JobOut

router = APIRouter(prefix="/jobs", tags=["jobs"])

def check_tachi_key(user: CurrentUser):
    if not user.tachi_api_key:
        raise HTTPException(status.HTTP_400_BAD_REQUEST, "Link your Bokutachi account first!")

@router.post("/tachi-recent-score", response_model=JobOut, status_code=status.HTTP_202_ACCEPTED)
def request_tachi_recent_score(user: CurrentUser, db: DbSession):
    check_tachi_key(user)

    job = enqueue_job(db, user.id, "tachi_recent_score", {"playtype": "7k"})
    db.commit()
    return job

@router.post("/tachi-rating", response_model=JobOut, status_code=status.HTTP_202_ACCEPTED)
def request_tachi_rating(user: CurrentUser, db: DbSession):
    check_tachi_key(user)

    job = enqueue_job(db, user.id, "tachi_rating", {"playtype": "7k"})
    db.commit()
    return job

@router.get("/{job_id}", response_model=JobOut)
def get_job(job: FoundJob):

    return job

@router.post("/{job_id}/retry", response_model=JobOut)
def retry_job(job: FoundJob, db: DbSession):

    if job.status != "failed":
        raise HTTPException(status.HTTP_409_CONFLICT, "Only failed jobs can be retried.")

    job.status = "pending"
    job.run_after = func.now()
    job.error = None

    db.commit()
    db.refresh(job)

    return job