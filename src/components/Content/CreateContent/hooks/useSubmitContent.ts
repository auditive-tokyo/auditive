import { useCallback } from "react";
import { createContent, SlugRejectedError } from "@/api/Content";
import { slugError } from "@/lib/pagePath";

interface UseSubmitContentProps {
  title: string;
  content: string;
  slug: string;
  resetForm: () => void;
  setSlugServerError: (message: string | null) => void;
  setIsLoading: (isLoading: boolean) => void;
}

export const useSubmitContent = ({
  title,
  content,
  slug,
  resetForm,
  setSlugServerError,
  setIsLoading,
}: UseSubmitContentProps) => {
  const handleSubmit = useCallback(
    async (status: "draft" | "published") => {
      // 形の誤りは入力欄に出ているので、送らずに止める
      if (slugError(slug)) return;
      setIsLoading(true);
      try {
        await createContent(title, content, status, slug || undefined);
        alert(
          `Content ${
            status === "draft" ? "saved as draft" : "published"
          } successfully!`,
        );
        resetForm();
      } catch (error) {
        if (error instanceof SlugRejectedError) {
          // 入力は残したまま、slug の欄に理由を出す
          setSlugServerError(error.message);
        } else {
          console.error("Error creating content:", error);
          alert("Failed to create content");
        }
      } finally {
        setIsLoading(false);
      }
    },
    [title, content, slug, resetForm, setSlugServerError, setIsLoading],
  );

  return { handleSubmit };
};
