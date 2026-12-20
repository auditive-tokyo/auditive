import { useState, useEffect, useCallback } from "react";
import { SiteConfig } from "@/types";
import {
  getSiteConfig,
  updateSiteConfig as updateSiteConfigApi,
} from "@/api/siteConfig";

// このフックは App とメニューがそれぞれ使い、状態は別々に持つ。片方で設定を変えたら
// もう片方にも伝える（伝えないと、メニューでデフォルトを変えても App は古いデフォルトを
// トップ（/）に表示し、新しいデフォルトに `?p=` を付けてしまう）
const siteConfigChanged = new EventTarget();

class SiteConfigChangeEvent extends Event {
  constructor(readonly config: SiteConfig) {
    super("change");
  }
}

export const useSiteSettings = () => {
  const [isLoading, setIsLoading] = useState<boolean>(true);
  const [siteConfig, setSiteConfig] = useState<SiteConfig | null>(null);
  const [defaultPageId, setDefaultPageId] = useState<string | null>(null); // nullで開始
  // 読み込みに失敗した（設定が無いのではなく、通信や API のエラー）
  const [loadError, setLoadError] = useState(false);

  // サイト設定を更新する（内部用）
  const updateSiteConfigInternal = useCallback(
    async (id: string, newDefaultPageId?: string, newMenuOrder?: string[]) => {
      const updated = await updateSiteConfigApi(
        id,
        newDefaultPageId,
        newMenuOrder,
      );
      siteConfigChanged.dispatchEvent(new SiteConfigChangeEvent(updated));
      return updated;
    },
    [],
  );

  // サイト設定を取得する
  const fetchSiteConfig = useCallback(async () => {
    setIsLoading(true);
    setLoadError(false);
    try {
      const data = await getSiteConfig();
      setSiteConfig(data);
      // まだ一度も保存されていなければ、お問い合わせをデフォルトにする（保存はしない）
      setDefaultPageId(data?.defaultPageId || "contact");
    } catch (error) {
      // 以前はここで初期設定を書き込んでいた。訪問者は書き込めないので「Loading...」のまま
      // 止まり、ログイン中だと一時的なエラーでメニューの並びまで空で上書きしていた
      console.error("Error fetching site config:", error);
      setLoadError(true);
    } finally {
      setIsLoading(false);
    }
  }, []);

  // 自分を含め、どこかで設定が変わったら反映する
  useEffect(() => {
    const handleChange = (event: Event) => {
      const { config } = event as SiteConfigChangeEvent;
      setSiteConfig(config);
      if (config.defaultPageId) {
        setDefaultPageId(config.defaultPageId);
      }
    };
    siteConfigChanged.addEventListener("change", handleChange);
    return () => siteConfigChanged.removeEventListener("change", handleChange);
  }, []);

  // ページ読み込み時にサイト設定を取得
  useEffect(() => {
    void fetchSiteConfig(); // 失敗は fetchSiteConfig の中の catch で受けている
  }, [fetchSiteConfig]);

  // サイト設定を更新する（外部API用）
  const updateSiteConfig = useCallback(
    async (id: string, newDefaultPageId?: string, newMenuOrder?: string[]) => {
      try {
        await updateSiteConfigInternal(id, newDefaultPageId, newMenuOrder);
        return true;
      } catch (error) {
        console.error("Error updating site config:", error);
        return false;
      }
    },
    [updateSiteConfigInternal],
  );

  // デフォルトページIDを設定する
  const setDefaultPage = useCallback(
    async (pageId: string) => {
      return await updateSiteConfig("siteConfig", pageId);
    },
    [updateSiteConfig],
  );

  // メニュー順序を設定する
  const setMenuOrder = useCallback(
    async (menuOrder: string[]) => {
      return await updateSiteConfig("siteConfig", undefined, menuOrder);
    },
    [updateSiteConfig],
  );

  return {
    isLoading,
    loadError,
    defaultPageId,
    menuOrder: siteConfig?.menuOrder || [],
    setDefaultPage,
    setMenuOrder,
  };
};
