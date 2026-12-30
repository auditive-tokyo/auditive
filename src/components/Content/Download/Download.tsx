import React, { useEffect, useState } from "react";
import {
  confirmNews,
  downloadErrorCode,
  downloadErrorMessage,
  getDownloadUrl,
  getReleaseInfo,
  ReleaseInfo,
} from "@/api/downloads";
import { DownloadLink, readDownloadLink } from "@/lib/downloadLink";
import { DSP_PRODUCTS, DspProduct, findDspProduct } from "@/lib/dspProducts";
import DownloadForm from "./DownloadForm";
import ProductNotes from "./ProductNotes";

const buttonClassName =
  "rounded bg-cyan-500 px-8 py-3 text-lg font-semibold text-white transition-colors hover:bg-cyan-600 disabled:bg-gray-600";

const ErrorText: React.FC<{ code: string }> = ({ code }) => (
  <p role="alert" className="mt-4 text-yellow-300">
    {downloadErrorMessage(code)}
  </p>
);

const releaseDetails = (info: ReleaseInfo): string =>
  [
    info.version && `Version ${info.version}`,
    info.size && `${(info.size / 1_000_000).toFixed(1)} MB`,
    info.minMacos && `macOS ${info.minMacos.replace(/\.0$/, "")} or later`,
    info.arch === "arm64" ? "Apple Silicon" : info.arch,
  ]
    .filter(Boolean)
    .join(" · ");

interface PanelProps {
  product: DspProduct;
  token: string;
  /** リンクが間違っているか、期限が切れていた */
  onInvalid: () => void;
}

const DownloadPanel: React.FC<PanelProps> = ({ product, token, onInvalid }) => {
  const [info, setInfo] = useState<ReleaseInfo | null>(null);
  const [errorCode, setErrorCode] = useState<string | null>(null);
  const [isPreparing, setIsPreparing] = useState(false);
  const [hasStarted, setHasStarted] = useState(false);

  useEffect(() => {
    let cancelled = false;
    getReleaseInfo(token).then(
      (release) => {
        if (!cancelled) setInfo(release);
      },
      (error: unknown) => {
        if (cancelled) return;
        const code = downloadErrorCode(error);
        if (code === "invalid_token") onInvalid();
        else setErrorCode(code);
      },
    );
    return () => {
      cancelled = true;
    };
  }, [token, onInvalid]);

  // URL は5分で切れるので、押すたびに新しく作ってもらう
  const handleDownload = async () => {
    setIsPreparing(true);
    setErrorCode(null);
    try {
      const { url } = await getDownloadUrl(token);
      globalThis.location.assign(url);
      setHasStarted(true);
    } catch (error) {
      const code = downloadErrorCode(error);
      if (code === "invalid_token") onInvalid();
      else setErrorCode(code);
    } finally {
      setIsPreparing(false);
    }
  };

  return (
    <>
      <ProductNotes product={product} />
      <p className="mt-6 min-h-7 text-gray-300">
        {info && releaseDetails(info)}
      </p>
      <button
        type="button"
        onClick={() => void handleDownload()}
        disabled={isPreparing || !info}
        className={`mt-2 ${buttonClassName}`}
      >
        {isPreparing ? "Preparing..." : `Download ${product.name}`}
      </button>
      {errorCode && <ErrorText code={errorCode} />}
      {hasStarted && (
        <p role="status" className="mt-4 text-gray-300">
          Your download has started. If nothing happens, press the button again.
        </p>
      )}
      <p className="mt-6 text-gray-300">
        Does it work on your setup? Any report helps:{" "}
        <a
          href={product.feedbackUrl}
          target="_blank"
          rel="noopener noreferrer"
          className="underline hover:text-cyan-400"
        >
          {product.name} on GitHub Discussions
        </a>
      </p>
      <p className="mt-2 text-sm text-gray-400">
        The link in our email opens this page again. It works for one year.
      </p>
      {info?.sha256 && (
        <p className="mt-6 break-all text-xs text-gray-500">
          SHA-256: {info.sha256}
        </p>
      )}
    </>
  );
};

// 開いただけでは確認にしない（メールの安全検査が、リンクを自動で開くことがあるため）
const NewsPanel: React.FC<PanelProps> = ({ product, token, onInvalid }) => {
  const [state, setState] = useState<"idle" | "sending" | "done">("idle");
  const [errorCode, setErrorCode] = useState<string | null>(null);

  const handleConfirm = async () => {
    setState("sending");
    setErrorCode(null);
    try {
      await confirmNews(token);
      setState("done");
    } catch (error) {
      setState("idle");
      const code = downloadErrorCode(error);
      if (code === "invalid_token") onInvalid();
      else setErrorCode(code);
    }
  };

  if (state === "done") {
    return (
      <p role="status" className="mt-6">
        Thanks! We&apos;ll email you about new releases.
      </p>
    );
  }
  return (
    <>
      <p className="mt-6 text-gray-300">
        Get an email when a new version of {product.name} or another AUDITIVE
        plug-in is out.
      </p>
      <button
        type="button"
        onClick={() => void handleConfirm()}
        disabled={state === "sending"}
        className={`mt-4 ${buttonClassName}`}
      >
        {state === "sending" ? "Sending..." : "Yes, email me"}
      </button>
      {errorCode && <ErrorText code={errorCode} />}
    </>
  );
};

/** ダウンロードページ（`?p=download`）。トークンは URL ではなく sessionStorage から読む。 */
const Download: React.FC = () => {
  const [link, setLink] = useState<DownloadLink | null>(readDownloadLink);
  const [isInvalid, setIsInvalid] = useState(false);

  const reload = () => {
    setLink(readDownloadLink());
    setIsInvalid(false);
  };

  // このページを開いたまま、同じタブで別のリンクを開いたとき
  useEffect(() => {
    globalThis.addEventListener("hashchange", reload);
    return () => globalThis.removeEventListener("hashchange", reload);
  }, []);

  const handleInvalid = React.useCallback(() => setIsInvalid(true), []);
  const product = findDspProduct(link?.product);

  if (!link || !product || isInvalid) {
    return (
      <div className="py-5">
        <h1 className="mb-4">Download</h1>
        <p className="text-gray-300">
          {link
            ? "This link has expired or isn't valid. Please enter your email to get a new one."
            : "Enter your email to open the download page."}
        </p>
        {(product ? [product] : DSP_PRODUCTS).map((item) => (
          <DownloadForm key={item.id} product={item} onRegistered={reload} />
        ))}
      </div>
    );
  }

  const Panel = link.kind === "news" ? NewsPanel : DownloadPanel;
  return (
    <div className="py-5 text-center">
      <h1 className="mb-2">
        {product.name}
        {product.stage && ` (${product.stage})`}
      </h1>
      <Panel
        key={link.token}
        product={product}
        token={link.token}
        onInvalid={handleInvalid}
      />
    </div>
  );
};

export default Download;
