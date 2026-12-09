import fakeredis
from fastapi.testclient import TestClient
from rq import Queue, SimpleWorker

import api
import worker
from test_real_conversion import make_table_pdf


def test_real_queue_conversion_and_capability_isolation(tmp_path, monkeypatch):
    redis = fakeredis.FakeRedis()
    queue = Queue('conversions', connection=redis)
    monkeypatch.setattr(api, 'redis', redis)
    monkeypatch.setattr(api, 'queue', queue)
    monkeypatch.setattr(api, 'JOBS_DIR', tmp_path)
    monkeypatch.setattr(worker, 'JOBS_DIR', tmp_path)
    sample = tmp_path / 'sample.pdf'
    make_table_pdf(sample)
    client = TestClient(api.app)
    created = client.post('/jobs/pdf-to-excel', content=sample.read_bytes())
    assert created.status_code == 202
    data = created.json()
    url = '/jobs/' + data['id']
    headers = {'Authorization': 'Bearer ' + data['token']}
    assert client.get(url, headers=headers).json()['status'] == 'queued'
    assert client.get(url + '/result', headers={'Authorization': 'Bearer ' + 'x' * 43}).status_code == 404
    SimpleWorker([queue], connection=redis).work(burst=True)
    assert client.get(url, headers=headers).json()['status'] == 'finished'
    response = client.get(url + '/result', headers=headers)
    assert response.status_code == 200
    assert response.content.startswith(b'PK\x03\x04')
    assert not (tmp_path / data['id'] / 'input.pdf').exists()
    assert response.headers['cache-control'] == 'private, no-store'


def test_cors_is_limited_to_explicit_origin():
    origin = 'https://giantpdf.example'
    api.allowed_origins.append(origin)
    try:
        client = TestClient(api.app)
        headers = {'Access-Control-Request-Method': 'POST', 'Access-Control-Request-Headers': 'content-type'}
        allowed = client.options('/jobs/pdf-to-word', headers={**headers, 'Origin': origin})
        denied = client.options('/jobs/pdf-to-word', headers={**headers, 'Origin': 'https://attacker.example'})
        assert allowed.status_code == 200
        assert allowed.headers['access-control-allow-origin'] == origin
        assert denied.status_code == 400
        assert 'access-control-allow-origin' not in denied.headers
    finally:
        api.allowed_origins.remove(origin)
