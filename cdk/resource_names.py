"""Physical names shared by more than one stack."""

# S3 のバケット名は全 AWS アカウントで一意。以前の `auditive-content-md` は
# 旧アカウントに残っていて（アクセス不可）新アカウントでは作れなかった。
# 正本は DynamoDB の `auditive-content-table` で、このバケットはその読み取り用の写し。
CONTENT_BUCKET_NAME = "auditive-content-bucket"
