import json
import re

import boto3
import pytest
from botocore.exceptions import ClientError

from conftest import REGION, load

EMAIL = 'someone@example.com'
KEY = 'boombaby/0.9.2-beta/BoomBaby-0.9.2-beta-macOS.pkg'
YEAR = 365 * 24 * 60 * 60


class Site:
    """画面の代わりに API を呼ぶ。時刻と、メールの依頼の記録も持つ。"""

    def __init__(self, app, monkeypatch):
        self.app = app
        self.now = 1_800_000_000
        self.mails = []
        monkeypatch.setattr(app, '_now', lambda: self.now)
        monkeypatch.setattr(app, '_lambda', self)

    def invoke(self, FunctionName, InvocationType, Payload):
        assert (FunctionName, InvocationType) == ('mail', 'Event')
        self.mails.append(json.loads(Payload))

    def post(self, path, body, ip='192.0.2.1', raw=None):
        response = self.app.lambda_handler({
            'resource': path,
            'headers': {'origin': 'https://auditive.tokyo'},
            'requestContext': {'identity': {'sourceIp': ip}},
            'body': raw if raw is not None else json.dumps(body),
        }, None)
        return response['statusCode'], json.loads(response['body'])

    def register(self, email=EMAIL, ip='192.0.2.1', **extra):
        return self.post(
            '/downloads', {'product': 'boombaby', 'email': email, **extra}, ip
        )


@pytest.fixture
def site(aws, monkeypatch):
    return Site(load('dsp_download'), monkeypatch)


def items():
    table = boto3.resource('dynamodb', region_name=REGION).Table('registrations')
    return table.scan()['Items']


def registration(email=EMAIL):
    table = boto3.resource('dynamodb', region_name=REGION).Table('registrations')
    return table.get_item(
        Key={'pk': f'EMAIL#{email}', 'sk': 'PRODUCT#boombaby'}
    ).get('Item')


def release(manifest=None, upload_file=True):
    s3 = boto3.client('s3', region_name=REGION)
    if upload_file:
        s3.put_object(Bucket='downloads', Key=KEY, Body=b'pkg')
    s3.put_object(Bucket='downloads', Key='boombaby/latest.json', Body=json.dumps(
        manifest or {
            'version': '0.9.2-beta', 'key': KEY, 'size': 5104090, 'sha256': 'abc',
            'min_macos': '11.0', 'arch': 'arm64', 'released_at': '2027-01-01T00:00:00Z',
        }
    ))


# ── 登録 ──────────────────────────────────────────────────────────────

def test_register_then_download(site):
    release()
    status, body = site.register(' Someone@Example.COM ')
    assert status == 200
    assert list(body) == ['token']
    assert registration()['email'] == EMAIL  # 小文字にそろえる

    status, info = site.post('/downloads/info', body)
    assert status == 200
    assert info['version'] == '0.9.2-beta'
    assert EMAIL not in json.dumps(info)

    status, link = site.post('/downloads/link', body)
    assert status == 200
    assert link['url'].startswith(
        f'https://downloads.s3.{REGION}.amazonaws.com/{KEY}?'
    )
    assert 'X-Amz-Expires=300' in link['url']
    assert registration()['download_count'] == 1
    assert registration()['last_download_at']


def test_token_is_stored_only_as_hash(site):
    _, body = site.register(news=True)
    stored = json.dumps(items(), default=str)
    assert body['token'] not in stored
    assert site.mails[0]['newsToken'] not in stored


@pytest.mark.parametrize('email', [
    '', None, 5, 'nope', 'a@b', 'a b@example.com', 'a@example.com\nBcc: x@example.com',
    'a@-example.com', 'a@example..com', 'x' * 65 + '@example.com',
    'a@' + 'b.' * 130 + 'com',
])
def test_invalid_email(site, email):
    assert site.register(email) == (400, {'code': 'invalid_email'})
    assert items() == []


@pytest.mark.parametrize('product', [None, 'other', '../boombaby', ['boombaby']])
def test_unknown_product(site, product):
    assert site.register(product=product) == (400, {'code': 'unknown_product'})


@pytest.mark.parametrize('raw', ['', '{', '[]', '"text"'])
def test_invalid_body(site, raw):
    status, _ = site.post('/downloads', None, raw=raw)
    assert status == 400


def test_second_registration_looks_the_same_and_keeps_the_first_link(site):
    release()
    first_status, first = site.register()
    created_at = registration()['created_at']
    site.now += 3600
    second_status, second = site.register()

    assert (second_status, list(second)) == (first_status, list(first))
    assert second['token'] != first['token']
    assert registration()['created_at'] == created_at
    for body in (first, second):
        assert site.post('/downloads/link', body)[0] == 200
    assert registration()['download_count'] == 2


# ── トークン ──────────────────────────────────────────────────────────

@pytest.mark.parametrize('token', [None, '', 'short', 'x' * 43, 'x' * 1000, {'a': 1}])
def test_wrong_token(site, token):
    release()
    for path in ('/downloads/info', '/downloads/link', '/downloads/news'):
        assert site.post(path, {'token': token}) == (404, {'code': 'invalid_token'})


def test_expired_token(site):
    release()
    _, body = site.register()
    site.now += YEAR  # TTL で消える前でも、期限が来たら使えない
    assert site.post('/downloads/link', body) == (404, {'code': 'invalid_token'})


def test_token_stops_working_when_registration_is_deleted(site):
    release()
    _, body = site.register()
    boto3.resource('dynamodb', region_name=REGION).Table('registrations').delete_item(
        Key={'pk': f'EMAIL#{EMAIL}', 'sk': 'PRODUCT#boombaby'}
    )
    assert site.post('/downloads/link', body) == (404, {'code': 'invalid_token'})
    assert registration() is None  # 消した登録が、中身の無い形で戻らない


def test_using_the_link_extends_the_retention(site):
    release()
    _, body = site.register()
    before = registration()['expires_at']
    assert before == site.now + 3 * YEAR
    site.now += 100
    site.post('/downloads/link', body)
    assert registration()['expires_at'] == before + 100


# ── お知らせ ──────────────────────────────────────────────────────────

def test_news_needs_the_token_sent_by_mail(site):
    _, body = site.register(news=True)
    assert list(body) == ['token']  # 確認用のトークンは画面に返さない
    assert registration()['news_requested_at']

    # 画面に返したトークンでは確認できない
    assert site.post('/downloads/news', body)[0] == 404
    assert 'news_confirmed_at' not in registration()

    news = {'token': site.mails[0]['newsToken']}
    assert site.post('/downloads/news', news) == (200, {'product': 'boombaby'})
    assert registration()['news_confirmed_at']
    # 逆に、確認用のトークンではダウンロードできない
    assert site.post('/downloads/link', news)[0] == 404


@pytest.mark.parametrize('news', [False, None, 'true', 1])
def test_news_is_off_unless_checked(site, news):
    site.register(news=news)
    assert 'news_requested_at' not in registration()
    assert site.mails[0]['newsToken'] is None


def test_registering_without_news_does_not_cancel_it(site):
    site.register(news=True)
    site.register()
    assert registration()['news_requested_at']


# ── 回数の制限とメール ────────────────────────────────────────────────

def test_register_limit_per_ip_resets(site):
    for _ in range(5):
        assert site.register()[0] == 200
    assert site.register() == (429, {'code': 'rate_limited'})
    assert site.register(ip='192.0.2.2')[0] == 200
    site.now += 600  # 古い記録が消えていなくても、時間が来たら戻る
    assert site.register()[0] == 200


def test_rate_limit_key_does_not_collide_with_contact_form(site):
    site.register()
    table = boto3.resource('dynamodb', region_name=REGION).Table('rate-limit')
    keys = [item['ip'] for item in table.scan()['Items']]
    assert keys and all(key.startswith('download') for key in keys)


def test_mail_interval_per_address(site):
    site.register()
    site.now += 599
    assert site.register()[0] == 200
    site.register('other@example.com')
    assert [mail['email'] for mail in site.mails] == [EMAIL, 'other@example.com']
    site.now += 1
    site.register()
    assert len(site.mails) == 3


def test_mail_interval_is_separate_for_each_product(site):
    for product in ('boombaby', 'dawcast', 'boombaby', 'dawcast'):
        assert site.register(product=product)[0] == 200
    assert [mail['productName'] for mail in site.mails] == ['BoomBaby', 'DawCast']


def test_hourly_mail_limit_does_not_stop_registration(site):
    for i in range(45):
        assert site.register(f'user{i}@example.com', ip=f'192.0.2.{i}')[0] == 200
    assert len(site.mails) == 40


def test_mail_failure_does_not_stop_download(site, monkeypatch, capsys):
    release()

    class Broken:
        def invoke(self, **_kwargs):
            raise RuntimeError(f'failed for {EMAIL}')

    monkeypatch.setattr(site.app, '_lambda', Broken())
    status, body = site.register()
    assert status == 200
    assert site.post('/downloads/link', body)[0] == 200
    assert EMAIL not in capsys.readouterr().out


# ── 最新版 ────────────────────────────────────────────────────────────

def test_no_release_yet(site):
    _, body = site.register()
    for path in ('/downloads/info', '/downloads/link'):
        assert site.post(path, body) == (503, {'code': 'unavailable'})


@pytest.mark.parametrize('manifest', [
    {'version': '1'},
    ['boombaby/x.pkg'],
    {'key': 5},
    {'key': 'dawcast/1.0/DawCast.pkg'},
    {'key': 'boombaby/../dawcast/1.0/DawCast.pkg'},
    {'key': 'boombaby-evil/x.pkg'},
])
def test_bad_manifest(site, manifest):
    release(manifest)
    _, body = site.register()
    assert site.post('/downloads/link', body) == (503, {'code': 'unavailable'})


def test_manifest_points_to_a_missing_file(site):
    release(upload_file=False)
    _, body = site.register()
    assert site.post('/downloads/link', body) == (503, {'code': 'unavailable'})
    assert 'download_count' not in registration()


# ── ログ ──────────────────────────────────────────────────────────────

def test_nothing_personal_is_logged(site, monkeypatch, capsys):
    release()
    _, body = site.register(news=True)
    site.post('/downloads/info', body)
    site.post('/downloads/link', body)
    site.post('/downloads/news', {'token': site.mails[0]['newsToken']})

    def fail(*_args, **_kwargs):
        raise ClientError({'Error': {'Code': 'X', 'Message': EMAIL}}, 'UpdateItem')

    monkeypatch.setattr(site.app, '_save_registration', fail)
    assert site.register() == (500, {'code': 'server_error'})

    output = ''.join(capsys.readouterr())
    assert re.search('Unexpected error', output)
    for secret in (EMAIL, body['token'], site.mails[0]['newsToken']):
        assert secret not in output


def test_cors_and_no_store(site):
    def headers(origin):
        return site.app.lambda_handler(
            {'resource': '/downloads', 'headers': {'origin': origin}, 'body': '{}'}, None
        )['headers']

    assert headers('http://localhost:5173')['Access-Control-Allow-Origin'] == 'http://localhost:5173'
    assert headers('https://evil.example')['Access-Control-Allow-Origin'] == 'https://auditive.tokyo'
    assert headers('https://auditive.tokyo')['Cache-Control'] == 'no-store'
