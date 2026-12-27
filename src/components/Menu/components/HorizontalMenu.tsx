import React from "react";
import { MenuItem } from "../types";

interface HorizontalMenuProps {
  containerRef: React.RefObject<HTMLDivElement | null>;
  listRef: React.RefObject<HTMLUListElement | null>;
  /** 1行に入りきるか。入りきらなければ見えなくする（幅を測るために要素は残す） */
  fits: boolean;
  /** 読み込みが終わるまでは項目を見せない（あとから増えて動くのを防ぐ） */
  isReady: boolean;
  items: MenuItem[];
  activeMenu: string;
  onSelect: (menu: string) => void;
  pagesLoadError: boolean;
}

const itemClassName = (isActive: boolean) =>
  `relative h-12 px-2 whitespace-nowrap text-base font-light tracking-wide transition-colors
   after:absolute after:inset-x-2 after:bottom-2 after:h-0.5 after:bg-cyan-400
   after:transition-transform after:duration-300 hover:text-white hover:after:scale-x-100
   ${isActive ? "text-white after:scale-x-100" : "text-gray-300 after:scale-x-0"}`;

/** ヘッダーの下の横並びのメニュー */
export const HorizontalMenu: React.FC<HorizontalMenuProps> = ({
  containerRef,
  listRef,
  fits,
  isReady,
  items,
  activeMenu,
  onSelect,
  pagesLoadError,
}) => {
  const isVisible = fits && isReady;

  return (
    <div
      ref={containerRef}
      className={`min-w-0 flex-1 overflow-hidden transition-opacity duration-300 ${
        isVisible ? "opacity-100" : "invisible opacity-0"
      }`}
    >
      <ul
        ref={listRef}
        className="flex w-max min-w-full items-center justify-around gap-x-1 sm:justify-center sm:gap-x-6"
      >
        {items.map((item) => {
          // 子ページを見ているときは、その親に印を付ける
          const isActive =
            item.name === activeMenu ||
            (item.children?.includes(activeMenu) ?? false);
          return (
            <li key={item.name}>
              <button
                type="button"
                onClick={() => onSelect(item.name)}
                aria-current={item.name === activeMenu ? "page" : undefined}
                className={itemClassName(isActive)}
              >
                {item.label}
              </button>
            </li>
          );
        })}
        {pagesLoadError && (
          <li className="px-2 text-sm text-red-300">
            Couldn&apos;t load the pages. Please reload.
          </li>
        )}
      </ul>
    </div>
  );
};

export default HorizontalMenu;
