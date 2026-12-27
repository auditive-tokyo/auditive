import React, { useContext, useMemo, useState } from "react";
import ReactMarkdown from "react-markdown";
import rehypeRaw from "rehype-raw";
import remarkGfm from "remark-gfm";
import DeviceToggle from "./DeviceToggle";
import { markdownComponents } from "./markdownComponents";
import { ImageEditContext, ImageEditHandler } from "./ImageEditContext";
import { SiteLinksContext } from "./SiteLinksContext";
import { ImageDevice, replaceImageSrc, SP_MEDIA_QUERY } from "./imageLayout";

interface EditablePreviewProps {
  content: string;
  onChange: (content: string) => void;
}

/**
 * 管理画面（作成・編集）の Preview の本文。表示は公開ページと同じで、
 * 画像だけはクリックして大きさと配置を変えられる（変えた結果は本文に書き戻す）。
 * SP に切り替えるとスマホの本文の幅（画面 390px − 左右の余白 20px ずつ）で表示し、スマホでの画像の大きさを変えられる。
 */
const EditablePreview: React.FC<EditablePreviewProps> = ({
  content,
  onChange,
}) => {
  // スマホで編集しているときは、見えているとおりスマホの大きさから始める
  const [device, setDevice] = useState<ImageDevice>(() =>
    globalThis.matchMedia(SP_MEDIA_QUERY).matches ? "sp" : "pc",
  );

  // リンクを押しても、保存していない内容が消えないように新しいタブで開く
  const siteLinks = useContext(SiteLinksContext);
  const previewLinks = useMemo(
    () => ({ ...siteLinks, openMenu: null }),
    [siteLinks],
  );

  const handleImageEdit: ImageEditHandler = (start, end, src, nextSrc) => {
    const next = replaceImageSrc(content, start, end, src, nextSrc);
    if (next === null) {
      console.warn("Could not find the image in the content:", src);
      return;
    }
    onChange(next);
  };

  return (
    <ImageEditContext.Provider
      value={{ onEdit: handleImageEdit, device, onDeviceChange: setDevice }}
    >
      <div className="mb-4 flex items-center justify-end gap-2 text-xs text-gray-400">
        <span>Click an image to resize or align it</span>
        <DeviceToggle device={device} onChange={setDevice} />
      </div>
      <div
        className={`prose prose-invert ${
          device === "sp"
            ? "mx-auto max-w-[350px] outline outline-1 outline-offset-8 outline-gray-600"
            : "max-w-none"
        }`}
      >
        <SiteLinksContext.Provider value={previewLinks}>
          <ReactMarkdown
            rehypePlugins={[rehypeRaw]}
            remarkPlugins={[remarkGfm]}
            components={markdownComponents}
          >
            {content}
          </ReactMarkdown>
        </SiteLinksContext.Provider>
      </div>
    </ImageEditContext.Provider>
  );
};

export default EditablePreview;
