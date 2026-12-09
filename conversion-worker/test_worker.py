import hashlib
import zipfile
from types import SimpleNamespace
from unittest.mock import Mock

import pytest
from fastapi.testclient import TestClient

import api
import conversion
import worker


def test_rejects_invalid_pdf_and_unsafe_office_archives(tmp_path):
    source = tmp_path / 'input.pdf'
    source.write_bytes(b'not a pdf')
    with pytest.raises(ValueError, match='not a PDF'):
        conversion.validate_input(source, 'pdf-to-word')
    office = tmp_path / 'input.docx'
    with zipfile.ZipFile(office, 'w') as archive:
        archive.writestr('word/document.xml', '<document/>')
        archive.writestr('word/vbaProject.bin', b'macro')
    with pytest.raises(ValueError, match='Macros'):
        conversion.validate_input(office, 'word-to-pdf')
    with pytest.raises(ValueError, match='does not match'):
        conversion.validate_input(office, 'excel-to-pdf')
    with zipfile.ZipFile(office, 'w') as archive:
        archive.writestr('word/document.xml', '<document/>')
        archive.writestr('word/_rels/document.xml.rels', '<Relationships><Relationship TargetMode="External" Target="file:///etc/passwd"/></Relationships>')
    with pytest.raises(ValueError, match='external references'):
        conversion.validate_input(office, 'word-to-pdf')
    with zipfile.ZipFile(office, 'w') as archive:
        archive.writestr('word/document.xml', '<document/>')
        archive.writestr('../escape', 'bad')
    with pytest.raises(ValueError, match='invalid archive path'):
        conversion.validate_input(office, 'word-to-pdf')


def test_ghostscript_uses_allowlisted_preset_without_shell(tmp_path, monkeypatch):
    (tmp_path / 'input.pdf').write_bytes(b'%PDF-1.7\n')
    commands = []
    def fake_run(args, timeout=200):
        commands.append(args)
        (tmp_path / 'output.pdf').write_bytes(b'%PDF-1.7\noutput')
    monkeypatch.setattr(conversion, 'run_command', fake_run)
    assert conversion.convert('compress-pdf', tmp_path, 'printer').name == 'output.pdf'
    assert '-dSAFER' in commands[0]
    assert '-dPDFSETTINGS=/printer' in commands[0]
    with pytest.raises(ValueError, match='Unsupported compression'):
        conversion.convert('compress-pdf', tmp_path, 'printer; bad')


def test_failed_worker_removes_original(tmp_path, monkeypatch):
    job_id = 'a' * 32
    directory = tmp_path / job_id
    directory.mkdir()
    (directory / 'input.pdf').write_bytes(b'%PDF-test')
    fake_job = SimpleNamespace(meta={}, save_meta=Mock())
    monkeypatch.setattr(worker, 'JOBS_DIR', tmp_path)
    monkeypatch.setattr(worker, 'get_current_job', lambda: fake_job)
    def fail(*args):
        raise ValueError('bad file')
    monkeypatch.setattr(worker, 'convert', fail)
    with pytest.raises(ValueError):
        worker.process_job(job_id, 'pdf-to-word', 'ebook', 'eng')
    assert not (directory / 'input.pdf').exists()


def test_job_capability_and_upload_limits(tmp_path, monkeypatch):
    monkeypatch.setattr(api, 'JOBS_DIR', tmp_path)
    monkeypatch.setattr(api, 'MAX_BYTES', 20)
    fake_queue = SimpleNamespace(count=0, enqueue=Mock())
    monkeypatch.setattr(api, 'queue', fake_queue)
    client = TestClient(api.app)
    created = client.post('/jobs/pdf-to-word', content=b'%PDF-1.7\n')
    assert created.status_code == 202
    data = created.json()
    assert len(data['id']) == 32 and len(data['token']) == 43
    assert fake_queue.enqueue.call_args.kwargs['meta']['token_hash'] == hashlib.sha256(data['token'].encode()).hexdigest()
    assert (tmp_path / data['id'] / 'input.pdf').read_bytes() == b'%PDF-1.7\n'
    too_large = client.post('/jobs/pdf-to-word', content=b'x' * 21)
    assert too_large.status_code == 413
    assert client.post('/jobs/not-supported', content=b'x').status_code == 400
    job = SimpleNamespace(meta={'token_hash': hashlib.sha256(data['token'].encode()).hexdigest(), 'stage': 'queued'}, get_status=lambda refresh: SimpleNamespace(value='queued'))
    monkeypatch.setattr(api.Job, 'fetch', lambda *args, **kwargs: job)
    assert client.get('/jobs/' + data['id']).status_code == 404
    assert client.get('/jobs/' + data['id'], headers={'Authorization': 'Bearer ' + 'x' * 43}).status_code == 404
    assert client.get('/jobs/' + data['id'], headers={'Authorization': 'Bearer ' + data['token']}).json()['status'] == 'queued'
    result_url = '/jobs/' + data['id'] + '/result'
    assert client.get(result_url, headers={'Authorization': 'Bearer ' + data['token']}).status_code == 409
    result_path = tmp_path / data['id'] / 'output.docx'
    result_path.write_bytes(b'converted document')
    job.get_status = lambda refresh: SimpleNamespace(value='finished')
    job.return_value = lambda: {'filename': 'output.docx', 'content_type': 'application/vnd.openxmlformats-officedocument.wordprocessingml.document'}
    assert client.get(result_url, headers={'Authorization': 'Bearer ' + 'x' * 43}).status_code == 404
    downloaded = client.get(result_url, headers={'Authorization': 'Bearer ' + data['token']})
    assert downloaded.status_code == 200
    assert downloaded.content == b'converted document'
    assert downloaded.headers['cache-control'] == 'private, no-store'
