import React from 'react';

// 元画像（1536x1024、大半が黒）からロゴと波線の帯だけを切り出したもの。
// 黒い地は CSS の mix-blend-mode: screen でヘッダーの背景に溶かしている。
const LOGO_SRC = import.meta.env.BASE_URL + 'images/auditive-logo-wave.webp';

const Header: React.FC = () => {
  return (
    <header className="header-footer-common site-header">
      <img
        src={LOGO_SRC}
        alt="AUDITIVE"
        width={1536}
        height={370}
        className="site-logo"
      />
      <p className="text-lg">Dark, Minimal, Experimental, Techy Drum&Bass for Bass Addicts</p>
    </header>
  );
};

export default Header;
