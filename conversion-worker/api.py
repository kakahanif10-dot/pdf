import asyncio
import hashlib
import hmac
import os
import re
import secrets
import shutil
import threading
import time
from pathlib import Path

from fastapi import FastAPI, Header, HTTPException, Request
from fastapi.responses import FileResponse
from fastapi.middleware.cors import CORSMiddleware
from redis import Redis
from rq import Queue
from rq.exceptions import NoSuchJobError
from rq.job import Job

from config import JOBS_DIR, JOB_TIMEOUT, JOB_TTL, MAX_BYTES, MAX_QUEUED, OPERATIONS, REDIS_URL
from conversion import LANGUAGES, PRESETS

app = FastAPI(docs_url=None, redoc_url=None, openapi_url=None)
allowed_origins = [origin.strip() for origin in os.environ.get('CONVERSION_ALLOWED_ORIGINS', '').split(',') if origin.strip() and origin.strip() != '*']
app.add_middleware(CORSMiddleware, allow_origins=allowed_origins, allow_methods=['GET', 'POST'], allow_headers=['Authorization', 'Content-Type'], allow_credentials=False)
redis = Redis.from_url(REDIS_URL)
queue = Queue('conversions', connection=redis)
upload_slots = asyncio.Semaphore(4)


@app.middleware('http')
async def prevent_job_caching(request: Request, call_next):
    response = await call_next(request)
    if request.url.path.startswith('/jobs/'):
        response.headers['Cache-Control'] = 'private, no-store'
        response.headers['X-Content-Type-Options'] = 'nosniff'
    return response


def authorized_job(job_id: str, authorization: str | None) -> Job:
    if not re.fullmatch(r'[a-f0-9]{32}', job_id) or not authorization or not authorization.startswith('Bearer '):
        raise HTTPException(status_code=404, detail='Job not found.')
    token = authorization[7:]
    if not re.fullmatch(r'[A-Za-z0-9_-]{43}', token):
        raise HTTPException(status_code=404, detail='Job not found.')
    try:
        job = Job.fetch(job_id, connection=redis)
    except NoSuchJobError:
        raise HTTPException(status_code=404, detail='Job not found.')
    digest = hashlib.sha256(token.encode()).hexdigest()
    if not hmac.compare_digest(str(job.meta.get('token_hash', '')), digest):
        raise HTTPException(status_code=404, detail='Job not found.')
    return job


def remove_expired_files() -> None:
    while True:
        now = time.time()
        for directory in JOBS_DIR.iterdir():
            try:
                if directory.is_dir() and not directory.is_symlink() and re.fullmatch(r'[a-f0-9]{32}', directory.name) and now - directory.stat().st_mtime > JOB_TTL * 2:
                    shutil.rmtree(directory)
            except OSError:
                pass
        time.sleep(60)


@app.on_event('startup')
async def startup() -> None:
    JOBS_DIR.mkdir(mode=0o700, parents=True, exist_ok=True)
    threading.Thread(target=remove_expired_files, daemon=True).start()


@app.get('/health')
def health() -> dict:
    return {'ok': bool(redis.ping())}


@app.post('/jobs/{operation}', status_code=202)
async def create_job(operation: str, request: Request, preset: str = 'ebook', language: str = 'eng') -> dict:
    if operation not in OPERATIONS or preset not in PRESETS or language not in LANGUAGES:
        raise HTTPException(status_code=400, detail='Unsupported operation or option.')
    if queue.count >= MAX_QUEUED:
        raise HTTPException(status_code=503, detail='Conversion queue is full.')
    content_length = request.headers.get('content-length')
    if content_length:
        try:
            length = int(content_length)
        except ValueError:
            raise HTTPException(status_code=400, detail='Invalid content length.')
        if length <= 0 or length > MAX_BYTES:
            raise HTTPException(status_code=413, detail='File size exceeds the limit.')
    job_id = secrets.token_hex(16)
    token = secrets.token_urlsafe(32)
    directory = JOBS_DIR / job_id
    directory.mkdir(mode=0o700)
    source = directory / ('input' + OPERATIONS[operation][0])
    queued = False
    try:
        async with upload_slots:
            size = 0
            with source.open('xb') as target:
                async for chunk in request.stream():
                    size += len(chunk)
                    if size > MAX_BYTES:
                        raise HTTPException(status_code=413, detail='File size exceeds the limit.')
                    target.write(chunk)
            if not size:
                raise HTTPException(status_code=400, detail='File is empty.')
            queue.enqueue('worker.process_job', job_id, operation, preset, language, job_id=job_id,
                          job_timeout=JOB_TIMEOUT, ttl=JOB_TTL, result_ttl=JOB_TTL, failure_ttl=JOB_TTL,
                          meta={'token_hash': hashlib.sha256(token.encode()).hexdigest(), 'stage': 'queued'})
            queued = True
        return {'id': job_id, 'token': token, 'status': 'queued'}
    finally:
        if not queued:
            shutil.rmtree(directory, ignore_errors=True)


@app.get('/jobs/{job_id}')
def job_status(job_id: str, authorization: str | None = Header(default=None)) -> dict:
    job = authorized_job(job_id, authorization)
    status = job.get_status(refresh=True).value
    response = {'id': job_id, 'status': status, 'stage': job.meta.get('stage', 'queued')}
    if status == 'failed':
        response['error'] = job.meta.get('error', 'Conversion failed. Check that the document and selected operation are supported.')
    return response


@app.get('/jobs/{job_id}/result')
def job_result(job_id: str, authorization: str | None = Header(default=None)) -> FileResponse:
    job = authorized_job(job_id, authorization)
    if job.get_status(refresh=True).value != 'finished':
        raise HTTPException(status_code=409, detail='Result is not ready.')
    result = job.return_value()
    if not isinstance(result, dict) or result.get('filename') not in {'output.pdf', 'output.docx', 'output.xlsx'}:
        raise HTTPException(status_code=404, detail='Result not found.')
    path = JOBS_DIR / job_id / result['filename']
    if not path.is_file() or path.is_symlink():
        raise HTTPException(status_code=404, detail='Result not found.')
    return FileResponse(path, media_type=result['content_type'], filename=result['filename'], headers={'Cache-Control': 'private, no-store', 'X-Content-Type-Options': 'nosniff'})
