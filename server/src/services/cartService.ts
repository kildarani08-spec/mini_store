import pool from "../db";
import { toPaise, toRupees } from "../lib/money";

export type CartOwner = {
  userId: number | null;
  guestToken: string | null;
};

const NOT_AVAILABLE = "This item is no longer available";

function getLimit(stock: number, maxQty: number) {
  if (stock < maxQty) {
    return stock;
  }
  return maxQty;
}

async function touchCart(cartId: number) {
  await pool.query("UPDATE carts SET updated_at = NOW() WHERE id = $1", [cartId]);
}

// ---------- Find / create cart ----------
export async function findCartId(owner: CartOwner) {
  let result = null;

  if (owner.userId !== null) {
    result = await pool.query("SELECT id FROM carts WHERE user_id = $1", [owner.userId]);
  } else if (owner.guestToken !== null) {
    result = await pool.query("SELECT id FROM carts WHERE guest_token = $1", [owner.guestToken]);
  } else {
    return null;
  }

  if (result.rows.length === 0) {
    return null;
  }
  return result.rows[0].id;
}

export async function getOrCreateCartId(owner: CartOwner) {
  const existingId = await findCartId(owner);
  if (existingId !== null) {
    return existingId;
  }

  let result = null;
  if (owner.userId !== null) {
    result = await pool.query(
      "INSERT INTO carts (user_id) VALUES ($1) ON CONFLICT (user_id) DO UPDATE SET updated_at = NOW() RETURNING id",
      [owner.userId]
    );
  } else {
    result = await pool.query(
      "INSERT INTO carts (guest_token) VALUES ($1) ON CONFLICT (guest_token) DO UPDATE SET updated_at = NOW() RETURNING id",
      [owner.guestToken]
    );
  }
  return result.rows[0].id;
}

// ---------- Show cart (always CURRENT prices + stock + visibility from DB) ----------
export async function getCartDetails(cartId: number | null) {
  const emptyCart = { items: [], itemCount: 0, subtotal: "0.00", warnings: [] };
  if (cartId === null) {
    return emptyCart;
  }

  const result = await pool.query(
    "SELECT ci.id, ci.variant_id, ci.quantity," +
    " v.sku, v.size, v.color, v.stock," +
    " p.id AS product_id, p.name, p.price, p.is_active," +
    " COALESCE((SELECT pi.image_path FROM product_images pi WHERE pi.product_id = p.id AND pi.color = v.color ORDER BY pi.sort_order LIMIT 1), p.image_url) AS image_url" +
    " FROM cart_items ci" +
    " JOIN product_variants v ON v.id = ci.variant_id" +
    " JOIN products p ON p.id = v.product_id" +
    " WHERE ci.cart_id = $1" +
    " ORDER BY ci.added_at",
    [cartId]
  );

  const items = [];
  const warnings: string[] = [];
  let subtotalPaise = 0;
  let itemCount = 0;

  for (let i = 0; i < result.rows.length; i++) {
    const row = result.rows[i];
    const label = row.name + " (" + row.color + ", " + row.size + ")";
    const lineTotalPaise = toPaise(row.price) * row.quantity;

    // Hidden by admin → keep it visible so the customer understands, but don't count it
    if (row.is_active === false) {
      warnings.push(label + " is no longer available. Please remove it.");
    } else {
      subtotalPaise = subtotalPaise + lineTotalPaise;
      itemCount = itemCount + row.quantity;

      if (row.stock === 0) {
        warnings.push(label + " is out of stock");
      } else if (row.stock < row.quantity) {
        warnings.push("Only " + row.stock + " left of " + label);
      }
    }

    let available = row.stock >= row.quantity;
    if (row.is_active === false) {
      available = false;
    }

    items.push({
      id: row.id,
      variantId: row.variant_id,
      productId: row.product_id,
      name: row.name,
      sku: row.sku,
      size: row.size,
      color: row.color,
      imageUrl: row.image_url,
      price: row.price,
      quantity: row.quantity,
      lineTotal: toRupees(lineTotalPaise),
      available: available,
      discontinued: row.is_active === false
    });
  }

  return {
    items: items,
    itemCount: itemCount,
    subtotal: toRupees(subtotalPaise),
    warnings: warnings
  };
}

// ---------- Add item ----------
export async function addItem(cartId: number, variantId: number, quantity: number, maxQty: number) {
  const variantResult = await pool.query(
    "SELECT v.stock, p.is_active FROM product_variants v JOIN products p ON p.id = v.product_id WHERE v.id = $1",
    [variantId]
  );
  if (variantResult.rows.length === 0) {
    return { ok: false, status: 404, message: "Item not found" };
  }
  if (variantResult.rows[0].is_active === false) {
    return { ok: false, status: 404, message: NOT_AVAILABLE };
  }

  const stock = variantResult.rows[0].stock;
  const limit = getLimit(stock, maxQty);
  if (limit <= 0) {
    return { ok: false, status: 409, message: "This item is out of stock" };
  }

  const existingResult = await pool.query(
    "SELECT quantity FROM cart_items WHERE cart_id = $1 AND variant_id = $2",
    [cartId, variantId]
  );
  let existingQty = 0;
  if (existingResult.rows.length > 0) {
    existingQty = existingResult.rows[0].quantity;
  }

  let newQty = existingQty + quantity;
  let message = null;
  if (newQty > limit) {
    newQty = limit;
    message = "Only " + limit + " of this item can be added";
  }

  await pool.query(
    "INSERT INTO cart_items (cart_id, variant_id, quantity) VALUES ($1, $2, $3)" +
    " ON CONFLICT (cart_id, variant_id) DO UPDATE SET quantity = EXCLUDED.quantity",
    [cartId, variantId, newQty]
  );
  await touchCart(cartId);

  return { ok: true, status: 200, message: message };
}

// ---------- Change quantity ----------
export async function updateItem(cartId: number, itemId: number, quantity: number, maxQty: number) {
  // "AND ci.cart_id = $2" → you can only change items in YOUR cart
  const itemResult = await pool.query(
    "SELECT v.stock, p.is_active FROM cart_items ci" +
    " JOIN product_variants v ON v.id = ci.variant_id" +
    " JOIN products p ON p.id = v.product_id" +
    " WHERE ci.id = $1 AND ci.cart_id = $2",
    [itemId, cartId]
  );
  if (itemResult.rows.length === 0) {
    return { ok: false, status: 404, message: "Cart item not found" };
  }
  if (itemResult.rows[0].is_active === false) {
    return { ok: false, status: 409, message: NOT_AVAILABLE };
  }

  const limit = getLimit(itemResult.rows[0].stock, maxQty);
  if (limit <= 0) {
    return { ok: false, status: 409, message: "This item is out of stock" };
  }

  let newQty = quantity;
  let message = null;
  if (newQty > limit) {
    newQty = limit;
    message = "Only " + limit + " of this item can be added";
  }

  await pool.query(
    "UPDATE cart_items SET quantity = $1 WHERE id = $2 AND cart_id = $3",
    [newQty, itemId, cartId]
  );
  await touchCart(cartId);

  return { ok: true, status: 200, message: message };
}

// ---------- Remove item ----------
export async function removeItem(cartId: number, itemId: number) {
  const result = await pool.query(
    "DELETE FROM cart_items WHERE id = $1 AND cart_id = $2",
    [itemId, cartId]
  );
  if (result.rowCount === 0) {
    return false;
  }
  await touchCart(cartId);
  return true;
}

// ---------- Merge guest cart into user cart (on login) ----------
export async function mergeGuestCart(guestToken: string, userId: number, maxQty: number) {
  const messages: string[] = [];
  const client = await pool.connect();

  try {
    await client.query("BEGIN");

    const guestCart = await client.query("SELECT id FROM carts WHERE guest_token = $1", [guestToken]);
    if (guestCart.rows.length === 0) {
      await client.query("COMMIT");
      return messages;
    }
    const guestCartId = guestCart.rows[0].id;

    const userCart = await client.query(
      "INSERT INTO carts (user_id) VALUES ($1) ON CONFLICT (user_id) DO UPDATE SET updated_at = NOW() RETURNING id",
      [userId]
    );
    const userCartId = userCart.rows[0].id;

    const guestItems = await client.query(
      "SELECT ci.variant_id, ci.quantity, v.stock, v.color, v.size, p.name, p.is_active" +
      " FROM cart_items ci" +
      " JOIN product_variants v ON v.id = ci.variant_id" +
      " JOIN products p ON p.id = v.product_id" +
      " WHERE ci.cart_id = $1",
      [guestCartId]
    );

    for (let i = 0; i < guestItems.rows.length; i++) {
      const item = guestItems.rows[i];
      const label = item.name + " (" + item.color + ", " + item.size + ")";
      const limit = getLimit(item.stock, maxQty);

      if (item.is_active === false) {
        messages.push(label + " is no longer available and was not added");
      } else if (limit <= 0) {
        messages.push(label + " is out of stock and was not added");
      } else {
        const existing = await client.query(
          "SELECT quantity FROM cart_items WHERE cart_id = $1 AND variant_id = $2",
          [userCartId, item.variant_id]
        );
        let existingQty = 0;
        if (existing.rows.length > 0) {
          existingQty = existing.rows[0].quantity;
        }

        let newQty = existingQty + item.quantity;
        if (newQty > limit) {
          newQty = limit;
          messages.push("Only " + limit + " of " + label + " are available, so we updated your cart");
        }

        await client.query(
          "INSERT INTO cart_items (cart_id, variant_id, quantity) VALUES ($1, $2, $3)" +
          " ON CONFLICT (cart_id, variant_id) DO UPDATE SET quantity = EXCLUDED.quantity",
          [userCartId, item.variant_id, newQty]
        );
      }
    }

    // Guest cart is no longer needed (its items are deleted by ON DELETE CASCADE)
    await client.query("DELETE FROM carts WHERE id = $1", [guestCartId]);
    await client.query("COMMIT");
  } catch (error) {
    await client.query("ROLLBACK");
    throw error;
  } finally {
    client.release();
  }

  return messages;
}