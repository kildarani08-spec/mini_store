import pool from "../db";

// found: true = real pincode, false = no such pincode, null = API unavailable (don't block)
export type PincodeInfo = {
  found: boolean | null;
  district: string | null;
  state: string | null;
  deliverable: boolean;
};

const API_URL = "https://api.postalpincode.in/pincode/";
const TIMEOUT_MS = 3000;

export async function lookupPincode(pincode: string): Promise<PincodeInfo> {
  // 1. Our own table first (cache)
  const cached = await pool.query(
    "SELECT district, state, deliverable FROM pincodes WHERE pincode = $1",
    [pincode]
  );
  if (cached.rows.length > 0) {
    return {
      found: true,
      district: cached.rows[0].district,
      state: cached.rows[0].state,
      deliverable: cached.rows[0].deliverable
    };
  }

  // 2. Ask India Post's API (with a timeout, so a slow API can't hang checkout)
  let data: any = null;
  try {
    const response = await fetch(API_URL + pincode, { signal: AbortSignal.timeout(TIMEOUT_MS) });
    if (response.ok === false) {
      return { found: null, district: null, state: null, deliverable: true };
    }
    data = await response.json();
  } catch (error: any) {
    console.log("Pincode API unavailable: " + error.message);
    return { found: null, district: null, state: null, deliverable: true };
  }

  // 3. "Error" or no post offices → no such pincode
  if (Array.isArray(data) === false || data.length === 0 || data[0].Status !== "Success"
      || Array.isArray(data[0].PostOffice) === false || data[0].PostOffice.length === 0) {
    return { found: false, district: null, state: null, deliverable: false };
  }

  const offices = data[0].PostOffice;
  const district = offices[0].District;
  const state = offices[0].State;

  // Deliverable if at least one post office does delivery
  let deliverable = false;
  for (let i = 0; i < offices.length; i++) {
    if (offices[i].DeliveryStatus === "Delivery") {
      deliverable = true;
    }
  }

  // 4. Save for next time
  await pool.query(
    "INSERT INTO pincodes (pincode, district, state, deliverable) VALUES ($1, $2, $3, $4)" +
    " ON CONFLICT (pincode) DO NOTHING",
    [pincode, district, state, deliverable]
  );

  return { found: true, district: district, state: state, deliverable: deliverable };
}
