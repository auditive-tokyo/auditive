import importlib.util
import os
import sys
from pathlib import Path

import boto3
import pytest
from moto import mock_aws

REGION = 'ap-northeast-1'
LAMBDAS = Path(__file__).parent.parent

# 本物の AWS につながらないように、認証情報は必ず偽物にする
os.environ.update({
    'AWS_ACCESS_KEY_ID': 'testing',
    'AWS_SECRET_ACCESS_KEY': 'testing',
    'AWS_SESSION_TOKEN': 'testing',
    'AWS_REGION': REGION,
    'AWS_DEFAULT_REGION': REGION,
    'REGISTRATIONS_TABLE': 'registrations',
    'RATE_LIMIT_TABLE': 'rate-limit',
    'DOWNLOADS_BUCKET': 'downloads',
    'MAIL_FUNCTION': 'mail',
    'ACCOUNT_ID': '123456789012',  # moto のアカウント
    'SENDER_EMAIL': 'sender@example.com',
    'RECEIVER_EMAIL': 'receiver@example.com',
    'APP_PASSWORD': 'app-password',
})
os.environ.pop('AWS_PROFILE', None)


def load(folder):
    """どの Lambda もファイル名が app.py なので、別の名前で読み込む。"""
    spec = importlib.util.spec_from_file_location(folder, LAMBDAS / folder / 'app.py')
    module = importlib.util.module_from_spec(spec)
    sys.modules[folder] = module
    spec.loader.exec_module(module)
    return module


def _create_table(name, *keys):
    boto3.client('dynamodb', region_name=REGION).create_table(
        TableName=name,
        BillingMode='PAY_PER_REQUEST',
        KeySchema=[
            {'AttributeName': key, 'KeyType': kind}
            for key, kind in zip(keys, ('HASH', 'RANGE'))
        ],
        AttributeDefinitions=[
            {'AttributeName': key, 'AttributeType': 'S'} for key in keys
        ],
    )


@pytest.fixture
def aws():
    with mock_aws():
        _create_table('registrations', 'pk', 'sk')
        _create_table('rate-limit', 'ip')
        boto3.client('s3', region_name=REGION).create_bucket(
            Bucket='downloads',
            CreateBucketConfiguration={'LocationConstraint': REGION},
        )
        yield
