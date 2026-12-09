import shutil
from redis import Redis
from rq import Queue, Worker, get_current_job

from config import JOBS_DIR, OPERATIONS, REDIS_URL
from conversion import convert, validate_input


def process_job(job_id: str, operation: str, preset: str, language: str) -> dict:
    job = get_current_job()
    directory = JOBS_DIR / job_id
    try:
        job.meta['stage'] = 'analyzing'
        job.save_meta()
        validate_input(directory / ('input' + OPERATIONS[operation][0]), operation)
        job.meta['stage'] = 'converting'
        job.save_meta()
        output = convert(operation, directory, preset, language)
        job.meta['stage'] = 'finalizing'
        job.save_meta()
        return {'filename': output.name, 'content_type': OPERATIONS[operation][2]}
    except ValueError as exc:
        safe_errors = {
            'No tables detected; a spreadsheet was not created.',
            'Office documents with external references are not supported.',
            'Macros, external workbook links and embedded objects are not supported.',
            'Office document does not match the selected operation.',
            'Input is not a PDF document.',
            'Input must be an OOXML Office document.',
            'PDF exceeds the 500-page limit.',
        }
        if str(exc) in safe_errors:
            job.meta['error'] = str(exc)
            job.save_meta()
        raise
    finally:
        for path in directory.glob('input.*'):
            path.unlink(missing_ok=True)
        shutil.rmtree(directory / 'lo-profile', ignore_errors=True)


if __name__ == '__main__':
    connection = Redis.from_url(REDIS_URL)
    Worker([Queue('conversions', connection=connection)], connection=connection).work()
