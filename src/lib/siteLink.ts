// サイトの中のページへのリンクを見分ける。

// 開発サーバー（localhost）でも本番の URL を中のページとして扱えるように、ドメインを決めておく
const SITE_HOSTS = new Set(["auditive.tokyo", "www.auditive.tokyo"]);

/** サイトの中の URL（相対リンクを含む）なら URL を、外のサイトや mailto: などなら null を返す。 */
export const parseSiteUrl = (href: string): URL | null => {
  try {
    const url = new URL(href, globalThis.location.href);
    if (url.protocol !== "https:" && url.protocol !== "http:") return null;
    const isSite =
      url.origin === globalThis.location.origin || SITE_HOSTS.has(url.hostname);
    return isSite ? url : null;
  } catch {
    return null;
  }
};
