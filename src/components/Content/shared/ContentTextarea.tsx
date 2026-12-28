import React, { useContext, useEffect, useRef, useState } from "react";
import { fetchLinkPreview, uploadImage } from "@/api/Content";
import { checkForH1 } from "./markdownComponents";
import { buildLinkCardBlock, LinkCardData } from "./linkCardFormat";
import { buildVideoBlock, fetchVideoInfo, parseVideoUrl } from "./videoFormat";
import { SiteLinksContext } from "./SiteLinksContext";
import { altFromFileName, isUploadableImage, prepareImage } from "./prepareImage";

interface ContentTextareaProps {
  value: string;
  onChange: (value: string) => void;
}

/** 貼ったものが URL だけかどうか（前後の空白は無視）。 */
const URL_ONLY = /^https?:\/\/\S+$/;

/** コードブロックの開き・閉じの行（``` か ~~~）。 */
const FENCE_LINE = /^ {0,3}(`{3,}|~{3,})/;

/**
 * 位置 pos がコードブロック（```linkcard や ```mermaid も含む）の中か。
 * 中で貼った URL をカードにすると、ブロックが入れ子になって崩れる。
 */
const isInsideCodeBlock = (text: string, pos: number): boolean =>
  text
    .slice(0, pos)
    .split("\n")
    .slice(0, -1) // 今の行はまだ途中なので数えない
    .filter((line) => FENCE_LINE.test(line)).length %
    2 ===
  1;

interface PastedUrl {
  url: string;
  /** 貼った位置。あとで本文が変わっていたら、URL を探し直す */
  start: number;
}

/** ドラッグしているものにファイルが含まれているか（文字列のドラッグでは反応しない）。 */
const isDraggingFiles = (e: React.DragEvent) =>
  Array.from(e.dataTransfer.types).includes("Files");

const uploadStatus = (uploading: number): string => {
  if (uploading === 0) return "or drag & drop / paste images";
  if (uploading === 1) return "Uploading 1 image...";
  return `Uploading ${uploading} images...`;
};

/** アップロード中の画像の仮の行。終わったら本物の画像の markdown に置き換える。 */
let uploadSeq = 0;
const uploadPlaceholder = () => `[Uploading image ${++uploadSeq}...]`;

/**
 * 本文（markdown）の入力欄。
 * - URL だけを貼ると、そのまま入力したうえで「ブログカードにする / リンクのまま」を
 *   選ぶバーを出す（YouTube なら「動画にする」も）。何もしなければ今まで通り URL のまま（表示ではリンクになる）。
 * - 画像はドラッグ&ドロップ・貼り付け・「Add image」ボタンでアップロードし、
 *   カーソルの位置に `![](URL)` を入れる。
 */
const ContentTextarea: React.FC<ContentTextareaProps> = ({
  value,
  onChange,
}) => {
  const { findMenu, pageOf } = useContext(SiteLinksContext);
  const [pasted, setPasted] = useState<PastedUrl | null>(null);
  const [isFetching, setIsFetching] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const [uploading, setUploading] = useState(0);
  const [isDragOver, setIsDragOver] = useState(false);
  const dragDepth = useRef(0);
  const textareaRef = useRef<HTMLTextAreaElement>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const showWarning = checkForH1(value);

  // カードの情報を取ったり画像を上げたりしているあいだに本文が書き換わることが
  // あるので、最新の本文を持っておく
  const valueRef = useRef(value);
  useEffect(() => {
    valueRef.current = value;
  }, [value]);

  // 入力欄から少し外れてドロップすると、ブラウザが画像を開いて編集中の内容が
  // 消えてしまう。編集画面にいるあいだは、外でのファイルのドロップを無視する
  useEffect(() => {
    const ignoreFileDrop = (e: DragEvent) => {
      if (e.dataTransfer?.types.includes("Files")) e.preventDefault();
    };
    window.addEventListener("dragover", ignoreFileDrop);
    window.addEventListener("drop", ignoreFileDrop);
    return () => {
      window.removeEventListener("dragover", ignoreFileDrop);
      window.removeEventListener("drop", ignoreFileDrop);
    };
  }, []);

  // 画像が同時にいくつも上がり終わっても取りこぼさないように、ref もすぐ書き換える
  const setValue = (next: string) => {
    valueRef.current = next;
    onChange(next);
  };

  const uploadImages = (files: File[]) => {
    const images = files.filter(isUploadableImage);
    if (images.length === 0) {
      setNotice("Only images can be uploaded (SVG is not supported).");
      return;
    }
    setNotice(null);

    // カーソルの位置に、仮の行を独立した行として入れる
    const current = valueRef.current;
    const pos = textareaRef.current?.selectionEnd ?? current.length;
    const placeholders = images.map(() => uploadPlaceholder());
    const before = current.slice(0, pos);
    const after = current.slice(pos);
    const lead = before === "" || before.endsWith("\n") ? "" : "\n";
    const trail = after.startsWith("\n") ? "" : "\n";
    setValue(before + lead + placeholders.join("\n") + trail + after);

    images.forEach((file, i) => {
      const placeholder = placeholders[i];
      setUploading((n) => n + 1);
      prepareImage(file)
        .then(uploadImage)
        .then((url) => {
          const markdown = `![${altFromFileName(file.name)}](${url})`;
          setValue(valueRef.current.replace(placeholder, markdown));
        })
        .catch((error: unknown) => {
          console.error("Error uploading image:", error);
          const reason = error instanceof Error ? error.message : "";
          setNotice(`Could not upload ${file.name}. ${reason}`);
          // 仮の行を消す（行ごと）
          setValue(
            valueRef.current.replace(`${placeholder}\n`, "").replace(placeholder, ""),
          );
        })
        .finally(() => setUploading((n) => n - 1));
    });
  };

  const handleDragEnter = (e: React.DragEvent) => {
    if (!isDraggingFiles(e)) return;
    e.preventDefault();
    dragDepth.current += 1;
    setIsDragOver(true);
  };

  const handleDragOver = (e: React.DragEvent) => {
    if (!isDraggingFiles(e)) return;
    e.preventDefault(); // これが無いとドロップできない
    e.dataTransfer.dropEffect = "copy";
  };

  // 中の要素に出入りするたびに enter / leave が来るので、数えて外に出たときだけ消す
  const handleDragLeave = (e: React.DragEvent) => {
    if (!isDraggingFiles(e)) return;
    dragDepth.current = Math.max(0, dragDepth.current - 1);
    if (dragDepth.current === 0) setIsDragOver(false);
  };

  const handleDrop = (e: React.DragEvent) => {
    if (!isDraggingFiles(e)) return;
    e.preventDefault();
    dragDepth.current = 0;
    setIsDragOver(false);
    uploadImages(Array.from(e.dataTransfer.files));
  };

  const handlePaste = (e: React.ClipboardEvent<HTMLTextAreaElement>) => {
    // スクリーンショットなど、画像そのものを貼ったときはアップロードする
    const pastedImages = Array.from(e.clipboardData.files).filter(isUploadableImage);
    if (pastedImages.length > 0) {
      e.preventDefault();
      setPasted(null);
      uploadImages(pastedImages);
      return;
    }

    const raw = e.clipboardData.getData("text/plain");
    const url = raw.trim();
    setNotice(null);
    const { selectionStart } = e.currentTarget;
    if (!URL_ONLY.test(url) || isInsideCodeBlock(value, selectionStart)) {
      setPasted(null);
      return;
    }
    // 貼り付け自体は止めない（URL がそのまま入る）。入る位置だけ覚えておく
    setPasted({ url, start: selectionStart + raw.indexOf(url) });
  };

  const handleKeyDown = (e: React.KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.key === "Escape") setPasted(null);
  };

  const convertToCard = async () => {
    if (!pasted) return;
    const { url } = pasted;
    setIsFetching(true);
    let card: LinkCardData = {
      url,
      title: "",
      description: "",
      image: "",
      siteName: "",
    };
    // サイトの中のページは url だけにする。サーバーが取る HTML にはページごとの
    // 情報が無く、表示するときにそのページから補えるため（LinkCard.tsx）
    const menu = findMenu(url);
    const isOwnPage = menu !== null && pageOf(menu) !== undefined;
    try {
      if (!isOwnPage) {
        card = { ...(await fetchLinkPreview(url)), url };
        if (!card.title) {
          setNotice("Could not read the page title. The card shows the URL instead.");
        }
      }
    } catch (error) {
      console.error("Error fetching link preview:", error);
      setNotice("Could not fetch the page. The card shows the URL only.");
    }

    replacePasted(pasted, buildLinkCardBlock(card));
  };

  const convertToVideo = async () => {
    const video = pasted && parseVideoUrl(pasted.url);
    if (!video) return;
    setIsFetching(true);
    let info = { ...video, title: "" };
    try {
      info = await fetchVideoInfo(video);
    } catch (error) {
      console.error("Error fetching video info:", error);
      setNotice("Could not read the video title. You can add a title: line.");
    }
    replacePasted(pasted, buildVideoBlock(info, info.title));
  };

  /** 貼った URL をブロックに置き換えて、バーを閉じる。 */
  const replacePasted = ({ url, start }: PastedUrl, block: string) => {
    // 取っているあいだに本文が変わっていても、貼った URL を見つけて置き換える
    const current = valueRef.current;
    const at =
      current.slice(start, start + url.length) === url
        ? start
        : current.indexOf(url);
    if (at >= 0) {
      const before = current.slice(0, at);
      const after = current.slice(at + url.length);
      // ブロックは独立した行にする
      const lead = before === "" || before.endsWith("\n") ? "" : "\n";
      const trail = after.startsWith("\n") ? "" : "\n";
      onChange(before + lead + block + trail + after);
    }
    setIsFetching(false);
    setPasted(null);
  };

  // 貼った URL を消したら、バーも消す
  const activePaste = pasted && value.includes(pasted.url) ? pasted : null;

  return (
    <div>
      <div
        className="relative"
        onDragEnter={handleDragEnter}
        onDragOver={handleDragOver}
        onDragLeave={handleDragLeave}
        onDrop={handleDrop}
      >
        <textarea
          ref={textareaRef}
          value={value}
          onChange={(e) => onChange(e.target.value)}
          onPaste={handlePaste}
          onKeyDown={handleKeyDown}
          placeholder="Content (Markdown supported)"
          className="p-2 bg-gray-800 text-white rounded min-h-[400px] font-mono w-full"
          required
        />
        {showWarning && (
          <div className="absolute top-0 right-0 bg-red-500 text-white px-3 py-1 rounded m-2 text-sm">
            Please use the title field for main headings instead of # or
            &lt;h1&gt;
          </div>
        )}
        {isDragOver && (
          <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center gap-2 rounded border-2 border-dashed border-cyan-400 bg-gray-900/85 text-cyan-300">
            <svg
              aria-hidden="true"
              viewBox="0 0 24 24"
              className="h-12 w-12"
              fill="none"
              stroke="currentColor"
              strokeWidth="1.5"
            >
              <path d="M12 16V4m0 0-4 4m4-4 4 4" strokeLinecap="round" strokeLinejoin="round" />
              <path d="M4 16v2a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-2" strokeLinecap="round" />
            </svg>
            <p className="text-lg font-semibold">Drop images to upload</p>
            <p className="text-sm text-gray-400">
              Resized to 2000px and converted to WebP
            </p>
          </div>
        )}
      </div>
      <div className="mt-2 flex items-center gap-3 text-sm">
        <button
          type="button"
          onClick={() => fileInputRef.current?.click()}
          className="rounded bg-gray-700 px-3 py-1 text-white hover:bg-gray-600"
        >
          Add image
        </button>
        <input
          ref={fileInputRef}
          type="file"
          accept="image/*"
          multiple
          hidden
          onChange={(e) => {
            uploadImages(Array.from(e.target.files ?? []));
            e.target.value = ""; // 同じファイルをもう一度選べるように
          }}
        />
        <span className="text-gray-400">
          {uploadStatus(uploading)}
        </span>
      </div>
      {activePaste && (
        <div className="mt-2 flex flex-wrap items-center gap-2 rounded bg-gray-700 px-3 py-2 text-sm">
          <span className="min-w-0 flex-1 truncate text-gray-300">
            Pasted a URL: {activePaste.url}
          </span>
          {parseVideoUrl(activePaste.url) && (
            <button
              type="button"
              onClick={convertToVideo}
              disabled={isFetching}
              className="rounded bg-cyan-500 px-3 py-1 text-white disabled:bg-gray-600"
            >
              Video
            </button>
          )}
          <button
            type="button"
            onClick={convertToCard}
            disabled={isFetching}
            className="rounded bg-cyan-500 px-3 py-1 text-white disabled:bg-gray-600"
          >
            {isFetching ? "Fetching..." : "Blog card"}
          </button>
          <button
            type="button"
            onClick={() => setPasted(null)}
            disabled={isFetching}
            className="rounded bg-gray-600 px-3 py-1 text-white"
          >
            Plain link
          </button>
        </div>
      )}
      {notice && <p className="mt-2 text-sm text-yellow-300">{notice}</p>}
    </div>
  );
};

export default ContentTextarea;
