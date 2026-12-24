import React, { useContext } from "react";
import EditableImage from "./EditableImage";
import { ImageEditContext } from "./ImageEditContext";
import { layoutStyle, parseImageSrc } from "./imageLayout";

/** react-markdown が渡す node のうち、本文の中の位置だけを使う */
interface SourceNode {
  position?: { start?: { offset?: number }; end?: { offset?: number } };
}

/**
 * 本文の画像。URL の `#w=..&align=..`（imageLayout.ts）で大きさと配置を決める。
 * 管理画面の Preview（ImageEditContext が入っているとき）では、クリックして変えられる。
 */
const MarkdownImage = ({
  node,
  src,
  alt,
  style,
  ...props
}: React.ComponentPropsWithoutRef<"img"> & { node?: SourceNode }) => {
  const onEdit = useContext(ImageEditContext);
  const start = node?.position?.start?.offset;
  const end = node?.position?.end?.offset;
  // 危ない URL（javascript: など）は react-markdown が空にしてくる
  if (typeof src !== "string" || src === "") {
    return <img alt={alt ?? ""} loading="lazy" decoding="async" {...props} />;
  }
  if (onEdit && start !== undefined && end !== undefined) {
    return (
      <EditableImage
        src={src}
        alt={alt ?? ""}
        title={props.title}
        start={start}
        end={end}
        onEdit={onEdit}
      />
    );
  }
  const { url, layout } = parseImageSrc(src);
  return (
    <img
      alt={alt ?? ""}
      loading="lazy"
      decoding="async"
      {...props}
      src={url}
      style={{ ...style, ...layoutStyle(layout) }}
    />
  );
};

export default MarkdownImage;
