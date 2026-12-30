import React from "react";
import ContentLink from "./Content/shared/ContentLink";

const Footer: React.FC = () => {
  return (
    <footer className="header-footer-common">
      <p className="text-lg">© 2026 AUDITIVE. All rights reserved.</p>
      <ContentLink
        href="/?p=privacy"
        className="text-sm text-gray-400 transition-colors hover:text-cyan-400"
      >
        Privacy Policy
      </ContentLink>
    </footer>
  );
};

export default Footer;
