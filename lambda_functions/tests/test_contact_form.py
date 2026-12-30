import json

from conftest import load


def test_limit_resets_and_event_is_not_logged(aws, monkeypatch, capsys):
    app = load('contact_form')
    now = [1_800_000_000]
    monkeypatch.setattr(app.time, 'time', lambda: now[0])

    class FakeSmtp:
        def __init__(self, *_args): pass
        def __enter__(self): return self
        def __exit__(self, *_args): return False
        def login(self, *_args): pass
        def sendmail(self, *_args): pass

    monkeypatch.setattr(app.smtplib, 'SMTP_SSL', FakeSmtp)

    def send():
        return app.lambda_handler({
            'requestContext': {'identity': {'sourceIp': '192.0.2.1'}},
            'body': json.dumps(
                {'name': 'N', 'email': 'someone@example.com', 'message': 'hi'}
            ),
        }, None)['statusCode']

    assert [send() for _ in range(4)] == [200, 200, 200, 429]
    now[0] += 60
    assert send() == 200
    assert 'someone@example.com' not in ''.join(capsys.readouterr())
