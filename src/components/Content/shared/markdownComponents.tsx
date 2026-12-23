import React, { Suspense, lazy } from "react";
import LinkCard from "./LinkCard";
import { LINK_CARD_LANGUAGE, parseLinkCard } from "./linkCardFormat";

// mermaid(600KB+)を初期バンドルから除外して遅延ロード
const MermaidBlock = lazy(() => import("./MermaidBlock"));

/** ページ内の見出しへのリンクやメール・電話は、今のタブのまま開く。 */
const opensInSameTab = (href?: string): boolean =>
  !href || href.startsWith("#") || /^(mailto|tel):/i.test(href);

// ReactMarkdown用の共通コンポーネント定義
export const markdownComponents = {
  // リンクは新しいタブで開く（markdown の [text](url)、URL の自動リンク、<a> タグのどれでも）
  a: ({
    node: _node,
    href,
    children,
    ...props
  }: React.ComponentPropsWithoutRef<"a"> & { node?: unknown }) =>
    opensInSameTab(href) ? (
      <a href={href} {...props}>
        {children}
      </a>
    ) : (
      <a href={href} {...props} target="_blank" rel="noopener noreferrer">
        {children}
      </a>
    ),

  // 画像は画面に入ってから読み込む
  img: ({
    node: _node,
    alt,
    ...props
  }: React.ComponentPropsWithoutRef<"img"> & { node?: unknown }) => (
    <img alt={alt ?? ""} loading="lazy" decoding="async" {...props} />
  ),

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

  // <pre>レベルでmermaidとブログカードをインターセプト → <pre>ラッパーなしで直接返す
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
