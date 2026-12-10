import pool from "../db";

// API field name → DB column name (only these can be updated)
const FIELD_TO_COLUMN = [
  ["name", "full_name"],
  ["phone", "phone"],
  ["line1", "line1"],
  ["line2", "line2"],
  ["city", "city"],
  ["state", "state"],
  ["pincode", "pincode"]
];

const SELECT_COLUMNS = "id, full_name, phone, line1, line2, city, state, pincode, is_default";

function toAddress(row: any) {
  return {
    id: row.id,
    name: row.full_name,
    phone: row.phone,
    line1: row.line1,
    line2: row.line2,
    city: row.city,
    state: row.state,
    pincode: row.pincode,
    isDefault: row.is_default
  };
}

// ---------- List ----------
export async function listAddresses(userId: number) {
  const result = await pool.query(
    "SELECT " + SELECT_COLUMNS + " FROM addresses WHERE user_id = $1 ORDER BY is_default DESC, id DESC",
    [userId]
  );
  const addresses = [];
  for (let i = 0; i < result.rows.length; i++) {
    addresses.push(toAddress(result.rows[i]));
  }
  return addresses;
}

// ---------- Create ----------
export async function createAddress(userId: number, data: any, maxPerUser: number) {
  const client = await pool.connect();
  try {
    await client.query("BEGIN");

    const countResult = await client.query("SELECT COUNT(*) FROM addresses WHERE user_id = $1", [userId]);
    const count = Number(countResult.rows[0].count);
    if (count >= maxPerUser) {
      await client.query("ROLLBACK");
      return { ok: false, status: 409, message: "You can save up to " + maxPerUser + " addresses", address: null };
    }

    // First address → always default
    let makeDefault = data.isDefault;
    if (count === 0) {
      makeDefault = true;
    }
    if (makeDefault === true) {
      await client.query(
        "UPDATE addresses SET is_default = FALSE WHERE user_id = $1 AND is_default = TRUE",
        [userId]
      );
    }

    let line2 = null;
    if (data.line2 !== undefined) {
      line2 = data.line2;
    }

    const result = await client.query(
      "INSERT INTO addresses (user_id, full_name, phone, line1, line2, city, state, pincode, is_default)" +
      " VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9) RETURNING " + SELECT_COLUMNS,
      [userId, data.name, data.phone, data.line1, line2, data.city, data.state, data.pincode, makeDefault]
    );

    await client.query("COMMIT");
    return { ok: true, status: 201, message: "Address added", address: toAddress(result.rows[0]) };
  } catch (error) {
    await client.query("ROLLBACK");
    throw error;
  } finally {
    client.release();
  }
}

// ---------- Update ----------
export async function updateAddress(userId: number, addressId: number, data: any) {
  const params: any[] = [];
  const parts: string[] = [];

  for (let i = 0; i < FIELD_TO_COLUMN.length; i++) {
    const field = FIELD_TO_COLUMN[i][0];
    const column = FIELD_TO_COLUMN[i][1];
    if (data[field] !== undefined) {
      params.push(data[field]);
      parts.push(column + " = $" + params.length);
    }
  }

  params.push(addressId);
  const idIndex = params.length;
  params.push(userId);
  const userIndex = params.length;

  const result = await pool.query(
    "UPDATE addresses SET " + parts.join(", ") + ", updated_at = NOW()" +
    " WHERE id = $" + idIndex + " AND user_id = $" + userIndex +
    " RETURNING " + SELECT_COLUMNS,
    params
  );

  if (result.rows.length === 0) {
    return null;
  }
  return toAddress(result.rows[0]);
}

// ---------- Delete ----------
export async function deleteAddress(userId: number, addressId: number) {
  const client = await pool.connect();
  try {
    await client.query("BEGIN");

    const result = await client.query(
      "DELETE FROM addresses WHERE id = $1 AND user_id = $2 RETURNING is_default",
      [addressId, userId]
    );
    if (result.rows.length === 0) {
      await client.query("ROLLBACK");
      return false;
    }

    // Deleted the default → newest remaining address becomes default
    if (result.rows[0].is_default === true) {
      await client.query(
        "UPDATE addresses SET is_default = TRUE" +
        " WHERE id = (SELECT id FROM addresses WHERE user_id = $1 ORDER BY id DESC LIMIT 1)",
        [userId]
      );
    }

    await client.query("COMMIT");
    return true;
  } catch (error) {
    await client.query("ROLLBACK");
    throw error;
  } finally {
    client.release();
  }
}

// ---------- Set default ----------
export async function setDefaultAddress(userId: number, addressId: number) {
  const client = await pool.connect();
  try {
    await client.query("BEGIN");

    const exists = await client.query(
      "SELECT id FROM addresses WHERE id = $1 AND user_id = $2",
      [addressId, userId]
    );
    if (exists.rows.length === 0) {
      await client.query("ROLLBACK");
      return false;
    }

    // Unset the old default FIRST (the unique index allows only one TRUE)
    await client.query(
      "UPDATE addresses SET is_default = FALSE WHERE user_id = $1 AND is_default = TRUE",
      [userId]
    );
    await client.query(
      "UPDATE addresses SET is_default = TRUE, updated_at = NOW() WHERE id = $1",
      [addressId]
    );

    await client.query("COMMIT");
    return true;
  } catch (error) {
    await client.query("ROLLBACK");
    throw error;
  } finally {
    client.release();
  }
}