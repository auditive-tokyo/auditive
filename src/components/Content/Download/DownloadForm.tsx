import React, { useContext, useId, useState } from "react";
import {
  downloadErrorCode,
  downloadErrorMessage,
  registerDownload,
} from "@/api/downloads";
import { saveDownloadLink } from "@/lib/downloadLink";
import { DspProduct } from "@/lib/dspProducts";
import ContentLink from "../shared/ContentLink";
import { SiteLinksContext } from "../shared/SiteLinksContext";
import ProductNotes from "./ProductNotes";

interface DownloadFormProps {
  product: DspProduct;
  /** 登録できたときに呼ぶ。無ければダウンロードページを開く */
  onRegistered?: () => void;
}

/** メールアドレスを登録してダウンロードページに進むフォーム（```download ブロックの表示）。 */
const DownloadForm: React.FC<DownloadFormProps> = ({
  product,
  onRegistered,
}) => {
  const { openMenu } = useContext(SiteLinksContext);
  const emailId = useId();
  const [email, setEmail] = useState("");
  const [news, setNews] = useState(false);
  const [isSending, setIsSending] = useState(false);
  const [errorCode, setErrorCode] = useState<string | null>(null);
  // 編集画面の Preview では、本当に登録してしまわないように送れなくする
  const isPreview = openMenu === null;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setIsSending(true);
    setErrorCode(null);
    try {
      const { token } = await registerDownload(product.id, email, news);
      saveDownloadLink(product.id, token);
      if (onRegistered) onRegistered();
      else openMenu?.("download");
    } catch (error) {
      setErrorCode(downloadErrorCode(error));
    } finally {
      setIsSending(false);
    }
  };

  return (
    // 本文（.prose）の p の指定に大きさを上書きされないように、中の段落は div にする
    <form
      onSubmit={(e) => void handleSubmit(e)}
      aria-label={`Download ${product.name}`}
      className="not-prose my-6 rounded-lg border border-gray-600 bg-gray-800/80 p-5 text-left"
    >
      <div className="text-xl font-bold">
        Get {product.name}
        {product.stage && ` (${product.stage})`} for free
      </div>
      <ProductNotes product={product} />

      <label htmlFor={emailId} className="mt-4 block text-white">
        Email
      </label>
      <div className="mt-1 flex flex-col gap-3 sm:flex-row">
        <input
          id={emailId}
          type="email"
          autoComplete="email"
          required
          maxLength={254}
          value={email}
          onChange={(e) => setEmail(e.target.value)}
          disabled={isSending}
          className="min-w-0 flex-1 rounded border border-gray-600 bg-transparent p-2.5 text-base text-white outline-none transition-colors focus:border-cyan-500"
        />
        <button
          type="submit"
          disabled={isSending || isPreview}
          className="rounded bg-cyan-500 px-6 py-2.5 font-semibold text-white transition-colors hover:bg-cyan-600 disabled:bg-gray-600"
        >
          {isSending ? "Sending..." : "Get the download"}
        </button>
      </div>
      {errorCode && (
        <div role="alert" className="mt-2 text-sm text-yellow-300">
          {downloadErrorMessage(errorCode)}
        </div>
      )}

      <label className="mt-4 flex items-start gap-2 text-sm text-gray-300">
        <input
          type="checkbox"
          checked={news}
          onChange={(e) => setNews(e.target.checked)}
          disabled={isSending}
          className="mt-1 accent-cyan-500"
        />
        <span>
          Email me about new releases (optional)
          {news && (
            <span className="block text-gray-400">
              We&apos;ll ask you to confirm this in the email.
            </span>
          )}
        </span>
      </label>
      <div className="mt-3 text-sm text-gray-400">
        The download page opens right away, and we email you the link too.{" "}
        <ContentLink
          href="/?p=privacy"
          className="underline hover:text-cyan-400"
        >
          Privacy Policy
        </ContentLink>
      </div>
      {isPreview && (
        <div className="mt-3 text-sm text-yellow-300">
          Preview: the form can&apos;t be sent from here.
        </div>
      )}
    </form>
  );
};

export default DownloadForm;
