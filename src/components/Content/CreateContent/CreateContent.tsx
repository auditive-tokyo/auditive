import React, { useState } from "react";
import { useCreateContent } from "./hooks/useCreateContent";
import { ActionButtons } from "./components/ActionButtons";
import EditablePreview from "../shared/EditablePreview";
import SlugField from "../shared/SlugField";
import ContentTextarea from "../shared/ContentTextarea";

const CreateContent: React.FC = () => {
  const [preview, setPreview] = useState(false);
  const {
    title,
    content,
    slug,
    slugServerError,
    isLoading,
    setTitle,
    setContent,
    setSlug,
    handleSubmit,
  } = useCreateContent();

  const isEditMode = !preview;

  return (
    <div className="content-wrapper">
      <h2 className="mb-4">Create New Page</h2>
      <div className="flex gap-4 mb-4">
        <button
          onClick={() => setPreview(false)}
          className={`px-4 py-2 rounded ${
            isEditMode ? "bg-cyan-500" : "bg-gray-700"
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

      {isEditMode ? (
        <form
          className="flex flex-col gap-4"
          onSubmit={(e) => e.preventDefault()}
        >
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
            onChange={setSlug}
            serverError={slugServerError}
          />
          <ContentTextarea value={content} onChange={setContent} />
          <ActionButtons isLoading={isLoading} onSubmit={handleSubmit} />
        </form>
      ) : (
        <div className="flex flex-col gap-4">
          <div className="preview-content bg-gray-800 p-4 rounded">
            <h1 className="mb-4">{title}</h1>
            <EditablePreview content={content} onChange={setContent} />
          </div>
          <ActionButtons isLoading={isLoading} onSubmit={handleSubmit} />
        </div>
      )}
    </div>
  );
};

export default CreateContent;
