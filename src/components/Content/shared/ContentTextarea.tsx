import React, { useEffect, useRef, useState } from "react";
import { fetchLinkPreview } from "@/api/Content";
import { checkForH1 } from "./markdownComponents";
import { buildLinkCardBlock, LinkCardData } from "./linkCardFormat";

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

/**
 * 本文（markdown）の入力欄。URL だけを貼ると、そのまま入力したうえで
 * 「ブログカードにする / リンクのまま」を選ぶバーを出す。何もしなければ
 * 今まで通り URL のまま（表示ではリンクになる）。
 */
const ContentTextarea: React.FC<ContentTextareaProps> = ({
  value,
  onChange,
}) => {
  const [pasted, setPasted] = useState<PastedUrl | null>(null);
  const [isFetching, setIsFetching] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const showWarning = checkForH1(value);

  // カードの情報を取っているあいだに本文が書き換わることがあるので、最新の本文を持っておく
  const valueRef = useRef(value);
  useEffect(() => {
    valueRef.current = value;
  }, [value]);

  const handlePaste = (e: React.ClipboardEvent<HTMLTextAreaElement>) => {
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
    try {
      card = { ...(await fetchLinkPreview(url)), url };
      if (!card.title) {
        setNotice("Could not read the page title. The card shows the URL instead.");
      }
    } catch (error) {
      console.error("Error fetching link preview:", error);
      setNotice("Could not fetch the page. The card shows the URL only.");
    }

    // 取っているあいだに本文が変わっていても、貼った URL を見つけて置き換える
    const current = valueRef.current;
    const at =
      current.slice(pasted.start, pasted.start + url.length) === url
        ? pasted.start
        : current.indexOf(url);
    if (at >= 0) {
      const before = current.slice(0, at);
      const after = current.slice(at + url.length);
      // カードは独立した行にする
      const lead = before === "" || before.endsWith("\n") ? "" : "\n";
      const trail = after.startsWith("\n") ? "" : "\n";
      onChange(before + lead + buildLinkCardBlock(card) + trail + after);
    }
    setIsFetching(false);
    setPasted(null);
  };

  // 貼った URL を消したら、バーも消す
  const activePaste = pasted && value.includes(pasted.url) ? pasted : null;

  return (
    <div>
      <div className="relative">
        <textarea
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
      </div>
      {activePaste && (
        <div className="mt-2 flex flex-wrap items-center gap-2 rounded bg-gray-700 px-3 py-2 text-sm">
          <span className="min-w-0 flex-1 truncate text-gray-300">
            Pasted a URL: {activePaste.url}
          </span>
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
