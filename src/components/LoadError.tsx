import React from "react";

/** 読み込みに失敗したときの表示。「Loading...」のまま止めずに、再読み込みを促す。 */
const LoadError: React.FC<{ message: string }> = ({ message }) => (
  <div className="flex flex-col items-center gap-4 text-center">
    <p>{message}</p>
    <button
      type="button"
      onClick={() => globalThis.location.reload()}
      className="rounded bg-cyan-600 px-4 py-2 text-white transition-colors hover:bg-cyan-500"
    >
      Reload
    </button>
  </div>
);

export default LoadError;
