import express from "express";
import { lookupPincode } from "../lib/pincodeLookup";

const router = express.Router();

// Where orders ship from (set in .env)
let WAREHOUSE_STATE = "Karnataka";
if (process.env.WAREHOUSE_STATE !== undefined) {
  WAREHOUSE_STATE = process.env.WAREHOUSE_STATE;
}

// GET /delivery/estimate?pincode=560037
router.get("/estimate", async function (req, res) {
  const pincode = String(req.query.pincode);
  if (/^[1-9][0-9]{5}$/.test(pincode) === false) {
    res.status(400).json({ message: "Enter a valid 6-digit pincode" });
    return;
  }

  try {
    const info = await lookupPincode(pincode);

    if (info.found === null) {
      // Lookup unavailable → don't block the customer
      res.status(503).json({ message: "Couldn't verify the pincode right now. Please fill in your city and state." });
      return;
    }
    if (info.found === false) {
      res.status(404).json({ message: "We couldn't find this pincode. Please check it." });
      return;
    }
    if (info.deliverable === false) {
      res.status(422).json({ message: "Sorry, we don't deliver to " + pincode + " yet." });
      return;
    }

    // Same state as the warehouse → faster
    let minDays = 4;
    let maxDays = 7;
    let zone = "Standard delivery";
    if (String(info.state).toLowerCase() === WAREHOUSE_STATE.toLowerCase()) {
      minDays = 2;
      maxDays = 3;
      zone = "Fast delivery within " + info.state;
    }

    res.json({
      pincode: pincode,
      deliverable: true,
      city: info.district,
      state: info.state,
      zone: zone,
      minDays: minDays,
      maxDays: maxDays
    });
  } catch (error) {
    console.log(error);
    res.status(500).json({ message: "Something went wrong" });
  }
});

export default router;