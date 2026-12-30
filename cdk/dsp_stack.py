from aws_cdk import (
    aws_dynamodb as dynamodb,
    aws_iam as iam,
    aws_lambda as aws_lambda,
    aws_logs as logs,
    aws_s3 as s3,
    Duration,
    Stack,
    RemovalPolicy,
    CfnOutput,
    CfnParameter,
)
from constructs import Construct

DSP_BUCKET_NAME = "auditive-dsp-downloads"

GITHUB_OIDC_HOST = "token.actions.githubusercontent.com"
GITHUB_OWNER = "auditive-tokyo"


class DspStack(Stack):
    """DSP 製品（プラグイン）の配布。ファイルの置き場所・上げるための権限・登録と配布の Lambda。

    置き方:
        <製品>/<バージョン>/<ファイル名>
        <製品>/latest.json   最新版の情報。ファイルを上げたあとに書く

    ファイルを上げるのは各製品のリポジトリのリリース処理（GitHub Actions）で、
    製品ごとに、自分のフォルダに書くことだけができるロールを引き受ける。

    配るのは `download` Lambda（API は ApiGwStack の `/downloads`）。メールアドレスを
    登録した人に、5分間だけ有効な署名付き URL を出す。
    """

    def __init__(self, scope: Construct, construct_id: str, **kwargs) -> None:
        super().__init__(scope, construct_id, **kwargs)

        # CORS と CloudFront は無い。ブラウザは署名付き URL を直接開くだけ
        self.bucket = s3.Bucket(
            self, "DownloadsBucket",
            bucket_name=DSP_BUCKET_NAME,
            block_public_access=s3.BlockPublicAccess.BLOCK_ALL,
            enforce_ssl=True,
            versioned=True,  # 同じ名前で上書きしてしまったときに戻せるように
            removal_policy=RemovalPolicy.RETAIN,
        )
        CfnOutput(
            self, "DownloadsBucketName",
            value=self.bucket.bucket_name,
            description="Bucket for DSP product downloads",
        )

        self._add_release_role("BoomBaby", product="boombaby", repository="BoomBaby")
        self._add_release_role("DawCast", product="dawcast", repository="DawCast")

        self.download_fn = self._create_functions()

    def _create_functions(self) -> aws_lambda.Function:
        sender_email = CfnParameter(
            self, "SenderEmail",
            type="String",
            description="Sender email address for download links",
        )
        zoho_app_password = CfnParameter(
            self, "ZohoAppPassword",
            type="String",
            description="Zoho app password for email",
            no_echo=True,
        )

        # キーの使い方は lambda_functions/dsp_download/app.py の先頭にある
        registrations = dynamodb.Table(
            self, "RegistrationsTable",
            table_name="auditive-dsp-registrations",
            billing_mode=dynamodb.BillingMode.PAY_PER_REQUEST,
            partition_key=dynamodb.Attribute(name="pk", type=dynamodb.AttributeType.STRING),
            sort_key=dynamodb.Attribute(name="sk", type=dynamodb.AttributeType.STRING),
            time_to_live_attribute="expires_at",
            # 保存期間（35日）はプライバシーポリシーに書いてあるので、変えたら直す
            point_in_time_recovery_specification=dynamodb.PointInTimeRecoverySpecification(
                point_in_time_recovery_enabled=True,
                recovery_period_in_days=35,
            ),
            removal_policy=RemovalPolicy.RETAIN,
        )

        # メールを送るほうは、データベースにも S3 にも触れない
        mail_fn = self._python_function(
            "Mail", "auditive-dsp-mail", "dsp_mail",
            timeout=Duration.seconds(30),
            retry_attempts=1,  # 裏での呼び出しに失敗したときのやり直し
            environment={
                "SENDER_EMAIL": sender_email.value_as_string,
                "APP_PASSWORD": zoho_app_password.value_as_string,
            },
        )

        # auditive-lambda スタックのテーブル。問い合わせフォームとはキーの頭で分ける
        rate_limit = dynamodb.Table.from_table_name(
            self, "RateLimitTableRef", "auditive-rate-limit"
        )
        download_fn = self._python_function(
            "Download", "auditive-dsp-download", "dsp_download",
            timeout=Duration.seconds(15),
            environment={
                "REGISTRATIONS_TABLE": registrations.table_name,
                "RATE_LIMIT_TABLE": rate_limit.table_name,
                "DOWNLOADS_BUCKET": self.bucket.bucket_name,
                "MAIL_FUNCTION": mail_fn.function_name,
                "ACCOUNT_ID": self.account,
            },
        )
        registrations.grant(
            download_fn, "dynamodb:GetItem", "dynamodb:PutItem", "dynamodb:UpdateItem"
        )
        rate_limit.grant(download_fn, "dynamodb:UpdateItem")
        mail_fn.grant_invoke(download_fn)
        # bucket.grant_read は一覧の権限も付けるので使わない
        download_fn.add_to_role_policy(
            iam.PolicyStatement(
                actions=["s3:GetObject"],
                resources=[self.bucket.arn_for_objects("*")],
            )
        )
        return download_fn

    def _python_function(
        self, id_prefix: str, name: str, folder: str, **kwargs
    ) -> aws_lambda.Function:
        return aws_lambda.Function(
            self, f"{id_prefix}Function",
            function_name=name,
            runtime=aws_lambda.Runtime.PYTHON_3_13,
            handler="app.lambda_handler",
            code=aws_lambda.Code.from_asset(
                f"../lambda_functions/{folder}", exclude=["__pycache__"]
            ),
            memory_size=256,
            log_group=logs.LogGroup(
                self, f"{id_prefix}LogGroup",
                log_group_name=f"/aws/lambda/{name}",
                retention=logs.RetentionDays.ONE_MONTH,
                removal_policy=RemovalPolicy.DESTROY,
            ),
            **kwargs,
        )

    def _add_release_role(self, id_prefix: str, product: str, repository: str) -> iam.Role:
        """製品のリリース処理が使うロール `auditive-<製品>-release` を作る。

        リリースのジョブは GitHub の環境 `release` を使うので、OIDC の `sub` は
        ブランチではなく環境の名前になる。環境を使えるブランチは、リポジトリの側で
        `release` だけに絞っておくこと（絞らないと、どのブランチからでも引き受けられる）。
        """
        role = iam.Role(
            self, f"{id_prefix}ReleaseRole",
            role_name=f"auditive-{product}-release",
            description=f"Upload {repository} releases from GitHub Actions",
            # プロバイダーはアカウントに1つしか作れず、CDK の外で作ってあるので参照だけする
            assumed_by=iam.WebIdentityPrincipal(
                f"arn:aws:iam::{self.account}:oidc-provider/{GITHUB_OIDC_HOST}",
                conditions={
                    "StringEquals": {
                        f"{GITHUB_OIDC_HOST}:aud": "sts.amazonaws.com",
                        f"{GITHUB_OIDC_HOST}:sub":
                            f"repo:{GITHUB_OWNER}/{repository}:environment:release",
                    }
                },
            ),
        )
        # bucket.grant_put は PutObject のほかに、タグや保持期間などの権限も付けるので使わない
        role.add_to_policy(
            iam.PolicyStatement(
                actions=["s3:PutObject"],
                resources=[self.bucket.arn_for_objects(f"{product}/*")],
            )
        )
        CfnOutput(
            self, f"{id_prefix}ReleaseRoleArn",
            value=role.role_arn,
            description=f"Role for the {repository} release workflow",
        )
        return role
