import React from "react";
import ReactMarkdown from "react-markdown";
import rehypeRaw from "rehype-raw";
import remarkGfm from "remark-gfm";
import { markdownComponents } from "./markdownComponents";
import { ImageEditContext, ImageEditHandler } from "./ImageEditContext";
import { replaceImageSrc } from "./imageLayout";

interface EditablePreviewProps {
  content: string;
  onChange: (content: string) => void;
}

/**
 * 管理画面（作成・編集）の Preview の本文。表示は公開ページと同じで、
 * 画像だけはクリックして大きさと配置を変えられる（変えた結果は本文に書き戻す）。
 */
const EditablePreview: React.FC<EditablePreviewProps> = ({
  content,
  onChange,
}) => {
  const handleImageEdit: ImageEditHandler = (start, end, src, nextSrc) => {
    const next = replaceImageSrc(content, start, end, src, nextSrc);
    if (next === null) {
      console.warn("Could not find the image in the content:", src);
      return;
    }
    onChange(next);
  };

  return (
    <ImageEditContext.Provider value={handleImageEdit}>
      <div className="prose prose-invert max-w-none">
        <ReactMarkdown
          rehypePlugins={[rehypeRaw]}
          remarkPlugins={[remarkGfm]}
          components={markdownComponents}
        >
          {content}
        </ReactMarkdown>
      </div>
    </ImageEditContext.Provider>
  );
};

export default EditablePreview;
