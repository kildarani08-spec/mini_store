import pool from "../db";
import { embed, toSqlVector } from "../lib/embeddings";

const CANDIDATES = 30;        // step 1: how many the AI brings back
const MIN_SCORE = 0.3;        // never show below this
const MAX_GAP = 0.2;          // only keep results close to the best one
const NAME_BONUS = 0.25;      // a query word is in the product name
const CATEGORY_BONUS = 0.25;  // a query word is the category (pants, shoes...)

const STOP_WORDS = ["for", "the", "a", "an", "and", "with", "to", "in", "of", "some", "something", "me", "my", "show"];
const GIRL_WORDS = ["girl", "girls", "women", "woman", "ladies"];
const BOY_WORDS = ["boy", "boys", "men", "man", "mens"];

// "Pants for Girls!" → ["pants", "girls"]
function queryWords(query: string) {
  const parts = query.toLowerCase().split(/[^a-z0-9]+/);
  const words: string[] = [];
  for (let i = 0; i < parts.length; i++) {
    if (parts[i].length >= 2 && STOP_WORDS.indexOf(parts[i]) === -1) {
      words.push(parts[i]);
    }
  }
  return words;
}

// "pants" → "pant", so it also matches "Palazzo Pant"
function stem(word: string) {
  if (word.length > 3 && word.endsWith("s")) {
    return word.substring(0, word.length - 1);
  }
  return word;
}

function hasAny(words: string[], list: string[]) {
  for (let i = 0; i < words.length; i++) {
    if (list.indexOf(words[i]) !== -1) {
      return true;
    }
  }
  return false;
}

export async function smartSearch(query: string, limit: number) {
  // Step 1: AI finds the closest products by meaning
  const vector = await embed(query);
  const result = await pool.query(
    "SELECT p.id, p.name, p.price, c.name AS category_name, parent.name AS parent_name," +
    " (SELECT i.image_path FROM product_images i WHERE i.product_id = p.id ORDER BY i.sort_order, i.id LIMIT 1) AS thumbnail," +
    " 1 - (p.embedding <=> $1::vector) AS meaning" +
    " FROM products p" +
    " JOIN categories c ON c.id = p.category_id" +
    " LEFT JOIN categories parent ON parent.id = c.parent_id" +
    " WHERE p.is_active = TRUE AND p.embedding IS NOT NULL" +
    " ORDER BY p.embedding <=> $1::vector LIMIT $2",
    [toSqlVector(vector), CANDIDATES]
  );

  // Step 2: re-rank with simple word rules
  const words = queryWords(query);
  const wantsGirls = hasAny(words, GIRL_WORDS);
  const wantsBoys = hasAny(words, BOY_WORDS);

  const ranked: any[] = [];
  for (let i = 0; i < result.rows.length; i++) {
    const row = result.rows[i];
    const name = row.name.toLowerCase();
    let category = row.category_name.toLowerCase();
    if (row.parent_name !== null) {
      category = category + " " + row.parent_name.toLowerCase();
    }

    // "girls" asked → skip boys products (and the other way round)
    if (wantsGirls && wantsBoys === false && name.startsWith("boy")) {
      continue;
    }
    if (wantsBoys && wantsGirls === false && name.startsWith("girl")) {
      continue;
    }

    let score = Number(row.meaning);
    for (let w = 0; w < words.length; w++) {
      const word = stem(words[w]);
      if (name.indexOf(word) !== -1) {
        score = score + NAME_BONUS;
      }
      if (category.indexOf(word) !== -1) {
        score = score + CATEGORY_BONUS;
      }
    }
    row.score = Number(score.toFixed(2));
    ranked.push(row);
  }

  ranked.sort(function (a, b) {
    return b.score - a.score;
  });

  // Step 3: keep only good results, close to the best one
  const products: any[] = [];
  if (ranked.length === 0) {
    return { exact: true, products: products };
  }
  const best = ranked[0].score;
  for (let i = 0; i < ranked.length && products.length < limit; i++) {
    if (ranked[i].score >= MIN_SCORE && ranked[i].score >= best - MAX_GAP) {
      products.push(ranked[i]);
    }
  }

  // Nothing strong → show the 4 closest instead of an empty page
  if (products.length === 0) {
    for (let i = 0; i < ranked.length && i < 4; i++) {
      products.push(ranked[i]);
    }
    return { exact: false, products: products };
  }
  return { exact: true, products: products };
}