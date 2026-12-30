import smtplib
import traceback

import pytest

from conftest import load

EVENT = {
    'email': 'someone@example.com',
    'product': 'boombaby',
    'productName': 'BoomBaby',
    'downloadToken': 'DOWNLOAD-TOKEN',
    'newsToken': 'NEWS-TOKEN',
}


class FakeSmtp:
    sent = []
    error = None

    def __init__(self, *_args, **_kwargs):
        pass

    def __enter__(self):
        return self

    def __exit__(self, *_args):
        return False

    def login(self, *_args):
        pass

    def send_message(self, message):
        if self.error:
            raise self.error
        self.sent.append(message)


@pytest.fixture
def app(monkeypatch):
    app = load('dsp_mail')
    monkeypatch.setattr(app.smtplib, 'SMTP_SSL', FakeSmtp)
    monkeypatch.setattr(FakeSmtp, 'sent', [])
    monkeypatch.setattr(FakeSmtp, 'error', None)
    return app


def test_mail_has_site_links_only(app):
    app.lambda_handler(EVENT, None)
    [message] = FakeSmtp.sent
    text = message.get_content()
    assert message['To'] == EVENT['email']
    assert 'https://auditive.tokyo/?p=download#t=boombaby.DOWNLOAD-TOKEN' in text
    assert 'https://auditive.tokyo/?p=download#news=boombaby.NEWS-TOKEN' in text
    assert 'amazonaws.com' not in text


def test_no_confirmation_link_without_news(app):
    app.lambda_handler({**EVENT, 'newsToken': None}, None)
    assert '#news=' not in FakeSmtp.sent[0].get_content()


def test_failure_does_not_log_the_address(app, monkeypatch, capsys):
    refused = smtplib.SMTPRecipientsRefused({EVENT['email']: (550, b'no such user')})
    monkeypatch.setattr(FakeSmtp, 'error', refused)
    with pytest.raises(RuntimeError) as raised:
        app.lambda_handler(EVENT, None)
    # Lambda は失敗のトレースバックをログに出す
    output = ''.join(capsys.readouterr()) + ''.join(
        traceback.format_exception(raised.value)
    )
    assert 'SMTPRecipientsRefused' in output
    for secret in (EVENT['email'], 'DOWNLOAD-TOKEN', 'NEWS-TOKEN'):
        assert secret not in output
