/** 登録してダウンロードする DSP 製品。id は S3 のフォルダの名前で、Lambda（dsp_download）の一覧と合わせる */
export interface DspProduct {
  id: string;
  name: string;
  /** 「Beta」など。正式版なら無し */
  stage?: string;
  requirements: string;
  testedOn: string;
  /** 動作報告の場所 */
  feedbackUrl: string;
}

export const DSP_PRODUCTS: DspProduct[] = [
  {
    id: "boombaby",
    name: "BoomBaby",
    stage: "Beta",
    requirements: "macOS 11 or later, Apple Silicon only",
    testedOn: "macOS 15 and Ableton Live 12",
    feedbackUrl: "https://github.com/auditive-tokyo/BoomBaby/discussions/1",
  },
  {
    id: "dawcast",
    name: "DawCast",
    stage: "Beta",
    requirements: "macOS 12.3 or later, Apple Silicon only",
    testedOn: "macOS 15 and Ableton Live 12",
    feedbackUrl: "https://github.com/auditive-tokyo/DawCast/discussions/1",
  },
];

export const findDspProduct = (id?: string): DspProduct | undefined =>
  DSP_PRODUCTS.find((product) => product.id === id);
