import os
from pathlib import Path

JOBS_DIR = Path(os.environ.get('JOBS_DIR', '/jobs'))
REDIS_URL = os.environ.get('REDIS_URL', 'redis://redis:6379/0')
MAX_BYTES = 50 * 1024 * 1024
MAX_OUTPUT_BYTES = 100 * 1024 * 1024
JOB_TTL = 3600
JOB_TIMEOUT = 240
MAX_QUEUED = 20

OPERATIONS = {
    'pdf-to-word': ('.pdf', '.docx', 'application/vnd.openxmlformats-officedocument.wordprocessingml.document'),
    'pdf-to-excel': ('.pdf', '.xlsx', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'),
    'word-to-pdf': ('.docx', '.pdf', 'application/pdf'),
    'excel-to-pdf': ('.xlsx', '.pdf', 'application/pdf'),
    'powerpoint-to-pdf': ('.pptx', '.pdf', 'application/pdf'),
    'compress-pdf': ('.pdf', '.pdf', 'application/pdf'),
    'ocr-pdf': ('.pdf', '.pdf', 'application/pdf'),
}
