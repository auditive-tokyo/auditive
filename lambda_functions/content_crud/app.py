import os
import re
import json
import uuid
import socket
import ipaddress
import http.client
import urllib.request
from html.parser import HTMLParser
from urllib.parse import urljoin, urlsplit
import boto3
from botocore.config import Config
from datetime import datetime, timezone

_BOTO_CONFIG = Config(connect_timeout=5, read_timeout=10)

dynamodb = boto3.resource('dynamodb', config=_BOTO_CONFIG)
s3_client = boto3.client('s3', config=_BOTO_CONFIG)
ACCOUNT_ID = boto3.client('sts', config=_BOTO_CONFIG).get_caller_identity()['Account']

CONTENT_TABLE = os.environ.get('CONTENT_TABLE', 'auditive-content-table')
SITE_CONFIG_TABLE = os.environ.get('SITE_CONFIG_TABLE', 'auditive-site-config')
S3_BUCKET = os.environ.get('CONTENT_BUCKET', 'auditive-content-bucket')
MEDIA_BUCKET = os.environ.get('MEDIA_BUCKET', '')
MEDIA_BASE_URL = os.environ.get('MEDIA_BASE_URL', '').rstrip('/')
CONTENT_TYPE_JSON = 'application/json'

# ページの URL（`?p=<親の slug>/<slug>`）に使う。親子は URL を組み立てるときに
# 付けるので、slug 自体は `/` を含まない1区切り。ページの特定は最後の区切りだけで
# 行うため、親メニューを含めて**サイト全体で一意**でなければならない。
# 静的メニュー名と同じ slug は、`?p=contact` などとぶつかるので使わせない
# （フロントの `src/lib/pagePath.ts` と同じ規則）。
SLUG_PATTERN = re.compile(r'^[a-z0-9]+(?:-[a-z0-9]+)*$')
SLUG_MAX_LENGTH = 64
RESERVED_SLUGS = {'contact', 'create', 'download', 'login', 'privacy'}

ALLOWED_ORIGINS = [
    'https://auditive-tokyo.github.io',
    'https://auditive.tokyo',
    'http://localhost:5173',
]
_DEFAULT_ORIGIN = ALLOWED_ORIGINS[0]
_request_origin = _DEFAULT_ORIGIN


def _get_allowed_origin(event):
    headers = event.get('headers') or {}
    origin = headers.get('origin') or headers.get('Origin', '')
    return origin if origin in ALLOWED_ORIGINS else _DEFAULT_ORIGIN


def make_response(status_code, body):
    return {
        'statusCode': status_code,
        'headers': {
            'Access-Control-Allow-Origin': _request_origin,
            'Access-Control-Allow-Headers': 'Content-Type,Authorization',
            'Access-Control-Allow-Methods': 'GET,POST,PUT,DELETE,OPTIONS',
            'Content-Type': CONTENT_TYPE_JSON,
        },
        'body': json.dumps(body, ensure_ascii=False, default=str),
    }


def _scan_all(table, **kwargs):
    """1MB で打ち切られる scan をページ送りして全件返す。"""
    items = []
    while True:
        result = table.scan(**kwargs)
        items.extend(result.get('Items', []))
        if 'LastEvaluatedKey' not in result:
            return items
        kwargs['ExclusiveStartKey'] = result['LastEvaluatedKey']


def _parent_menu_children(content):
    """親メニューなら子ページの ID のリストを、そうでなければ None を返す。

    親メニューは、本文に `{"isParentMenu": true, "children": [...]}` を持つページ。
    """
    try:
        data = json.loads(content or '')
    except (json.JSONDecodeError, TypeError):
        return None
    if not isinstance(data, dict) or data.get('isParentMenu') is not True:
        return None
    children = data.get('children')
    return [c for c in children if isinstance(c, str)] if isinstance(children, list) else []


def _public_entry(item):
    """公開一覧の1件。本文は載せないが、親メニューの親子関係は載せる。

    以前は本文ごと落としていたので、ログインしていない訪問者には親メニューが
    普通のページに見えていた（親子の判定が本文の JSON を読んでいたため）。
    URL を `親/子` で組み立てるのにも親子関係が要る。
    """
    entry = {k: v for k, v in item.items() if k != 'content'}
    children = _parent_menu_children(item.get('content'))
    if children is not None:
        entry['isParentMenu'] = True
        entry['children'] = children
    return entry


def _slug_error(slug):
    """slug が使えない理由を返す。使えるなら None。"""
    if len(slug) > SLUG_MAX_LENGTH:
        return f'Slug must be at most {SLUG_MAX_LENGTH} characters'
    if not SLUG_PATTERN.match(slug):
        return 'Slug may contain only lowercase letters, digits and single hyphens'
    if slug in RESERVED_SLUGS:
        return f'Slug "{slug}" is reserved'
    return None


def _slug_taken(slug, exclude_id=None):
    table = dynamodb.Table(CONTENT_TABLE)
    items = _scan_all(
        table,
        ProjectionExpression='#id, #slug',
        ExpressionAttributeNames={'#id': 'id', '#slug': 'slug'},
    )
    return any(i.get('slug') == slug and i.get('id') != exclude_id for i in items)


def _check_slug(slug, exclude_id=None):
    """slug が使えなければエラーのレスポンスを、使えれば None を返す。"""
    error = _slug_error(slug)
    if error:
        return make_response(400, {'message': error})
    if _slug_taken(slug, exclude_id):
        return make_response(409, {'message': f'Slug "{slug}" is already in use'})
    return None


def regenerate_contents_list():
    """Scan DynamoDB and write the published contents index to S3."""
    table = dynamodb.Table(CONTENT_TABLE)
    items = _scan_all(table)
    published = [
        _public_entry(item)
        for item in items
        if item.get('status') == 'PUBLISHED'
    ]
    s3_client.put_object(
        Bucket=S3_BUCKET,
        Key='contents-list.json',
        Body=json.dumps(published, ensure_ascii=False, default=str),
        ContentType=CONTENT_TYPE_JSON,
        ExpectedBucketOwner=ACCOUNT_ID,
    )


def sync_content_to_s3(item):
    """Write content markdown to S3 when PUBLISHED, delete when DRAFT."""
    content_id = item['id']
    if item.get('status') == 'PUBLISHED':
        s3_client.put_object(
            Bucket=S3_BUCKET,
            Key=f'contents/{content_id}.md',
            Body=item.get('content', ''),
            ContentType='text/markdown',
            ExpectedBucketOwner=ACCOUNT_ID,
        )
    else:
        try:
            s3_client.delete_object(Bucket=S3_BUCKET, Key=f'contents/{content_id}.md', ExpectedBucketOwner=ACCOUNT_ID)
        except Exception as exc:
            print(f"S3 delete skipped: {exc}")


def handle_list_contents():
    table = dynamodb.Table(CONTENT_TABLE)
    return make_response(200, _scan_all(table))


def handle_get_content(content_id):
    table = dynamodb.Table(CONTENT_TABLE)
    result = table.get_item(Key={'id': content_id})
    item = result.get('Item')
    if not item:
        return make_response(404, {'message': 'Content not found'})
    return make_response(200, item)


def handle_create_content(body):
    table = dynamodb.Table(CONTENT_TABLE)
    now = datetime.now(timezone.utc).isoformat()
    item = {
        'id': body.get('id') or str(uuid.uuid4()),
        'title': body.get('title', ''),
        'content': body.get('content', ''),
        'status': body.get('status', 'DRAFT'),
        'createdAt': now,
        'updatedAt': now,
    }
    slug = (body.get('slug') or '').strip()
    if slug:
        error_response = _check_slug(slug)
        if error_response:
            return error_response
        item['slug'] = slug
    table.put_item(Item=item)
    sync_content_to_s3(item)
    regenerate_contents_list()
    return make_response(201, item)


def handle_update_content(content_id, body):
    table = dynamodb.Table(CONTENT_TABLE)
    now = datetime.now(timezone.utc).isoformat()
    update_expression = 'SET #title = :title, #content = :content, #status = :status, #updatedAt = :updatedAt'
    expr_names = {
        '#title': 'title',
        '#content': 'content',
        '#status': 'status',
        '#updatedAt': 'updatedAt',
    }
    expr_values = {
        ':title': body.get('title', ''),
        ':content': body.get('content', ''),
        ':status': body.get('status', 'DRAFT'),
        ':updatedAt': now,
    }

    # slug は body に**キーがあるときだけ**触る。親メニューに子を足す処理などは
    # slug を送らずに更新するので、無条件に書くとそのたびに slug が消える。
    # 空文字は「slug を外す」。
    if 'slug' in body:
        expr_names['#slug'] = 'slug'
        slug = (body.get('slug') or '').strip()
        if slug:
            error_response = _check_slug(slug, exclude_id=content_id)
            if error_response:
                return error_response
            update_expression += ', #slug = :slug'
            expr_values[':slug'] = slug
        else:
            update_expression += ' REMOVE #slug'

    result = table.update_item(
        Key={'id': content_id},
        UpdateExpression=update_expression,
        ExpressionAttributeNames=expr_names,
        ExpressionAttributeValues=expr_values,
        ReturnValues='ALL_NEW',
    )
    item = result.get('Attributes', {})
    sync_content_to_s3(item)
    regenerate_contents_list()
    return make_response(200, item)


def handle_delete_content(content_id):
    table = dynamodb.Table(CONTENT_TABLE)
    table.delete_item(Key={'id': content_id})
    try:
        s3_client.delete_object(Bucket=S3_BUCKET, Key=f'contents/{content_id}.md', ExpectedBucketOwner=ACCOUNT_ID)
    except Exception as exc:
        print(f"S3 delete skipped: {exc}")
    regenerate_contents_list()
    return make_response(200, {'message': 'Deleted successfully'})


def handle_update_site_config(body):
    table = dynamodb.Table(SITE_CONFIG_TABLE)
    config_id = body.get('id', 'default')

    update_parts = []
    expr_names = {}
    expr_values = {}

    if 'defaultPageId' in body:
        update_parts.append('#defaultPageId = :defaultPageId')
        expr_names['#defaultPageId'] = 'defaultPageId'
        expr_values[':defaultPageId'] = body['defaultPageId']

    if 'menuOrder' in body:
        update_parts.append('#menuOrder = :menuOrder')
        expr_names['#menuOrder'] = 'menuOrder'
        expr_values[':menuOrder'] = body['menuOrder']

    if not update_parts:
        return make_response(400, {'message': 'No fields to update'})

    result = table.update_item(
        Key={'id': config_id},
        UpdateExpression='SET ' + ', '.join(update_parts),
        ExpressionAttributeNames=expr_names,
        ExpressionAttributeValues=expr_values,
        ReturnValues='ALL_NEW',
    )
    item = result.get('Attributes', {})

    s3_client.put_object(
        Bucket=S3_BUCKET,
        Key='site-config.json',
        Body=json.dumps(item, ensure_ascii=False, default=str),
        ContentType=CONTENT_TYPE_JSON,
        ExpectedBucketOwner=ACCOUNT_ID,
    )
    return make_response(200, item)


# ── リンクのプレビュー（ブログカード用の OGP） ───────────────────────────────
# エディタで URL を貼ってブログカードにするとき、相手のページのタイトル・説明・
# 画像を取る。ブラウザからは CORS で読めないのでここで取る。
# 取った値は markdown の ```linkcard ブロックに書き込まれ、閲覧時には取りに行かない。
#
# 任意の URL を Lambda から読みに行くので、内部のアドレス（127.0.0.1 の
# Lambda Runtime API、169.254.x.x、プライベート IP など）には繋がない。
# リダイレクト先も1回ごとに同じ確認をする。
PREVIEW_TIMEOUT_SECONDS = 5
PREVIEW_MAX_BYTES = 512 * 1024
PREVIEW_MAX_REDIRECTS = 3
PREVIEW_USER_AGENT = 'Mozilla/5.0 (compatible; AuditiveLinkPreview/1.0)'
PREVIEW_TEXT_MAX = 300


class _PreviewBlocked(Exception):
    """プレビューを取りに行ってはいけない URL。"""


def _check_preview_url(url):
    """http(s) の既定ポートで、公開アドレスに解決されるホストだけを通す。"""
    parts = urlsplit(url)
    if parts.scheme not in ('http', 'https') or not parts.hostname:
        raise _PreviewBlocked('URL must be http or https')
    if parts.username or parts.password:
        raise _PreviewBlocked('URL must not contain credentials')
    try:
        port = parts.port
    except ValueError as exc:
        raise _PreviewBlocked('Invalid port') from exc
    if port not in (None, 80, 443):
        raise _PreviewBlocked('Only the default ports are allowed')
    try:
        infos = socket.getaddrinfo(parts.hostname, None)
    except socket.gaierror as exc:
        raise _PreviewBlocked('Host not found') from exc
    for info in infos:
        if not ipaddress.ip_address(info[4][0]).is_global:
            raise _PreviewBlocked('Host resolves to a non-public address')


class _CheckedRedirectHandler(urllib.request.HTTPRedirectHandler):
    max_redirections = PREVIEW_MAX_REDIRECTS

    def redirect_request(self, req, fp, code, msg, headers, newurl):
        _check_preview_url(newurl)
        return super().redirect_request(req, fp, code, msg, headers, newurl)


_preview_opener = urllib.request.build_opener(_CheckedRedirectHandler)


class _MetaParser(HTMLParser):
    """<head> の <title> と <meta> を集める。<body> に入ったら読むのをやめる。"""

    def __init__(self):
        super().__init__(convert_charrefs=True)
        self.meta = {}
        self.title = ''
        self._in_title = False
        self.done = False

    def handle_starttag(self, tag, attrs):
        if tag == 'body':
            self.done = True
        elif tag == 'title':
            self._in_title = True
        elif tag == 'meta':
            a = dict(attrs)
            key = (a.get('property') or a.get('name') or '').strip().lower()
            if key and a.get('content') and key not in self.meta:
                self.meta[key] = a['content']

    def handle_endtag(self, tag):
        if tag == 'title':
            self._in_title = False
        elif tag == 'head':
            self.done = True

    def handle_data(self, data):
        if self._in_title:
            self.title += data


def _decode_html(raw, content_type):
    """Content-Type か <meta charset> の文字コードで読む。わからなければ UTF-8。"""
    match = re.search(r'charset=["\']?([\w-]+)', content_type or '', re.I)
    if not match:
        match = re.search(rb'<meta[^>]+charset=["\']?([\w-]+)', raw[:4096], re.I)
    charset = match.group(1) if match else 'utf-8'
    if isinstance(charset, bytes):
        charset = charset.decode('ascii', 'ignore')
    try:
        return raw.decode(charset, errors='replace')
    except LookupError:
        return raw.decode('utf-8', errors='replace')


def _clean_text(value):
    """改行や連続する空白を1つにまとめ、長すぎれば切る。"""
    text = re.sub(r'\s+', ' ', value or '').strip()
    if len(text) > PREVIEW_TEXT_MAX:
        text = text[:PREVIEW_TEXT_MAX - 1] + '…'
    return text


def _fetch_link_preview(url):
    _check_preview_url(url)
    request = urllib.request.Request(url, headers={
        'User-Agent': PREVIEW_USER_AGENT,
        'Accept': 'text/html,application/xhtml+xml',
    })
    with _preview_opener.open(request, timeout=PREVIEW_TIMEOUT_SECONDS) as res:
        final_url = res.geturl()
        content_type = res.headers.get('Content-Type', '')
        if 'html' not in content_type.lower():
            return {'url': url, 'title': '', 'description': '', 'image': '', 'siteName': ''}
        raw = res.read(PREVIEW_MAX_BYTES)

    parser = _MetaParser()
    try:
        parser.feed(_decode_html(raw, content_type))
    except Exception as exc:  # 壊れた HTML でも、そこまでに読めた分は使う
        print(f"HTML parse stopped: {exc}")
    meta = parser.meta

    image = meta.get('og:image') or meta.get('twitter:image') or ''
    if image:
        image = urljoin(final_url, image.strip())
        if urlsplit(image).scheme not in ('http', 'https'):
            image = ''

    return {
        'url': url,
        'title': _clean_text(meta.get('og:title') or meta.get('twitter:title') or parser.title),
        'description': _clean_text(
            meta.get('og:description') or meta.get('twitter:description') or meta.get('description')
        ),
        'image': image,
        'siteName': _clean_text(meta.get('og:site_name')),
    }


def handle_link_preview(event):
    params = event.get('queryStringParameters') or {}
    url = (params.get('url') or '').strip()
    if not url:
        return make_response(400, {'message': 'url is required'})
    try:
        return make_response(200, _fetch_link_preview(url))
    except _PreviewBlocked as exc:
        return make_response(400, {'message': str(exc)})
    except (OSError, http.client.HTTPException) as exc:
        # 相手のサイトが読めないのはよくあること（URLError・タイムアウトも OSError）。
        # フロントは URL だけのカードにする
        print(f"Link preview failed for {url}: {exc}")
        return make_response(502, {'message': 'Could not fetch the page'})


# ── 画像のアップロード ─────────────────────────────────────────────────
# ブラウザは縮めて WebP にしてから上げる（WebP にできないブラウザは JPEG / PNG）。
# GIF はアニメーションが消えないように、そのまま上げる。SVG はスクリプトを
# 仕込めるので受け付けない。
IMAGE_EXTENSIONS = {
    'image/webp': 'webp',
    'image/jpeg': 'jpg',
    'image/png': 'png',
    'image/gif': 'gif',
}
IMAGE_MAX_BYTES = 10 * 1024 * 1024
IMAGE_UPLOAD_EXPIRES_SECONDS = 300
# ファイル名は毎回新しいので、中身が変わることはない
IMAGE_CACHE_CONTROL = 'public, max-age=31536000, immutable'

# 署名付き POST の宛先は、リージョンのエンドポイントにする。作ったばかりのバケットに
# s3.amazonaws.com で送ると、しばらく 307 で転送されて CORS で失敗する
_media_s3_client = boto3.client(
    's3',
    endpoint_url=f"https://s3.{os.environ.get('AWS_REGION', 'ap-northeast-1')}.amazonaws.com",
    config=Config(
        connect_timeout=5,
        read_timeout=10,
        signature_version='s3v4',
        s3={'addressing_style': 'virtual'},
    ),
)


def handle_image_upload(body):
    if not MEDIA_BUCKET or not MEDIA_BASE_URL:
        return make_response(500, {'message': 'Image upload is not configured'})
    content_type = body.get('contentType')
    size = body.get('size')
    ext = IMAGE_EXTENSIONS.get(content_type)
    if not ext:
        return make_response(400, {'message': 'Only WebP, JPEG, PNG and GIF images can be uploaded'})
    if not isinstance(size, int) or isinstance(size, bool) or size <= 0:
        return make_response(400, {'message': 'size is required'})
    if size > IMAGE_MAX_BYTES:
        return make_response(400, {'message': 'The image is larger than 10 MB'})

    now = datetime.now(timezone.utc)
    key = f"images/{now:%Y/%m}/{uuid.uuid4()}.{ext}"
    post = _media_s3_client.generate_presigned_post(
        Bucket=MEDIA_BUCKET,
        Key=key,
        Fields={'Content-Type': content_type, 'Cache-Control': IMAGE_CACHE_CONTROL},
        Conditions=[
            {'Content-Type': content_type},
            {'Cache-Control': IMAGE_CACHE_CONTROL},
            ['content-length-range', 1, IMAGE_MAX_BYTES],
        ],
        ExpiresIn=IMAGE_UPLOAD_EXPIRES_SECONDS,
    )
    return make_response(200, {
        'url': post['url'],
        'fields': post['fields'],
        'publicUrl': f"{MEDIA_BASE_URL}/{key}",
    })


def _route_content_item(http_method, content_id, body):
    if http_method == 'GET':
        return handle_get_content(content_id)
    if http_method == 'PUT':
        return handle_update_content(content_id, body)
    if http_method == 'DELETE':
        return handle_delete_content(content_id)
    return None


# (resource, method) → 処理。/admin/contents/{id} は ID を取るので _route_content_item で分ける
_ROUTES = {
    ('/admin/contents', 'GET'): lambda _event, _body: handle_list_contents(),
    ('/admin/contents', 'POST'): lambda _event, body: handle_create_content(body),
    ('/admin/site-config', 'PUT'): lambda _event, body: handle_update_site_config(body),
    ('/admin/link-preview', 'GET'): lambda event, _body: handle_link_preview(event),
    ('/admin/image-upload', 'POST'): lambda _event, body: handle_image_upload(body),
}


def lambda_handler(event, context):
    global _request_origin
    _request_origin = _get_allowed_origin(event)

    print("Received event:", json.dumps(event))

    http_method = event.get('httpMethod', '')
    resource = event.get('resource', '')
    path_params = event.get('pathParameters') or {}

    try:
        body = json.loads(event.get('body') or '{}')
    except (json.JSONDecodeError, TypeError):
        return make_response(400, {'message': 'Invalid JSON body'})

    if resource == '/admin/contents/{id}':
        result = _route_content_item(http_method, path_params.get('id', ''), body)
        if result:
            return result

    handler = _ROUTES.get((resource, http_method))
    if handler:
        return handler(event, body)

    return make_response(404, {'message': 'Not Found'})
