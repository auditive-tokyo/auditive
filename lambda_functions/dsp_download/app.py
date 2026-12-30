"""DSP 製品のダウンロードの登録と、署名付き URL の発行。

メールアドレスとトークンは**ログに出さない**。例外の中身にも入ることがあるので、
ログには例外の種類だけを書き、トレースバックも出さない。

登録用のテーブル（pk / sk）:
    EMAIL#<アドレス> / PRODUCT#<製品>     登録。最後の利用から3年で消える
    EMAIL#<アドレス> / TOKEN#<ハッシュ>   その人のトークンの一覧（削除を頼まれたときに要る）
    EMAIL#<アドレス> / MAIL#<製品>        その製品のメールを最後に送った日時
    TOKEN#<ハッシュ> / TOKEN              トークンから登録を引く
トークンそのものは保存しない。1人がいくつでも持てるので、もう一度登録しても
前のリンクは使える。
"""
import hashlib
import json
import os
import re
import secrets
import time
from datetime import datetime, timezone

import boto3
from botocore.config import Config
from botocore.exceptions import ClientError

# 扱う製品。S3 のフォルダの名前 → 表示名。画面側（src/lib/dspProducts.ts）と合わせる
PRODUCTS = {'boombaby': 'BoomBaby', 'dawcast': 'DawCast'}

REGISTRATIONS_TABLE = os.environ['REGISTRATIONS_TABLE']
RATE_LIMIT_TABLE = os.environ['RATE_LIMIT_TABLE']
DOWNLOADS_BUCKET = os.environ['DOWNLOADS_BUCKET']
ACCOUNT_ID = os.environ['ACCOUNT_ID']  # バケットの持ち主を確かめる
MAIL_FUNCTION = os.environ['MAIL_FUNCTION']

DAY = 24 * 60 * 60
TOKEN_LIFETIME = 365 * DAY
REGISTRATION_LIFETIME = 3 * 365 * DAY  # プライバシーポリシーに書いてある期間
LINK_LIFETIME = 5 * 60
MAIL_INTERVAL = 10 * 60  # 同じアドレスに同じ製品のメールを送る間隔

# 回数の制限: (名前, 回数, 秒)
REGISTER_LIMIT = ('download', 5, 10 * 60)
TOKEN_LIMIT = ('download-token', 60, 10 * 60)
# Zoho の無料プランの上限（1時間に 50〜500 通で変動）より下で止める。
# 問い合わせフォームも同じアカウントから送っている
MAIL_LIMIT = ('download-mail', 40, 60 * 60)

EMAIL_MAX_LENGTH = 254
EMAIL_PATTERN = re.compile(
    r"[a-z0-9.!#$%&'*+/=?^_`{|}~-]{1,64}"
    r'@(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z][a-z0-9-]{0,61}[a-z0-9]'
)
MANIFEST_MAX_BYTES = 16 * 1024

ALLOWED_ORIGINS = ('https://auditive.tokyo', 'http://localhost:5173')

_CONFIG = Config(connect_timeout=3, read_timeout=5, retries={'max_attempts': 2})
_REGION = os.environ.get('AWS_REGION', 'ap-northeast-1')
_dynamodb = boto3.client('dynamodb', config=_CONFIG)
_lambda = boto3.client('lambda', config=_CONFIG)
_s3 = boto3.client(
    's3',
    # 署名付き URL を、リダイレクトの要らないリージョンのアドレスで作る
    endpoint_url=f'https://s3.{_REGION}.amazonaws.com',
    config=_CONFIG.merge(
        Config(signature_version='s3v4', s3={'addressing_style': 'virtual'})
    ),
)


class ApiError(Exception):
    """画面に返すエラー。code は画面側が見分けるためのもの。"""

    def __init__(self, status, code):
        super().__init__(code)
        self.status = status
        self.code = code


INVALID_TOKEN = (404, 'invalid_token')
UNAVAILABLE = (503, 'unavailable')


def _now():
    return int(time.time())


def _iso(seconds):
    return datetime.fromtimestamp(seconds, timezone.utc).isoformat()


def _hash(token):
    return hashlib.sha256(token.encode()).hexdigest()


def _is_conditional_failure(error):
    return error.response['Error']['Code'] == 'ConditionalCheckFailedException'


# ── 回数の制限 ────────────────────────────────────────────────────────

def _within_limit(limit, subject=''):
    """区切った時間ごとに数える。

    時間の区切りをキーに入れるのは、TTL による削除が数日遅れることがあるため
    （1つのキーを使い回すと、消えるまで回数が戻らない）。
    """
    name, count, seconds = limit
    now = _now()
    window = now // seconds
    result = _dynamodb.update_item(
        TableName=RATE_LIMIT_TABLE,
        Key={'ip': {'S': f'{name}#{subject}#{window}'}},
        UpdateExpression='ADD #count :one SET #ttl = :ttl',
        ExpressionAttributeNames={'#count': 'count', '#ttl': 'ttl'},
        ExpressionAttributeValues={
            ':one': {'N': '1'},
            ':ttl': {'N': str((window + 1) * seconds)},
        },
        ReturnValues='UPDATED_NEW',
    )
    return int(result['Attributes']['count']['N']) <= count


# ── トークンと登録 ────────────────────────────────────────────────────

def _token_items(token, kind, email, product, expires_at):
    hashed = _hash(token)
    return [
        {
            'pk': {'S': f'TOKEN#{hashed}'},
            'sk': {'S': 'TOKEN'},
            'kind': {'S': kind},
            'email': {'S': email},
            'product': {'S': product},
            'expires_at': {'N': str(expires_at)},
        },
        {
            'pk': {'S': f'EMAIL#{email}'},
            'sk': {'S': f'TOKEN#{hashed}'},
            'expires_at': {'N': str(expires_at)},
        },
    ]


def _find_token(body, kind):
    """トークンを確かめて (メールアドレス, 製品) を返す。種類が違うものは通さない。"""
    token = body.get('token')
    if not isinstance(token, str) or not 20 <= len(token) <= 100:
        raise ApiError(*INVALID_TOKEN)
    item = _dynamodb.get_item(
        TableName=REGISTRATIONS_TABLE,
        Key={'pk': {'S': f'TOKEN#{_hash(token)}'}, 'sk': {'S': 'TOKEN'}},
        ConsistentRead=True,
    ).get('Item')
    if (
        not item
        or item['kind']['S'] != kind
        # TTL で消えるのは期限から数日あとになることがある
        or int(item['expires_at']['N']) <= _now()
    ):
        raise ApiError(*INVALID_TOKEN)
    return item['email']['S'], item['product']['S']


def _registration_key(email, product):
    return {'pk': {'S': f'EMAIL#{email}'}, 'sk': {'S': f'PRODUCT#{product}'}}


def _touch_registration(email, product, update, values):
    """今ある登録を更新し、保存期間を延ばす。登録が消えていれば、トークンも無効とみなす。"""
    now = _now()
    try:
        _dynamodb.update_item(
            TableName=REGISTRATIONS_TABLE,
            Key=_registration_key(email, product),
            UpdateExpression=f'{update}, last_used_at = :now, expires_at = :expires',
            ConditionExpression='attribute_exists(pk)',
            ExpressionAttributeValues={
                ':now': {'S': _iso(now)},
                ':expires': {'N': str(now + REGISTRATION_LIFETIME)},
                **values,
            },
        )
    except ClientError as error:
        if _is_conditional_failure(error):
            raise ApiError(*INVALID_TOKEN) from None
        raise


def _save_registration(email, product, wants_news):
    """登録を保存し、(ダウンロード用, お知らせの確認用) のトークンを返す。

    もう一度登録したときは、最初の日時を残して新しいトークンを足す。お知らせの
    チェックが無くても、前の希望は取り消さない（他人が取り消せてしまうため）。
    """
    now = _now()
    token_expires = now + TOKEN_LIFETIME
    download_token = secrets.token_urlsafe(32)
    news_token = secrets.token_urlsafe(32) if wants_news else None

    update = (
        'SET email = :email, product = :product, last_used_at = :now, '
        'expires_at = :expires, created_at = if_not_exists(created_at, :now)'
    )
    if wants_news:
        update += ', news_requested_at = :now'
    items = _token_items(download_token, 'download', email, product, token_expires)
    if news_token:
        items += _token_items(news_token, 'news', email, product, token_expires)

    _dynamodb.transact_write_items(
        TransactItems=[
            {
                'Update': {
                    'TableName': REGISTRATIONS_TABLE,
                    'Key': _registration_key(email, product),
                    'UpdateExpression': update,
                    'ExpressionAttributeValues': {
                        ':email': {'S': email},
                        ':product': {'S': product},
                        ':now': {'S': _iso(now)},
                        ':expires': {'N': str(now + REGISTRATION_LIFETIME)},
                    },
                }
            },
            *(
                {'Put': {'TableName': REGISTRATIONS_TABLE, 'Item': item}}
                for item in items
            ),
        ]
    )
    return download_token, news_token


# ── メール ────────────────────────────────────────────────────────────

def _may_send_mail(email, product):
    """同じアドレスには製品ごとに間隔を空け、全体でも1時間の数を抑える。"""
    now = _now()
    try:
        _dynamodb.put_item(
            TableName=REGISTRATIONS_TABLE,
            Item={
                'pk': {'S': f'EMAIL#{email}'},
                'sk': {'S': f'MAIL#{product}'},
                'sent_at': {'N': str(now)},
                'expires_at': {'N': str(now + DAY)},
            },
            ConditionExpression='attribute_not_exists(pk) OR sent_at <= :limit',
            ExpressionAttributeValues={':limit': {'N': str(now - MAIL_INTERVAL)}},
        )
    except ClientError as error:
        if _is_conditional_failure(error):
            return False
        raise
    if not _within_limit(MAIL_LIMIT):
        print('Mail skipped: hourly limit reached')
        return False
    return True


def _request_mail(email, product, download_token, news_token):
    """別の Lambda に頼んで、終わりを待たない。送れなくても登録は成功させる。"""
    try:
        if not _may_send_mail(email, product):
            return
        _lambda.invoke(
            FunctionName=MAIL_FUNCTION,
            InvocationType='Event',
            Payload=json.dumps({
                'email': email,
                'product': product,
                'productName': PRODUCTS[product],
                'downloadToken': download_token,
                'newsToken': news_token,
            }),
        )
    except Exception as error:  # どんな失敗でも、ダウンロードは続けられるように
        print(f'Mail request failed: {type(error).__name__}')


# ── 最新版 ────────────────────────────────────────────────────────────

def _latest(product):
    """`<製品>/latest.json` を読む。まだ無い・中身がおかしいときは「準備中」にする。"""
    try:
        body = _s3.get_object(
            Bucket=DOWNLOADS_BUCKET,
            Key=f'{product}/latest.json',
            ExpectedBucketOwner=ACCOUNT_ID,
        )['Body'].read(MANIFEST_MAX_BYTES)
        manifest = json.loads(body)
        key = manifest['key']
    except (ClientError, ValueError, KeyError, TypeError) as error:
        # 一覧の権限が無いので、ファイルが無いときも AccessDenied になる
        print(f'latest.json for {product} is not available: {type(error).__name__}')
        raise ApiError(*UNAVAILABLE) from None
    # 別の製品のファイルを配ってしまわないように
    if not isinstance(key, str) or not key.startswith(f'{product}/') or '..' in key:
        print(f'latest.json for {product} has an unexpected key')
        raise ApiError(*UNAVAILABLE)
    return manifest


# ── エンドポイント ────────────────────────────────────────────────────

def handle_register(body, ip):
    if not _within_limit(REGISTER_LIMIT, ip):
        raise ApiError(429, 'rate_limited')
    product = body.get('product')
    if not isinstance(product, str) or product not in PRODUCTS:
        raise ApiError(400, 'unknown_product')
    email = body.get('email')
    email = email.strip().lower() if isinstance(email, str) else ''
    if len(email) > EMAIL_MAX_LENGTH or not EMAIL_PATTERN.fullmatch(email):
        raise ApiError(400, 'invalid_email')

    download_token, news_token = _save_registration(
        email, product, wants_news=body.get('news') is True
    )
    _request_mail(email, product, download_token, news_token)
    # 前に登録があったか、メールを送ったかは返さない。お知らせの確認用のトークンも
    # 返さない（メールを受け取った人だけが確認できるように）
    return {'token': download_token}


def handle_info(body, _ip):
    _, product = _find_token(body, 'download')
    manifest = _latest(product)
    return {
        'product': product,
        'version': manifest.get('version'),
        'size': manifest.get('size'),
        'sha256': manifest.get('sha256'),
        'minMacos': manifest.get('min_macos'),
        'arch': manifest.get('arch'),
        'releasedAt': manifest.get('released_at'),
    }


def handle_link(body, _ip):
    email, product = _find_token(body, 'download')
    key = _latest(product)['key']
    try:
        _s3.head_object(
            Bucket=DOWNLOADS_BUCKET, Key=key, ExpectedBucketOwner=ACCOUNT_ID
        )
    except ClientError:
        print(f'File in latest.json for {product} is not available')
        raise ApiError(*UNAVAILABLE) from None

    _touch_registration(
        email, product,
        'SET last_download_at = :now, '
        'download_count = if_not_exists(download_count, :zero) + :one',
        {':zero': {'N': '0'}, ':one': {'N': '1'}},
    )
    filename = re.sub(r'[^\w.+-]', '_', key.rsplit('/', 1)[-1])
    url = _s3.generate_presigned_url(
        'get_object',
        Params={
            'Bucket': DOWNLOADS_BUCKET,
            'Key': key,
            'ResponseContentDisposition': f'attachment; filename="{filename}"',
        },
        ExpiresIn=LINK_LIFETIME,
    )
    return {'url': url}


def handle_confirm_news(body, _ip):
    email, product = _find_token(body, 'news')
    _touch_registration(email, product, 'SET news_confirmed_at = :now', {})
    return {'product': product}


ROUTES = {
    '/downloads': handle_register,
    '/downloads/info': handle_info,
    '/downloads/link': handle_link,
    '/downloads/news': handle_confirm_news,
}


def _parse_body(event):
    try:
        body = json.loads(event.get('body') or '{}')
    except ValueError:
        body = None
    if not isinstance(body, dict):
        raise ApiError(400, 'invalid_body')
    return body


def _dispatch(event):
    handler = ROUTES.get(event.get('resource'))
    if not handler:
        raise ApiError(404, 'not_found')
    ip = ((event.get('requestContext') or {}).get('identity') or {}).get('sourceIp')
    ip = ip or 'unknown'
    body = _parse_body(event)
    if handler is not handle_register and not _within_limit(TOKEN_LIMIT, ip):
        raise ApiError(429, 'rate_limited')
    return handler(body, ip)


def lambda_handler(event, _context):
    try:
        status, result = 200, _dispatch(event)
    except ApiError as error:
        status, result = error.status, {'code': error.code}
    except Exception as error:  # トレースバックに中身が出ないように、ここで止める
        print(f"Unexpected error in {event.get('resource')}: {type(error).__name__}")
        status, result = 500, {'code': 'server_error'}

    headers = event.get('headers') or {}
    origin = headers.get('origin') or headers.get('Origin')
    return {
        'statusCode': status,
        'headers': {
            'Content-Type': 'application/json',
            'Cache-Control': 'no-store',
            'Access-Control-Allow-Origin':
                origin if origin in ALLOWED_ORIGINS else ALLOWED_ORIGINS[0],
        },
        'body': json.dumps(result),
    }
