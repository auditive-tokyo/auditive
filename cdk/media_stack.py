from aws_cdk import (
    aws_cloudfront as cloudfront,
    aws_cloudfront_origins as origins,
    aws_s3 as s3,
    Stack,
    RemovalPolicy,
    CfnOutput,
)
from constructs import Construct

# ブラウザから署名付き POST で直接アップロードするので、管理画面のオリジンを許可する
UPLOAD_ALLOWED_ORIGINS = [
    "https://auditive-tokyo.github.io",
    "https://auditive.tokyo",
    "http://localhost:5173",
]


class MediaStack(Stack):
    """ページに載せる画像の置き場所と、その配信（CloudFront）。

    バケットは非公開のまま、CloudFront だけが OAC で読む。アップロードは
    `content_crud` Lambda が出す署名付き POST でブラウザから直接行う
    （発行は Cognito で守られた `/admin/image-upload`）。
    """

    def __init__(self, scope: Construct, construct_id: str, **kwargs) -> None:
        super().__init__(scope, construct_id, **kwargs)

        bucket = s3.Bucket(
            self, "MediaBucket",
            block_public_access=s3.BlockPublicAccess.BLOCK_ALL,
            removal_policy=RemovalPolicy.RETAIN,
            versioned=False,  # NOSONAR - ファイル名は毎回新しい UUID で、上書きしない
            enforce_ssl=True,
            cors=[
                s3.CorsRule(
                    allowed_methods=[s3.HttpMethods.POST],
                    allowed_origins=UPLOAD_ALLOWED_ORIGINS,
                    allowed_headers=["*"],
                    max_age=3000,
                )
            ],
        )

        distribution = cloudfront.Distribution(
            self, "MediaDistribution",
            comment="auditive images",
            default_behavior=cloudfront.BehaviorOptions(
                origin=origins.S3BucketOrigin.with_origin_access_control(bucket),
                viewer_protocol_policy=cloudfront.ViewerProtocolPolicy.REDIRECT_TO_HTTPS,
                allowed_methods=cloudfront.AllowedMethods.ALLOW_GET_HEAD,
                cache_policy=cloudfront.CachePolicy.CACHING_OPTIMIZED,
                response_headers_policy=cloudfront.ResponseHeadersPolicy.SECURITY_HEADERS,
            ),
            http_version=cloudfront.HttpVersion.HTTP2_AND_3,
        )

        CfnOutput(
            self, "MediaBucketName",
            value=bucket.bucket_name,
            description="Bucket for uploaded images",
        )
        CfnOutput(
            self, "MediaBaseUrl",
            value=f"https://{distribution.distribution_domain_name}",
            description="Public base URL of uploaded images",
        )

        self.bucket = bucket
        self.distribution = distribution
