import { pipeline } from "@huggingface/transformers";

const MODEL = "Xenova/all-MiniLM-L6-v2";      // 384 numbers per text

// Load the model only once (first call), every later call reuses it
let loading: Promise<any> | null = null;

function getModel() {
  if (loading === null) {
    loading = pipeline("feature-extraction", MODEL);
  }
  return loading;
}

// "girls flip flop" → [0.021, -0.113, ... 384 numbers]
export async function embed(text: string) {
  const model = await getModel();
  const output = await model(text, { pooling: "mean", normalize: true });
  const values: number[] = [];
  for (let i = 0; i < output.data.length; i++) {
    values.push(Number(output.data[i]));
  }
  return values;
}

// [0.1, 0.2] → "[0.1,0.2]"  (the text format pgvector accepts)
export function toSqlVector(values: number[]) {
  return "[" + values.join(",") + "]";
}

// One product → one sentence that describes it
export function productText(product: any) {
  let text = product.name + ". Category: " + product.category;
  if (product.parent_category !== null) {
    text = text + ", " + product.parent_category;
  }
  if (product.colors !== null) {
    text = text + ". Colors: " + product.colors;
  }
  if (product.description !== null) {
    text = text + ". " + product.description;
  }
  return text;
}