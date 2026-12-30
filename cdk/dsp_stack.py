from aws_cdk import (
    aws_iam as iam,
    aws_s3 as s3,
    Stack,
    RemovalPolicy,
    CfnOutput,
)
from constructs import Construct

DSP_BUCKET_NAME = "auditive-dsp-downloads"

GITHUB_OIDC_HOST = "token.actions.githubusercontent.com"
GITHUB_OWNER = "auditive-tokyo"


class DspStack(Stack):
    """DSP 製品（プラグイン）の配布ファイルの置き場所と、そこに上げるための権限。

    置き方:
        <製品>/<バージョン>/<ファイル名>
        <製品>/latest.json   最新版の情報。ファイルを上げたあとに書く

    ファイルを上げるのは各製品のリポジトリのリリース処理（GitHub Actions）で、
    製品ごとに、自分のフォルダに書くことだけができるロールを引き受ける。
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
