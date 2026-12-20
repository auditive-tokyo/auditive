import os
import re
import json
import uuid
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
CONTENT_TYPE_JSON = 'application/json'

# ページの URL（`?p=<親の slug>/<slug>`）に使う。親子は URL を組み立てるときに
# 付けるので、slug 自体は `/` を含まない1区切り。ページの特定は最後の区切りだけで
# 行うため、親メニューを含めて**サイト全体で一意**でなければならない。
# 静的メニュー名と同じ slug は、`?p=contact` などとぶつかるので使わせない
# （フロントの `src/lib/pagePath.ts` と同じ規則）。
SLUG_PATTERN = re.compile(r'^[a-z0-9]+(?:-[a-z0-9]+)*$')
SLUG_MAX_LENGTH = 64
RESERVED_SLUGS = {'contact', 'create', 'login'}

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


def _route_content_item(http_method, content_id, body):
    if http_method == 'GET':
        return handle_get_content(content_id)
    if http_method == 'PUT':
        return handle_update_content(content_id, body)
    if http_method == 'DELETE':
        return handle_delete_content(content_id)
    return None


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

    if resource == '/admin/contents' and http_method == 'GET':
        return handle_list_contents()
    if resource == '/admin/contents' and http_method == 'POST':
        return handle_create_content(body)

    if resource == '/admin/contents/{id}':
        result = _route_content_item(http_method, path_params.get('id', ''), body)
        if result:
            return result

    if resource == '/admin/site-config' and http_method == 'PUT':
        return handle_update_site_config(body)

    return make_response(404, {'message': 'Not Found'})
