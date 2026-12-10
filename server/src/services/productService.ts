import pool from "../db";
import { SORT_STRATEGIES } from "../config/productConfig";

export type ProductFilters = {
  categoryId: number | undefined;
  minPrice: number | undefined;
  maxPrice: number | undefined;
  variantFilters: { column: string; values: string[] }[];
  attributes: { name: string; values: string[] }[];
};

export async function listProducts(
  filters: ProductFilters,
  strategy: string,
  limit: number,
  cursor: { id: number; price: string } | null
) {
  const conditions: string[] = [];
  const params: any[] = [];
  const sortOption = SORT_STRATEGIES[strategy];

  // 0. Shop shows only active products (admin can hide them)
  conditions.push("p.is_active = TRUE");

  // 1. Category (+ sub-categories)
  if (filters.categoryId !== undefined) {
    params.push(filters.categoryId);
    const categoryIndex = params.length;
    conditions.push(
      "(p.category_id = $" + categoryIndex +
      " OR p.category_id IN (SELECT id FROM categories WHERE parent_id = $" + categoryIndex + "))"
    );
  }

  // 2. Price range
  if (filters.minPrice !== undefined) {
    params.push(filters.minPrice);
    conditions.push("p.price >= $" + params.length);
  }
  if (filters.maxPrice !== undefined) {
    params.push(filters.maxPrice);
    conditions.push("p.price <= $" + params.length);
  }

  // 3. Variant filters → all in ONE EXISTS (same variant)
  if (filters.variantFilters.length > 0) {
    let variantSql =
      "EXISTS (SELECT 1 FROM product_variants v WHERE v.product_id = p.id AND v.stock > 0";

    for (let i = 0; i < filters.variantFilters.length; i++) {
      const variantFilter = filters.variantFilters[i];
      params.push(variantFilter.values);
      variantSql = variantSql + " AND LOWER(" + variantFilter.column + ") = ANY($" + params.length + ")";
    }

    variantSql = variantSql + ")";
    conditions.push(variantSql);
  }

  // 4. Attribute filters → one EXISTS each (AND between, OR within)
  for (let i = 0; i < filters.attributes.length; i++) {
    const attribute = filters.attributes[i];

    params.push(attribute.name);
    const nameIndex = params.length;
    params.push(attribute.values);
    const valuesIndex = params.length;

    conditions.push(
      "EXISTS (SELECT 1 FROM product_attribute_values pav" +
      " JOIN attribute_values av ON av.id = pav.attribute_value_id" +
      " JOIN attributes a ON a.id = av.attribute_id" +
      " WHERE pav.product_id = p.id" +
      " AND a.name = $" + nameIndex +
      " AND av.value = ANY($" + valuesIndex + "))"
    );
  }

  // 5. Cursor
  if (cursor !== null) {
    let operator = ">";
    if (sortOption.direction === "desc") {
      operator = "<";
    }

    if (sortOption.cursorType === "price") {
      params.push(cursor.price);
      const priceIndex = params.length;
      params.push(cursor.id);
      const idIndex = params.length;
      conditions.push("(p.price, p.id) " + operator + " ($" + priceIndex + ", $" + idIndex + ")");
    } else {
      params.push(cursor.id);
      conditions.push("p.id " + operator + " $" + params.length);
    }
  }

  // 6. WHERE + ORDER BY
  let whereClause = "";
  if (conditions.length > 0) {
    whereClause = "WHERE " + conditions.join(" AND ");
  }
  const orderClause = "ORDER BY " + sortOption.orderBy;

  // ⭐ 7. Colour filter on → show that colour's photo (fallback: main photo)
  let imageColumn = "p.image_url";
  for (let i = 0; i < filters.variantFilters.length; i++) {
    if (filters.variantFilters[i].column === 'v."color"') {
      params.push(filters.variantFilters[i].values);
      imageColumn =
        "COALESCE((SELECT i.image_path FROM product_images i" +
        " WHERE i.product_id = p.id AND LOWER(i.color) = ANY($" + params.length + ")" +
        " ORDER BY i.sort_order, i.id LIMIT 1), p.image_url)";
    }
  }

  // 8. Limit + 1
  params.push(limit + 1);
  const limitIndex = params.length;

  const sql =
    "SELECT p.id, p.name, p.price, " + imageColumn + " AS image_url, p.category_id FROM products p " +
    whereClause + " " + orderClause + " LIMIT $" + limitIndex;

  const result = await pool.query(sql, params);
  const rows = result.rows;

  let hasMore = false;
  if (rows.length > limit) {
    hasMore = true;
    rows.pop();
  }

  let nextCursor = null;
  if (hasMore === true) {
    const lastItem = rows[rows.length - 1];
    const cursorData = { id: lastItem.id, price: lastItem.price };
    nextCursor = Buffer.from(JSON.stringify(cursorData)).toString("base64url");
  }

  return { products: rows, nextCursor: nextCursor, hasMore: hasMore };
}

export async function getProductById(id: number) {
  // 1. Main product + category name
  const productResult = await pool.query(
    "SELECT p.id, p.name, p.price, p.description, p.image_url," +
    " c.id AS category_id, c.name AS category_name" +
    " FROM products p JOIN categories c ON c.id = p.category_id" +
    "  WHERE p.id = $1 AND p.is_active = TRUE",
    [id]
  );

  if (productResult.rows.length === 0) {
    return null;
  }
  const product = productResult.rows[0];

  // 2. The other 4 queries run at the same time (parallel)
  const results = await Promise.all([
    pool.query(
      "SELECT id, sku, size, color, stock FROM product_variants WHERE product_id = $1 ORDER BY color, size",
      [id]
    ),
    pool.query(
      "SELECT section, content FROM product_details WHERE product_id = $1 ORDER BY section, sort_order",
      [id]
    ),
    pool.query(
      "SELECT a.name AS attribute, av.value FROM product_attribute_values pav" +
      " JOIN attribute_values av ON av.id = pav.attribute_value_id" +
      " JOIN attributes a ON a.id = av.attribute_id" +
      " WHERE pav.product_id = $1 ORDER BY a.name",
      [id]
    ),
    pool.query(
      "SELECT ROUND(AVG(rating), 1) AS average, COUNT(*) AS count FROM reviews WHERE product_id = $1",
      [id]
    )
  ]);

  const variantRows = results[0].rows;
  const detailRows = results[1].rows;
  const attributeRows = results[2].rows;
  const ratingRow = results[3].rows[0];

  // 3. Variants: hide exact stock, send availability
  const variants = [];
  for (let i = 0; i < variantRows.length; i++) {
    const row = variantRows[i];
    variants.push({
      id: row.id,
      sku: row.sku,
      size: row.size,
      color: row.color,
      inStock: row.stock > 0,
      lowStock: row.stock > 0 && row.stock <= 5
    });
  }

  // 4. Details grouped by section: { FIT: [...], FABRIC: [...], CARE: [...] }
  const details: Record<string, string[]> = {};
  for (let i = 0; i < detailRows.length; i++) {
    const row = detailRows[i];
    if (details[row.section] === undefined) {
      details[row.section] = [];
    }
    details[row.section].push(row.content);
  }

  // 5. Attributes grouped: { gender: ["women"], material: ["cotton"] }
  const attributes: Record<string, string[]> = {};
  for (let i = 0; i < attributeRows.length; i++) {
    const row = attributeRows[i];
    if (attributes[row.attribute] === undefined) {
      attributes[row.attribute] = [];
    }
    attributes[row.attribute].push(row.value);
  }

  // 6. Rating
  let average = null;
  if (ratingRow.average !== null) {
    average = Number(ratingRow.average);
  }

  return {
    id: product.id,
    name: product.name,
    price: product.price,
    description: product.description,
    imageUrl: product.image_url,
    category: { id: product.category_id, name: product.category_name },
    variants: variants,
    details: details,
    attributes: attributes,
    rating: { average: average, count: Number(ratingRow.count) }
  };
}