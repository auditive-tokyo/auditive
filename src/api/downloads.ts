const BASE_URL = import.meta.env.VITE_API_BASE_URL;

/** code はサーバー（dsp_download）が返す理由。通信できなければ `network` */
export class DownloadError extends Error {
  constructor(readonly code: string) {
    super(code);
  }
}

export interface ReleaseInfo {
  version?: string;
  size?: number;
  sha256?: string;
  minMacos?: string;
  arch?: string;
}

const post = async <T>(path: string, body: object): Promise<T> => {
  let res: Response;
  try {
    res = await fetch(`${BASE_URL}/downloads${path}`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
    });
  } catch {
    throw new DownloadError("network");
  }
  const data = (await res.json().catch(() => ({}))) as T & { code?: string };
  if (!res.ok) throw new DownloadError(data.code ?? "server_error");
  return data;
};

/** 登録して、ダウンロードページのトークンを受け取る。 */
export const registerDownload = (
  product: string,
  email: string,
  news: boolean,
): Promise<{ token: string }> => post("", { product, email, news });

export const getReleaseInfo = (token: string): Promise<ReleaseInfo> =>
  post("/info", { token });

/** 5分間だけ使えるダウンロードの URL を作ってもらう。 */
export const getDownloadUrl = (token: string): Promise<{ url: string }> =>
  post("/link", { token });

export const confirmNews = (token: string): Promise<unknown> =>
  post("/news", { token });

export const downloadErrorCode = (error: unknown): string =>
  error instanceof DownloadError ? error.code : "server_error";

const MESSAGES: Record<string, string> = {
  invalid_email: "Please check your email address.",
  rate_limited: "Too many requests. Please wait 10 minutes and try again.",
  unavailable: "The download isn't available right now. Please try again later.",
};

export const downloadErrorMessage = (code: string): string =>
  MESSAGES[code] ?? "Something went wrong. Please try again.";
