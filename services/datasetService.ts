import axios from 'axios';

import { getApiBasePath } from './apiConfig';

const API_BASE = getApiBasePath();

export interface DatasetSample {
  imageUrl: string;
  detectedText: string;
  confidence?: number;
  box?: { xmin: number; ymin: number; xmax: number; ymax: number };
  imageWidth?: number;
  imageHeight?: number;
}

export const datasetService = {
  async autoAdd(sample: DatasetSample): Promise<{ added: boolean; id?: string; reason?: string }> {
    const res = await axios.post(`${API_BASE}/dataset/auto-add`, {
      image_url: sample.imageUrl,
      detected_text: sample.detectedText,
      confidence: sample.confidence,
      bounding_box: sample.box || null,
      image_width: sample.imageWidth,
      image_height: sample.imageHeight
    }, { timeout: 8000 });
    return res.data || { added: false };
  }
};
