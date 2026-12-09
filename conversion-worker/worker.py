import shutil
from redis import Redis
from rq import Queue, Worker, get_current_job

from config import JOBS_DIR, OPERATIONS, REDIS_URL
from conversion import convert


def process_job(job_id: str, operation: str, preset: str, language: str) -> dict:
    job = get_current_job()
    directory = JOBS_DIR / job_id
    try:
        job.meta['stage'] = 'analyzing'
        job.save_meta()
        job.meta['stage'] = 'converting'
        job.save_meta()
        output = convert(operation, directory, preset, language)
        job.meta['stage'] = 'finalizing'
        job.save_meta()
        return {'filename': output.name, 'content_type': OPERATIONS[operation][2]}
    finally:
        for path in directory.glob('input.*'):
            path.unlink(missing_ok=True)
        shutil.rmtree(directory / 'lo-profile', ignore_errors=True)


if __name__ == '__main__':
    connection = Redis.from_url(REDIS_URL)
    Worker([Queue('conversions', connection=connection)], connection=connection).work()
