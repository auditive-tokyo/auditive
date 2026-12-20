import React, { useState } from "react";
import ReactMarkdown from "react-markdown";
import rehypeRaw from "rehype-raw";
import remarkGfm from "remark-gfm";
import { updateContent, SlugRejectedError } from "@/api/Content";
import { Content } from "@/types";
import { slugError, slugify } from "@/lib/pagePath";
import { markdownComponents, checkForH1 } from "../shared/markdownComponents";
import SlugField from "../shared/SlugField";

interface EditContentProps {
  content: Content;
  onComplete: (updatedContent: Content) => void;
  onCancel: () => void;
}

const EditContent: React.FC<EditContentProps> = ({
  content,
  onComplete,
  onCancel,
}) => {
  const [title, setTitle] = useState(content.title);
  const [contentText, setContentText] = useState(content.content || "");
  // slug がまだ無いページは、タイトルから作った候補を入れておく（空にすれば付けずに保存できる）
  const [slug, setSlug] = useState(content.slug ?? slugify(content.title));
  const [slugServerError, setSlugServerError] = useState<string | null>(null);
  const [preview, setPreview] = useState(false);
  const [isLoading, setIsLoading] = useState(false);
  const [showWarning, setShowWarning] = useState(false);

  const handleContentChange = (e: React.ChangeEvent<HTMLTextAreaElement>) => {
    const newContent = e.target.value;
    setContentText(newContent);
    setShowWarning(checkForH1(newContent));
  };

  const handleSlugChange = (newSlug: string) => {
    setSlug(newSlug);
    setSlugServerError(null);
  };

  const handleSubmit = async () => {
    // 形の誤りは入力欄に出ているので、送らずに止める
    if (slugError(slug)) {
      setPreview(false);
      return;
    }
    setIsLoading(true);
    try {
      // 現在のステータスを維持
      const status = content.status || "PUBLISHED";
      const updatedContent = await updateContent(
        content.id,
        contentText,
        status,
        title,
        slug,
      );
      onComplete(updatedContent);
    } catch (error) {
      if (error instanceof SlugRejectedError) {
        // プレビュー中なら入力欄に戻して、slug の欄に理由を出す
        setSlugServerError(error.message);
        setPreview(false);
      } else {
        console.error("Error updating content:", error);
        alert("Failed to update content");
      }
    } finally {
      setIsLoading(false);
    }
  };

  return (
    <div className="content-wrapper">
      <h2 className="mb-4">Edit Page</h2>
      <div className="flex gap-4 mb-4">
        <button
          onClick={() => setPreview(false)}
          className={`px-4 py-2 rounded ${
            preview ? "bg-gray-700" : "bg-cyan-500"
          }`}
        >
          Edit
        </button>
        <button
          onClick={() => setPreview(true)}
          className={`px-4 py-2 rounded ${
            preview ? "bg-cyan-500" : "bg-gray-700"
          }`}
        >
          Preview
        </button>
      </div>

      {preview ? (
        <div className="flex flex-col gap-4">
          <div className="preview-content bg-gray-800 p-4 rounded">
            <h1 className="mb-4">{title}</h1>
            <div className="prose prose-invert max-w-none">
              <ReactMarkdown
                rehypePlugins={[rehypeRaw]}
                remarkPlugins={[remarkGfm]}
                components={markdownComponents}
              >
                {contentText}
              </ReactMarkdown>
            </div>
          </div>
          <div className="flex gap-4">
            <button
              onClick={handleSubmit}
              disabled={isLoading}
              className="flex-1 bg-cyan-500 text-white px-4 py-2 rounded disabled:bg-gray-700"
            >
              {isLoading ? "Saving..." : "Save Changes"}
            </button>
            <button
              onClick={onCancel}
              disabled={isLoading}
              className="flex-1 bg-gray-600 text-white px-4 py-2 rounded disabled:bg-gray-700"
            >
              Cancel
            </button>
          </div>
        </div>
      ) : (
        <div className="flex flex-col gap-4">
          <input
            type="text"
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            placeholder="Page Title"
            className="p-2 bg-gray-800 text-white rounded"
            required
          />
          <SlugField
            value={slug}
            onChange={handleSlugChange}
            serverError={slugServerError}
          />
          <div className="relative">
            <textarea
              value={contentText}
              onChange={handleContentChange}
              placeholder="Content (Markdown supported)"
              className="p-2 bg-gray-800 text-white rounded min-h-[400px] font-mono w-full"
              required
            />
            {showWarning && (
              <div className="absolute top-0 right-0 bg-red-500 text-white px-3 py-1 rounded m-2 text-sm">
                Please use the title field for main headings instead of # or
                &lt;h1&gt;
              </div>
            )}
          </div>
          <div className="flex gap-4">
            <button
              onClick={handleSubmit}
              disabled={isLoading}
              className="flex-1 bg-cyan-500 text-white px-4 py-2 rounded disabled:bg-gray-700"
            >
              {isLoading ? "Saving..." : "Save Changes"}
            </button>
            <button
              onClick={onCancel}
              disabled={isLoading}
              className="flex-1 bg-gray-600 text-white px-4 py-2 rounded disabled:bg-gray-700"
            >
              Cancel
            </button>
          </div>
        </div>
      )}
    </div>
  );
};

export default EditContent;
