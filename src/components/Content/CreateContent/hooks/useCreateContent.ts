import { useState } from 'react';
import { slugify } from '@/lib/pagePath';
import { useSubmitContent } from './useSubmitContent';

interface UseCreateContentReturn {
  title: string;
  content: string;
  slug: string;
  slugServerError: string | null;
  isLoading: boolean;
  setTitle: (title: string) => void;
  setContent: (content: string) => void;
  setSlug: (slug: string) => void;
  handleSubmit: (status: 'draft' | 'published') => Promise<void>;
}

export const useCreateContent = (): UseCreateContentReturn => {
  const [title, setTitle] = useState('');
  const [content, setContent] = useState('');
  const [slug, setSlug] = useState('');
  // 手で slug を直したら、それ以降はタイトルから上書きしない
  const [slugEdited, setSlugEdited] = useState(false);
  const [slugServerError, setSlugServerError] = useState<string | null>(null);
  const [isLoading, setIsLoading] = useState(false);

  const updateTitle = (newTitle: string) => {
    setTitle(newTitle);
    if (!slugEdited) {
      setSlug(slugify(newTitle));
      setSlugServerError(null);
    }
  };

  const updateSlug = (newSlug: string) => {
    setSlug(newSlug);
    setSlugEdited(true);
    setSlugServerError(null);
  };

  const resetForm = () => {
    setTitle('');
    setContent('');
    setSlug('');
    setSlugEdited(false);
    setSlugServerError(null);
  };

  const { handleSubmit } = useSubmitContent({
    title,
    content,
    slug,
    resetForm,
    setSlugServerError,
    setIsLoading
  });

  return {
    title,
    content,
    slug,
    slugServerError,
    isLoading,
    setTitle: updateTitle,
    setContent,
    setSlug: updateSlug,
    handleSubmit
  };
};
