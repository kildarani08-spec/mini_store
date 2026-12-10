import "dotenv/config";
import express from "express";
import http from "http";
import cors from "cors";
import cookieParser from "cookie-parser";
import { createYoga } from "graphql-yoga";

import { connectRedis } from "./lib/redis";
import { initSocket } from "./lib/socket";
import { schema } from "./graphql/schema";

import authRoutes from "./routes/authRoutes";
import productRoutes from "./routes/productRoutes";
import adminRoutes from "./routes/adminRoutes";
import cartRoutes from "./routes/cartRoutes";
import orderRoutes from "./routes/orderRoutes";
import paymentRoutes from "./routes/paymentRoutes";
import addressRoutes from "./routes/addressRoutes";
import reviewRoutes from "./routes/reviewRoutes";
import promoRoutes from "./routes/promoRoutes";
import categoryRoutes from "./routes/categoryRoutes";
import bannerRoutes from "./routes/bannerRoutes";
import collectionRoutes from "./routes/collectionRoutes";
import deliveryRoutes from "./routes/deliveryRoutes";
import { cookieToBearer } from "./lib/authCookie";
import searchRoutes from "./routes/searchRoutes";
import chatRoutes from "./routes/chatRoutes";
import facetRoutes from "./routes/facetRoutes";


const app = express();
const PORT = 4000;

// ---------- 1. Middleware (runs for every request) ----------
app.use(cors({ origin: process.env.CLIENT_URL, credentials: true }));
app.use(express.json({
  verify: function (req: any, res, buf) {
    req.rawBody = buf;                       // Razorpay webhook needs the raw body
  }
}));
app.use(cookieParser());
app.use(express.static("public"));           // images: /images/products/...

// ---------- 2. Routes ----------
app.get("/health", function (req, res) {
  res.json({ status: "ok" });
});
app.use(cookieParser());
app.use(express.static("public"));
app.use(cookieToBearer);      // NEW: login cookie → Authorization header
app.use("/auth", authRoutes);
app.use("/products", productRoutes);
app.use("/categories", categoryRoutes);
app.use("/collections", collectionRoutes);     // NEW
app.use("/banners", bannerRoutes);           // NEW
app.use("/cart", cartRoutes);
app.use("/promos", promoRoutes);             // NEW (was missing)
app.use("/orders", orderRoutes);
app.use("/payments", paymentRoutes);
app.use("/addresses", addressRoutes);
app.use("/admin", adminRoutes);
app.use(reviewRoutes);
app.use("/delivery", deliveryRoutes);       
app.use("/search", searchRoutes);    
app.use("/chat", chatRoutes);     // full paths: /products/:id/reviews, /reviews/:id/helpful
app.use("/facets", facetRoutes);
// ---------- 3. GraphQL: one endpoint for the product page ----------
const yoga = createYoga({
  schema: schema,
  graphqlEndpoint: "/graphql",
  graphiql: process.env.NODE_ENV !== "production"
});
app.use(yoga.graphqlEndpoint, yoga);

// ---------- 4. 404 — must be LAST ----------
app.use(function (req, res) {
  res.status(404).json({ message: "Route not found" });
});

// ---------- 5. Start ----------
async function start() {
  await connectRedis();

  // Express + Socket.IO share ONE http server (same port 4000)
  const server = http.createServer(app);
  initSocket(server);

  server.listen(PORT, function () {
    console.log("Server running on http://localhost:" + PORT);
  });
}

start();