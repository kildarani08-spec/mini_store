const SAFE_COLUMN_NAME = /^[a-z_][a-z0-9_]*$/;

// "Black, Blue" → ["black", "blue"]   (anything else → null)
export function splitList(text: any) {
  if (typeof text !== "string") {
    return null;
  }
  const parts = text.split(",");
  const result: string[] = [];
  for (let i = 0; i < parts.length; i++) {
    const item = parts[i].trim().toLowerCase();
    if (item !== "") {
      result.push(item);
    }
  }
  if (result.length === 0) {
    return null;
  }
  return result;
}

function readPrice(value: any) {
  if (typeof value !== "string" || value === "") {
    return undefined;
  }
  const number = Number(value);
  if (Number.isFinite(number) === false || number < 0) {
    return undefined;
  }
  return number;
}

// URL query → filters. Only filters that are active in filter_options are read.
export function readFilters(query: any, configFilters: any[]) {
  const variantFilters: { column: string; values: string[] }[] = [];
  const attributes: { name: string; values: string[] }[] = [];

  for (let i = 0; i < configFilters.length; i++) {
    const filter = configFilters[i];
    const values = splitList(query[filter.filter_key]);
    if (values === null) {
      continue;
    }
    if (filter.filter_type === "variant") {
      if (SAFE_COLUMN_NAME.test(filter.source)) {
        variantFilters.push({ column: 'v."' + filter.source + '"', values: values });
      }
    } else {
      attributes.push({ name: filter.source, values: values });
    }
  }

  return {
    minPrice: readPrice(query.minPrice),
    maxPrice: readPrice(query.maxPrice),
    variantFilters: variantFilters,
    attributes: attributes
  };
}

// Filters → SQL conditions (pushed into conditions + params)
export function addFilterConditions(filters: any, conditions: string[], params: any[]) {
  if (filters.minPrice !== undefined) {
    params.push(filters.minPrice);
    conditions.push("p.price >= $" + params.length);
  }
  if (filters.maxPrice !== undefined) {
    params.push(filters.maxPrice);
    conditions.push("p.price <= $" + params.length);
  }

  // Color + size on the SAME in-stock variant
  if (filters.variantFilters.length > 0) {
    let variantSql = "EXISTS (SELECT 1 FROM product_variants v WHERE v.product_id = p.id AND v.stock > 0";
    for (let i = 0; i < filters.variantFilters.length; i++) {
      params.push(filters.variantFilters[i].values);
      variantSql = variantSql + " AND LOWER(" + filters.variantFilters[i].column + ") = ANY($" + params.length + ")";
    }
    conditions.push(variantSql + ")");
  }

  // Each attribute group: one EXISTS (AND between groups, OR inside a group)
  for (let i = 0; i < filters.attributes.length; i++) {
    params.push(filters.attributes[i].name);
    const nameIndex = params.length;
    params.push(filters.attributes[i].values);
    const valuesIndex = params.length;
    conditions.push(
      "EXISTS (SELECT 1 FROM product_attribute_values pav" +
      " JOIN attribute_values av ON av.id = pav.attribute_value_id" +
      " JOIN attributes a ON a.id = av.attribute_id" +
      " WHERE pav.product_id = p.id AND a.name = $" + nameIndex +
      " AND LOWER(av.value) = ANY($" + valuesIndex + "))"
    );
  }
}