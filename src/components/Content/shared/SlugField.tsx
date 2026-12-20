import React from "react";
import { slugError } from "@/lib/pagePath";

interface SlugFieldProps {
  value: string;
  onChange: (slug: string) => void;
  /** サーバーに断られたときの説明（重複など）。入力し直すと呼び出し側で消す */
  serverError?: string | null;
}

/** ページの URL（`?p=`）に使う slug の入力欄。形の誤りはその場で、重複は保存時にサーバーが返す。 */
const SlugField: React.FC<SlugFieldProps> = ({ value, onChange, serverError }) => {
  const error = slugError(value) ?? serverError ?? null;
  return (
    <label className="flex flex-col gap-1 text-left text-sm">
      <span className="text-gray-300">URL slug</span>
      <input
        type="text"
        value={value}
        onChange={(e) => onChange(e.target.value.trim())}
        placeholder="bass-splitter"
        className="p-2 bg-gray-800 text-white rounded font-mono"
        aria-invalid={error ? true : undefined}
      />
      {error ? (
        <span className="text-red-400">{error}</span>
      ) : (
        <span className="text-gray-500">
          {value
            ? `URL: /?p=${value}（親メニューに入っていれば /?p=親/${value}）`
            : "空のままでも保存できます（URL にはページの ID が使われます）"}
        </span>
      )}
    </label>
  );
};

export default SlugField;
