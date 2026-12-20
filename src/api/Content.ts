import { Content } from "@/types";
import { requireAuthHeaders } from "./auth";

const BASE_URL = import.meta.env.VITE_API_BASE_URL;

/** slug がほかのページと重複している（409）か、形が正しくない（400）。message はサーバーの説明。 */
export class SlugRejectedError extends Error {}

// ページの作成・更新・削除を知らせる。URL の索引（usePageIndex）はこれを聞いて読み直す。
// 読み直さないと、親メニューに入れたページや slug を変えたページの URL が古いままになる
const contentsChanged = new EventTarget();

export const onContentsChanged = (listener: () => void): (() => void) => {
  contentsChanged.addEventListener("change", listener);
  return () => contentsChanged.removeEventListener("change", listener);
};

const notifyContentsChanged = () => {
  contentsChanged.dispatchEvent(new Event("change"));
};

const throwForStatus = async (res: Response, action: string) => {
  if (res.ok) return;
  if (res.status === 409 || res.status === 400) {
    const body = (await res.json().catch(() => ({}))) as { message?: string };
    if (body.message?.toLowerCase().includes("slug")) {
      throw new SlugRejectedError(body.message);
    }
  }
  throw new Error(`Failed to ${action}: ${res.status}`);
};

export const createContent = async (
  title: string,
  content: string,
  status: "draft" | "published" = "draft",
  slug?: string,
): Promise<Content> => {
  const headers = await requireAuthHeaders();
  const res = await fetch(`${BASE_URL}/admin/contents`, {
    method: "POST",
    headers,
    body: JSON.stringify({
      title,
      content,
      status: status.toUpperCase(),
      ...(slug ? { slug } : {}),
    }),
  });
  await throwForStatus(res, "create content");
  const created = (await res.json()) as Content;
  notifyContentsChanged();
  return created;
};

/**
 * slug は**渡したときだけ**更新する（空文字は slug を外す）。省略すると今の slug が残る。
 * 親メニューに子を足す処理などは、slug を知らないまま更新するので省略する。
 */
export const updateContent = async (
  id: string,
  content: string,
  status: string,
  title: string,
  slug?: string,
): Promise<Content> => {
  const headers = await requireAuthHeaders();
  const res = await fetch(`${BASE_URL}/admin/contents/${id}`, {
    method: "PUT",
    headers,
    body: JSON.stringify({
      content,
      status,
      title,
      ...(slug === undefined ? {} : { slug }),
    }),
  });
  await throwForStatus(res, "update content");
  const updated = (await res.json()) as Content;
  notifyContentsChanged();
  return updated;
};

export const deleteContent = async (id: string): Promise<string> => {
  const headers = await requireAuthHeaders();
  const res = await fetch(`${BASE_URL}/admin/contents/${id}`, {
    method: "DELETE",
    headers,
  });
  if (!res.ok) throw new Error(`Failed to delete content: ${res.status}`);
  notifyContentsChanged();
  return id;
};

export const getAdminContent = async (id: string): Promise<Content> => {
  const headers = await requireAuthHeaders();
  const res = await fetch(`${BASE_URL}/admin/contents/${id}`, { headers });
  if (!res.ok) throw new Error(`Failed to fetch content: ${res.status}`);
  return (await res.json()) as Content;
};

/** 貼った URL のページのタイトル・説明・画像（OGP）。ブログカードを作るときに使う。 */
export interface LinkPreview {
  url: string;
  title: string;
  description: string;
  image: string;
  siteName: string;
}

export const fetchLinkPreview = async (url: string): Promise<LinkPreview> => {
  const headers = await requireAuthHeaders();
  const res = await fetch(
    `${BASE_URL}/admin/link-preview?url=${encodeURIComponent(url)}`,
    { headers },
  );
  if (!res.ok) throw new Error(`Failed to fetch link preview: ${res.status}`);
  return (await res.json()) as LinkPreview;
};

export const getAdminContents = async (): Promise<Content[]> => {
  const headers = await requireAuthHeaders();
  const res = await fetch(`${BASE_URL}/admin/contents`, { headers });
  if (!res.ok) throw new Error(`Failed to fetch contents: ${res.status}`);
  return (await res.json()) as Content[];
};
