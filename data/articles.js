// data/articles.js
// 散文閱讀的唯一資料來源：合併 part1-5。渲染、計時與
// 領取積分在 modules/reading.js，此檔不再重複該邏輯。
import { articles_part1 } from './articles-part1.js';
import { articles_part2 } from './articles-part2.js';
import { articles_part3 } from './articles-part3.js';
import { articles_part4 } from './articles-part4.js';
import { articles_part5 } from './articles-part5.js';

export const articlesData = [
  ...articles_part1,
  ...articles_part2,
  ...articles_part3,
  ...articles_part4,
  ...articles_part5
];
