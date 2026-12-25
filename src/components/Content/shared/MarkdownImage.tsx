import React, { useContext } from "react";
import EditableImage from "./EditableImage";
import { ImageEditContext } from "./ImageEditContext";
import { parseImageSrc, responsiveLayout } from "./imageLayout";

/** react-markdown が渡す node のうち、本文の中の位置だけを使う */
interface SourceNode {
  position?: { start?: { offset?: number }; end?: { offset?: number } };
}

/**
 * 本文の画像。URL の `#w=..&sw=..&align=..`（imageLayout.ts）で大きさと配置を決める。
 * 管理画面の Preview（ImageEditContext が入っているとき）では、クリックして変えられる。
 */
const MarkdownImage = ({
  node,
  src,
  alt,
  style,
  className,
  ...props
}: React.ComponentPropsWithoutRef<"img"> & { node?: SourceNode }) => {
  const edit = useContext(ImageEditContext);
  const start = node?.position?.start?.offset;
  const end = node?.position?.end?.offset;
  // 危ない URL（javascript: など）は react-markdown が空にしてくる
  if (typeof src !== "string" || src === "") {
    return <img alt={alt ?? ""} loading="lazy" decoding="async" {...props} />;
  }
  if (edit && start !== undefined && end !== undefined) {
    return (
      <EditableImage
        src={src}
        alt={alt ?? ""}
        title={props.title}
        start={start}
        end={end}
        edit={edit}
      />
    );
  }
  const { url, layout } = parseImageSrc(src);
  const responsive = responsiveLayout(layout);
  return (
    <img
      alt={alt ?? ""}
      loading="lazy"
      decoding="async"
      {...props}
      src={url}
      className={[className, responsive?.className].filter(Boolean).join(" ") || undefined}
      style={{ ...style, ...responsive?.style }}
    />
  );
};

export default MarkdownImage;
