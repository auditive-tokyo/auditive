import { Content } from "@/types";
import { requireAuthHeaders } from "./auth";

const BASE_URL = import.meta.env.VITE_API_BASE_URL;

/** slug がほかのページと重複している（409）か、形が正しくない（400）。message はサーバーの説明。 */
export class SlugRejectedError extends Error {}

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
  return (await res.json()) as Content;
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
  return (await res.json()) as Content;
};

export const deleteContent = async (id: string): Promise<string> => {
  const headers = await requireAuthHeaders();
  const res = await fetch(`${BASE_URL}/admin/contents/${id}`, {
    method: "DELETE",
    headers,
  });
  if (!res.ok) throw new Error(`Failed to delete content: ${res.status}`);
  return id;
};

export const getAdminContent = async (id: string): Promise<Content> => {
  const headers = await requireAuthHeaders();
  const res = await fetch(`${BASE_URL}/admin/contents/${id}`, { headers });
  if (!res.ok) throw new Error(`Failed to fetch content: ${res.status}`);
  return (await res.json()) as Content;
};

export const getAdminContents = async (): Promise<Content[]> => {
  const headers = await requireAuthHeaders();
  const res = await fetch(`${BASE_URL}/admin/contents`, { headers });
  if (!res.ok) throw new Error(`Failed to fetch contents: ${res.status}`);
  return (await res.json()) as Content[];
};
