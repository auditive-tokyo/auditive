import { createContext } from "react";
import type { Content } from "@/types";

export interface SiteLinks {
  /** リンク先がサイトの中のページなら、そのメニュー（ページの ID か `contact` など）。違えば null */
  findMenu: (href: string) => string | null;
  /** メニューのページ。`contact` などの静的なものは undefined */
  pageOf: (menu: string) => Content | undefined;
  /**
   * 読み込み直さずにページを開く。編集画面の Preview では null にして、リンクを
   * 新しいタブで開く（今のタブで移ると、保存していない内容が消えるため）
   */
  openMenu: ((menu: string) => void) | null;
}

/** 本文のリンクとブログカードが、サイトの中のページを見つけて開くためのもの。App で入れる。 */
export const SiteLinksContext = createContext<SiteLinks>({
  findMenu: () => null,
  pageOf: () => undefined,
  openMenu: null,
});
