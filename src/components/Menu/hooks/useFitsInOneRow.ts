import { useLayoutEffect, useRef, useState } from "react";

/**
 * 横並びのメニューが1行に入りきるかを、実際の幅で測る。
 *
 * list は折り返さず「中身の幅と入れ物の幅の大きいほう」になるようにしておく
 * （w-max + min-w-full）。入りきらないときも list は見えないまま残し、測り続ける
 * （画面が広がったら横並びに戻すため）。
 */
export const useFitsInOneRow = () => {
  const containerRef = useRef<HTMLDivElement>(null);
  const listRef = useRef<HTMLUListElement>(null);
  const [fits, setFits] = useState(true);

  useLayoutEffect(() => {
    const container = containerRef.current;
    const list = listRef.current;
    if (!container || !list) return;

    const measure = () => {
      const available = container.getBoundingClientRect().width;
      const needed = list.getBoundingClientRect().width;
      setFits(needed <= available + 0.5); // 端数の丸めで切り替わらないように
    };
    measure();

    // 画面の幅のほか、項目の増減やフォントの読み込みで中身の幅が変わったときも測り直す
    const observer = new ResizeObserver(measure);
    observer.observe(container);
    observer.observe(list);
    return () => observer.disconnect();
  }, []);

  return { containerRef, listRef, fits };
};
