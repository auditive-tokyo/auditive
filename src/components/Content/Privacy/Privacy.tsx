import React from "react";
import ReactMarkdown from "react-markdown";
import { markdownComponents } from "../shared/markdownComponents";
import policy from "./privacy.md?raw";

/** プライバシーポリシー（`?p=privacy`）。文面は privacy.md */
const Privacy: React.FC = () => (
  <div className="content-wrapper">
    <h1 className="mb-6 text-center">Privacy Policy</h1>
    <div className="prose prose-invert max-w-none">
      <ReactMarkdown components={markdownComponents}>{policy}</ReactMarkdown>
    </div>
  </div>
);

export default Privacy;
