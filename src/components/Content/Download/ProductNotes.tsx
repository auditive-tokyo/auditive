import React from "react";
import { DspProduct } from "@/lib/dspProducts";

/** 対応環境と、動作を確認した環境 */
const ProductNotes: React.FC<{ product: DspProduct }> = ({ product }) => (
  <div className="mt-1 text-sm text-gray-300">
    {product.requirements}. Tested on {product.testedOn}.
  </div>
);

export default ProductNotes;
