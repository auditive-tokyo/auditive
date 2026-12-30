"""ダウンロードページのリンクをメールで送る。`dsp_download` から裏で呼ばれる。

入力にメールアドレスとトークンが入っているので、**入力も例外の中身もログに出さない**
（SMTP のエラーには宛先が入ることがある）。失敗したときの保存先（DLQ）も作らない。
"""
import os
import smtplib
from email.message import EmailMessage
from email.utils import formatdate, make_msgid

SENDER_EMAIL = os.environ['SENDER_EMAIL']
APP_PASSWORD = os.environ['APP_PASSWORD']

SITE = 'https://auditive.tokyo'
SMTP_SERVER = 'smtp.zoho.jp'
SMTP_PORT = 465
SMTP_TIMEOUT = 15


def _page_url(kind, product, token):
    # トークンは # の後ろに置く（サーバーや移動先のサイトに送られない）
    return f'{SITE}/?p=download#{kind}={product}.{token}'


def build_message(event):
    name = event['productName']
    product = event['product']
    lines = [
        f'Thanks for trying {name}!',
        '',
        'Download page (valid for one year):',
        f'{name} のダウンロードページ（1年間使えます）:',
        _page_url('t', product, event['downloadToken']),
        '',
    ]
    if event.get('newsToken'):
        lines += [
            'You asked for news about new releases. Please confirm here:',
            'お知らせを受け取るには、こちらで確認してください:',
            _page_url('news', product, event['newsToken']),
            '',
        ]
    lines += [
        "If you didn't ask for this, you can ignore this email.",
        'お心当たりがなければ、このメールは無視してください。',
        '',
        '-- ',
        'AUDITIVE',
        SITE,
        f'Privacy Policy: {SITE}/?p=privacy',
    ]

    message = EmailMessage()
    message['From'] = f'AUDITIVE <{SENDER_EMAIL}>'
    message['To'] = event['email']
    message['Subject'] = f'Your {name} download link'
    message['Date'] = formatdate()
    message['Message-ID'] = make_msgid(domain='auditive.tokyo')
    message.set_content('\n'.join(lines))
    return message


def lambda_handler(event, _context):
    try:
        message = build_message(event)
        with smtplib.SMTP_SSL(SMTP_SERVER, SMTP_PORT, timeout=SMTP_TIMEOUT) as server:
            server.login(SENDER_EMAIL, APP_PASSWORD)
            server.send_message(message)
    except Exception as error:
        reason = type(error).__name__
        code = getattr(error, 'smtp_code', '')
        print(f'Mail failed: {reason} {code}')
        # Lambda にやり直させるために失敗で終える。元の例外は宛先を含むことがあるので付けない
        raise RuntimeError(f'Mail failed: {reason}') from None
    print('Mail sent')
