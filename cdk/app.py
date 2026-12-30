#!/usr/bin/env python3
import os

import aws_cdk as cdk

from lambda_stack import LambdaStack
from apigw_stack import ApiGwStack
from media_stack import MediaStack
from dsp_stack import DspStack

app = cdk.App()

env = cdk.Environment(
    account=os.getenv("CDK_DEFAULT_ACCOUNT"),
    region=os.getenv("CDK_DEFAULT_REGION", "ap-northeast-1"),
)

media_stack = MediaStack(app, "auditive-media", env=env)

lambda_stack = LambdaStack(
    app,
    "auditive-lambda",
    media_bucket=media_stack.bucket,
    media_base_url=f"https://{media_stack.distribution.distribution_domain_name}",
    env=env,
)
lambda_stack.add_dependency(media_stack)

dsp_stack = DspStack(app, "auditive-dsp", env=env)
dsp_stack.add_dependency(lambda_stack)

apigw_stack = ApiGwStack(
    app,
    "auditive-apigw",
    contact_form_fn=lambda_stack.contact_form_fn,
    content_crud_fn=lambda_stack.content_crud_fn,
    dsp_download_fn=dsp_stack.download_fn,
    env=env,
)
apigw_stack.add_dependency(lambda_stack)
apigw_stack.add_dependency(dsp_stack)

app.synth()
