# Mini Store
![CI](https://github.com/kildarani08-spec/mini_store/actions/workflows/ci.yml/badge.svg)

**Live demo:** https://mini-store-8ror.netlify.app

A full-stack e-commerce store with a customer shop, a complete admin panel and AI features: smart semantic search, an AI product-description writer and a help chatbot that uses RAG and tool calling.

Built with **React + TypeScript**, **Node.js/Express**, **PostgreSQL + pgvector**, **Redis**, **BullMQ**, **Razorpay** and **Docker**.

> Payments run in **Razorpay test mode**. No real money is charged.

---

## Screenshots

| Shop | Product listing & filters|
|---|---|
| ![Home](docs/screenshots/home.png) | ![Product](docs/screenshots/product.png) |

| Admin dashboard | Help chatbot |
|---|---|
| ![Admin](docs/screenshots/admin.png) | ![Chat](docs/screenshots/chat.png) |

---

## Features

### Shop
- **Product listing** with cursor pagination and infinite scroll
- **Facet filters** (color, size, fabric, gender, price) with live counts, all read from the database. Color + size match the *same in-stock variant*
- **Collections**: hand-picked, by category, or newest; the menu and home page follow what the admin turns on or off
- **Product page**: color variants with matching photos, size guide, stock badges, pincode delivery estimate
- **Reviews**: star summary and fit verdict; reviews appear only after admin approval
- **Cart** for guests and logged-in users (the guest cart merges on login)
- **Checkout** with saved addresses, pincode validation and discount codes
- **Razorpay payments** with idempotency keys (no duplicate orders on retry), webhook verification and a reconciliation job
- **Live order tracking** (Socket.IO + Redis pub/sub) and a guest "Track order" page
- **GST-inclusive pricing** with a CGST/SGST or IGST split saved per order

### Admin panel
- **Dashboard**: today's revenue, 7-day chart, orders to ship, low stock
- **Orders**: filters, ship / deliver / cancel / refund, status timeline, tax breakdown
- **Products**: variants, SKU, photo upload, hide/show, and an **AI description** button
- **Customers**: order history, total spent, addresses
- **Discounts**: promo codes with rules, schedules and usage limits
- **Content**: announcement and hero banners (linked to promos), collections, shop menu
- **Reviews**: moderation with Pending / Approved / Rejected tabs
- **Settings**: shipping fee, delivery days, cart limits and a discount kill switch
- Staff accounts are blocked from placing orders (server-side)

### AI features
| Feature | How it works |
|---|---|
| **Smart search** | Product text → 384-dim embeddings (`all-MiniLM-L6-v2`, runs locally) → stored in **pgvector** with an HNSW index → cosine similarity, re-ranked with keyword and category rules |
| **Auto re-embedding** | After an admin edit, only changed products are re-embedded, in the background |
| **AI product description** | LLM in JSON mode, output validated with **Zod**, human review with Undo |
| **Help chatbot** | **RAG** over the store's policy documents (chunked + embedded) and **tool calling** (`get_my_orders`, `get_order_status`, `search_products`, `search_help`), with **streamed** answers (SSE) |
| **Guardrails** | Shop topics only; policy answers come only from the documents; the user id comes from the login cookie, never from the chat; rate limits and max tool rounds |

### Security & reliability
- JWT access token (15 min) in an **HttpOnly cookie** + **rotating refresh tokens** with reuse detection
- bcrypt password hashing, login lockout, role-based admin routes
- Zod validation on every request
- **Redis caching** with version keys, so admin changes show in the shop immediately
- **BullMQ workers** for emails, order expiry and payment reconciliation
- Unit tests with **Vitest** (GST calculation, promo engine)

---

## Tech stack

| Layer | Tech |
|---|---|
| Frontend | React 19, TypeScript, Vite, React Router |
| Backend | Node.js, Express 5, TypeScript, REST + GraphQL (Yoga), Socket.IO |
| Database | PostgreSQL 18 + pgvector |
| Cache / queues | Redis, BullMQ |
| AI | Hugging Face Transformers.js (embeddings), OpenAI-compatible LLM API (Groq) |
| Payments | Razorpay (test mode) |
| DevOps | Docker, Docker Compose, nginx |

---

## Architecture

```mermaid
flowchart LR
  B[Browser] --> C[client<br/>React + nginx]
  B -->|REST / GraphQL / SSE / WebSocket| S[server<br/>Express API]
  S --> DB[(PostgreSQL<br/>+ pgvector)]
  S --> R[(Redis<br/>cache + pub/sub)]
  S --> LLM[LLM API]
  S --> RZ[Razorpay]
  R --> EW[email worker]
  R --> OW[order worker]
  OW --> DB
```

---

## Getting started (Docker)

**1. Environment files**
- Copy `server/.env.example` to `server/.env` and fill in your own keys (Razorpay test keys, LLM key, JWT secret).
- Create `.env` in the project root:
  ```
  POSTGRES_PASSWORD=your-strong-password
  ```

**2. Database**
Put your SQL dump in `db/init/`. Postgres loads it on the first start.

**3. Start everything**
```bash
docker compose up -d --build
```

| Service | URL |
|---|---|
| Shop | http://localhost:8080 |
| API | http://localhost:4000 |

**4. AI search data (first time)**
```bash
docker compose exec server npx tsx src/scripts/embedProducts.ts
docker compose exec server npx tsx src/scripts/indexHelp.ts
```

**Stop:** `docker compose down`

---

## Project structure

```
mini-store/
├── client/                 React app
│   └── src/
│       ├── pages/          shop pages + admin/
│       ├── components/     Header, ProductCard, ChatWidget…
│       └── lib/            API client, helpers
├── server/                 Express API
│   ├── src/
│   │   ├── routes/         URL → controller
│   │   ├── controllers/    request checks → service
│   │   ├── services/       business logic + SQL
│   │   ├── validators/     Zod schemas
│   │   ├── lib/            embeddings, LLM, GST, cache, filters
│   │   ├── workers/        BullMQ email + order workers
│   │   └── scripts/        embedding and RAG indexing scripts
│   └── knowledge/          policy documents for the chatbot (RAG)
└── docker-compose.yml
```

---

## Key design decisions

- **Idempotent checkout:** each checkout sends an `Idempotency-Key`, so retries never create duplicate orders.
- **Cache invalidation by version keys:** admin saves bump a version number that is part of every cache key, so the shop never shows stale data.
- **Review totals are recounted, not incremented:** approve/reject recalculates the summary from approved reviews, so counts can never drift.
- **Filters come from data:** filter options and counts are computed from in-stock variants, so a new color appears automatically.
- **The LLM never touches the database:** the chatbot only *asks* for tools; the server decides what data the user is allowed to see.

---

## Roadmap
- [x] CI with GitHub Actions (tests + builds + Docker images)
- [x] Database migrations
- [x] AWS deployment (S3 for images, managed Postgres and Redis)
