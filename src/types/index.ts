export interface Content {
  id: string;
  title: string;
  content?: string;
  status?: 'DRAFT' | 'PUBLISHED';
  createdAt?: string;
  updatedAt?: string;
  slug?: string; // URL（?p=）に使う。規則は src/lib/pagePath.ts
  // 公開一覧（contents-list.json）にだけ載る。本文を持たない一覧で親メニューを見分けるため
  isParentMenu?: boolean;
  children?: string[];
}

export interface SiteConfig {
  id: string;  //常に "pageOrder" などの固定値
  defaultPageId: string; // デフォルトページID
  menuOrder: string[]; // メニューの順序
}