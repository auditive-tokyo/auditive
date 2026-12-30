import React, { Suspense, lazy } from "react";
import MarkdownImage from "./MarkdownImage";
import ContentLink from "./ContentLink";
import LinkCard from "./LinkCard";
import VideoCard from "./VideoCard";
import DownloadForm from "../Download/DownloadForm";
import { DOWNLOAD_LANGUAGE, parseDownloadBlock } from "./downloadFormat";
import { LINK_CARD_LANGUAGE, parseLinkCard } from "./linkCardFormat";
import { parseVideoBlock, VIDEO_LANGUAGE } from "./videoFormat";

// mermaid(600KB+)を初期バンドルから除外して遅延ロード
const MermaidBlock = lazy(() => import("./MermaidBlock"));

// ReactMarkdown用の共通コンポーネント定義
export const markdownComponents = {
  // 外のサイトは新しいタブで、サイトの中は今のタブで開く
  // （markdown の [text](url)、URL の自動リンク、<a> タグのどれでも）
  a: ({
    node: _node,
    ...props
  }: React.ComponentPropsWithoutRef<"a"> & { node?: unknown }) => (
    <ContentLink {...props} />
  ),

  // 画像は画面に入ってから読み込む。URL の `#w=..&align=..` で大きさと配置を決める
  // （imageLayout.ts）。管理画面の Preview では、クリックして変えられる
  img: MarkdownImage,

  // divやiframeなどのHTMLをそのまま扱えるようにする
  p: ({ children }: { children?: React.ReactNode }) => {
    if (
      typeof children === "string" &&
      (children.includes("<h") ||
        children.includes("<a") ||
        children.includes("<iframe") ||
        children.includes("<div") ||
        children.includes("<span"))
    ) {
      return <div dangerouslySetInnerHTML={{ __html: children }} />;
    }
    return <p>{children}</p>;
  },

  // <pre>レベルでmermaid・ブログカード・動画・ダウンロードのフォームをインターセプト → <pre>ラッパーなしで直接返す
  pre: ({ children }: { children?: React.ReactNode }) => {
    const child = React.Children.toArray(children)[0];
    if (React.isValidElement(child)) {
      const { className, children: code } = child.props as {
        className?: string;
        children?: unknown;
      };
      const source = Array.isArray(code)
        ? (code as unknown[]).join("")
        : String(code ?? "");
      if (className === `language-${LINK_CARD_LANGUAGE}`) {
        const card = parseLinkCard(source);
        if (card) return <LinkCard data={card} />;
      }
      if (className === `language-${VIDEO_LANGUAGE}`) {
        const video = parseVideoBlock(source);
        if (video) return <VideoCard video={video} />;
      }
      if (className === `language-${DOWNLOAD_LANGUAGE}`) {
        const product = parseDownloadBlock(source);
        if (product) return <DownloadForm product={product} />;
      }
      if (className === "language-mermaid") {
        const chart = source;
        if (chart.trim())
          return (
            <Suspense fallback={<div />}>
              <MermaidBlock chart={chart} />
            </Suspense>
          );
      }
    }
    return <pre>{children}</pre>;
  },
};

// h1タグまたは#で始まる行があるかチェックするユーティリティ
export const checkForH1 = (content: string): boolean => {
  return (
    content.toLowerCase().includes("<h1") ||
    content.split("\n").some((line) => line.trim().startsWith("# "))
  );
};
