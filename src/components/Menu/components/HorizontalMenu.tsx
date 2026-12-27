import React, { useEffect, useRef, useState } from "react";
import { MenuItem } from "../types";

interface HorizontalMenuProps {
  containerRef: React.RefObject<HTMLDivElement | null>;
  listRef: React.RefObject<HTMLUListElement | null>;
  /** 1行に入りきるか。入りきらなければ見えなくする（幅を測るために要素は残す） */
  fits: boolean;
  /** 読み込みが終わるまでは項目を見せない（あとから増えて動くのを防ぐ） */
  isReady: boolean;
  items: MenuItem[];
  publishedPages: MenuItem[];
  activeMenu: string;
  onSelect: (menu: string) => void;
  pagesLoadError: boolean;
}

const itemClassName = (isActive: boolean) =>
  `relative h-12 px-2 whitespace-nowrap text-base font-light tracking-wide transition-colors
   after:absolute after:inset-x-2 after:bottom-2 after:h-0.5 after:bg-cyan-400
   after:transition-transform after:duration-300 hover:text-white hover:after:scale-x-100
   ${isActive ? "text-white after:scale-x-100" : "text-gray-300 after:scale-x-0"}`;

/** ヘッダーの下の横並びのメニュー。親メニューを押すと、すぐ下に子ページの段が開く */
export const HorizontalMenu: React.FC<HorizontalMenuProps> = ({
  containerRef,
  listRef,
  fits,
  isReady,
  items,
  publishedPages,
  activeMenu,
  onSelect,
  pagesLoadError,
}) => {
  const [openParentId, setOpenParentId] = useState<string | null>(null);
  const subMenuRef = useRef<HTMLUListElement>(null);

  const isVisible = fits && isReady;
  const openParent = isVisible
    ? items.find((item) => item.isParent && item.name === openParentId)
    : undefined;
  const openChildren = (openParent?.children ?? [])
    .map((id) => publishedPages.find((page) => page.name === id))
    .filter((page): page is MenuItem => page !== undefined);

  // 外側を押すか Esc で子ページの段を閉じる
  useEffect(() => {
    if (openParentId === null) return;
    const handlePointerDown = (e: PointerEvent) => {
      const target = e.target as Node;
      if (
        !listRef.current?.contains(target) &&
        !subMenuRef.current?.contains(target)
      ) {
        setOpenParentId(null);
      }
    };
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") setOpenParentId(null);
    };
    document.addEventListener("pointerdown", handlePointerDown);
    document.addEventListener("keydown", handleKeyDown);
    return () => {
      document.removeEventListener("pointerdown", handlePointerDown);
      document.removeEventListener("keydown", handleKeyDown);
    };
  }, [openParentId, listRef]);

  const select = (menu: string) => {
    setOpenParentId(null);
    onSelect(menu);
  };

  return (
    <>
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
            const isOpen = openParent?.name === item.name;
            const isActive =
              item.name === activeMenu ||
              (item.children?.includes(activeMenu) ?? false);
            return (
              <li key={item.name}>
                {item.isParent ? (
                  <button
                    type="button"
                    onClick={() => setOpenParentId(isOpen ? null : item.name)}
                    aria-expanded={isOpen}
                    className={itemClassName(isActive || isOpen)}
                  >
                    {item.label}
                    <svg
                      aria-hidden="true"
                      viewBox="0 0 10 6"
                      className={`ml-1.5 inline-block w-2.5 align-middle fill-none stroke-current transition-transform ${
                        isOpen ? "rotate-180" : ""
                      }`}
                    >
                      <path d="M1 1l4 4 4-4" strokeWidth="1.5" />
                    </svg>
                  </button>
                ) : (
                  <button
                    type="button"
                    onClick={() => select(item.name)}
                    aria-current={isActive ? "page" : undefined}
                    className={itemClassName(isActive)}
                  >
                    {item.label}
                  </button>
                )}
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

      {openParent && (
        <ul
          ref={subMenuRef}
          aria-label={openParent.label}
          className="absolute inset-x-0 top-full flex max-h-[60vh] flex-col items-center overflow-y-auto border-b border-white/10 bg-[#181818] py-1 sm:flex-row sm:flex-wrap sm:justify-center sm:gap-x-6"
        >
          {openChildren.map((child) => (
            <li key={child.name}>
              <button
                type="button"
                onClick={() => select(child.name)}
                aria-current={child.name === activeMenu ? "page" : undefined}
                className={itemClassName(child.name === activeMenu)}
              >
                {child.label}
              </button>
            </li>
          ))}
          {openChildren.length === 0 && (
            <li className="py-3 text-sm text-gray-400">No pages yet</li>
          )}
        </ul>
      )}
    </>
  );
};

export default HorizontalMenu;
