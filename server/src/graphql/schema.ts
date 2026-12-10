import { createSchema } from "graphql-yoga";
import { GraphQLError } from "graphql";
import pool from "../db";
import * as reviewService from "../services/reviewService";

// ================= THE MENU (schema) =================
const typeDefs = /* GraphQL */ `
  type Query {
    product(id: ID!): Product
  }

  type Product {
    id: ID!
    name: String!
    price: String!
    description: String
    imageUrl: String
    category: Category!
    variants: [Variant!]!
    images: [ProductImage!]!
    details: [DetailSection!]!
    reviewSummary: ReviewSummary
    reviews(sort: ReviewSort = NEWEST, limit: Int = 5, page: Int = 1): ReviewPage
  }

  type Category {
    id: ID!
    name: String!
  }

  type Variant {
    id: ID!
    sku: String!
    size: String
    color: String
    inStock: Boolean!
    lowStock: Boolean!
  }

  type ProductImage {
    color: String!
    path: String!
  }

  type DetailSection {
    section: String!
    items: [String!]!
  }

  type ReviewSummary {
    average: Float
    count: Int!
    stars: StarCounts!
    fit: FitVerdict
  }

  type StarCounts {
    one: Int!
    two: Int!
    three: Int!
    four: Int!
    five: Int!
  }

  type FitVerdict {
    verdict: String!
    percent: Int!
    votes: Int!
  }

  enum ReviewSort {
    NEWEST
    HELPFUL
    RATING_HIGH
    RATING_LOW
  }

  type ReviewPage {
    reviews: [Review!]!
    page: Int!
    totalPages: Int!
    total: Int!
  }

  type Review {
    id: ID!
    name: String!
    rating: Int!
    title: String!
    comment: String!
    fit: String
    verifiedPurchase: Boolean!
    helpfulCount: Int!
    date: String!
  }
`;

// GraphQL enum → our review service's sort names
const REVIEW_SORTS: Record<string, string> = {
  NEWEST: "newest",
  HELPFUL: "helpful",
  RATING_HIGH: "rating_high",
  RATING_LOW: "rating_low"
};

const LOW_STOCK_LIMIT = 5;

function clamp(value: number, min: number, max: number) {
  if (value < min) {
    return min;
  }
  if (value > max) {
    return max;
  }
  return value;
}

// ================= THE RESOLVERS (who fetches each field) =================
const resolvers = {
  Query: {
    // Runs first → returns the "parent" product for the field resolvers below
    product: async function (parent: any, args: any) {
      const id = Number(args.id);
      if (Number.isInteger(id) === false || id <= 0) {
        throw new GraphQLError("Invalid product id", { extensions: { code: "BAD_USER_INPUT" } });
      }

      const result = await pool.query(
        "SELECT p.id, p.name, p.price, p.description, p.image_url, c.id AS category_id, c.name AS category_name" +
        " FROM products p JOIN categories c ON c.id = p.category_id WHERE p.id = $1 AND p.is_active = TRUE",
        [id]
      );
      if (result.rows.length === 0) {
        return null;                                  // product: null → "not found"
      }
      const row = result.rows[0];
      return {
        id: row.id,
        name: row.name,
        price: row.price,
        description: row.description,
        imageUrl: row.image_url,
        category: { id: row.category_id, name: row.category_name }
      };
    }
  },

  // These run ONLY if the frontend asked for that field
  Product: {
    variants: async function (product: any) {
      const result = await pool.query(
        "SELECT id, sku, size, color, stock FROM product_variants WHERE product_id = $1 ORDER BY id",
        [product.id]
      );
      const variants = [];
      for (let i = 0; i < result.rows.length; i++) {
        const row = result.rows[i];
        variants.push({
          id: row.id,
          sku: row.sku,
          size: row.size,
          color: row.color,
          inStock: row.stock > 0,                     // exact stock is never sent
          lowStock: row.stock > 0 && row.stock <= LOW_STOCK_LIMIT
        });
      }
      return variants;
    },

    // One photo (or more) per color
    images: async function (product: any) {
      const result = await pool.query(
        "SELECT color, image_path FROM product_images WHERE product_id = $1 ORDER BY sort_order, id",
        [product.id]
      );
      const images = [];
      for (let i = 0; i < result.rows.length; i++) {
        images.push({ color: result.rows[i].color, path: result.rows[i].image_path });
      }
      return images;
    },

    details: async function (product: any) {
      const result = await pool.query(
        "SELECT section, content FROM product_details WHERE product_id = $1 ORDER BY section, sort_order",
        [product.id]
      );
      // Group rows: [{ section: "FIT", items: [...] }, { section: "CARE", items: [...] }]
      const sections: { section: string; items: string[] }[] = [];
      for (let i = 0; i < result.rows.length; i++) {
        const row = result.rows[i];
        let found = null;
        for (let j = 0; j < sections.length; j++) {
          if (sections[j].section === row.section) {
            found = sections[j];
          }
        }
        if (found === null) {
          found = { section: row.section, items: [] };
          sections.push(found);
        }
        found.items.push(row.content);
      }
      return sections;
    },

    reviewSummary: async function (product: any) {
      const summary = await reviewService.getSummary(product.id);     // reuses the Redis cache
      return {
        average: summary.average,
        count: summary.count,
        stars: {
          one: summary.stars[1],
          two: summary.stars[2],
          three: summary.stars[3],
          four: summary.stars[4],
          five: summary.stars[5]
        },
        fit: summary.fit
      };
    },

    reviews: async function (product: any, args: any) {
      // Safety: the client can't ask for 10,000 reviews
      const limit = clamp(args.limit, 1, 20);
      const page = clamp(args.page, 1, 50);
      const result = await reviewService.listReviews(product.id, REVIEW_SORTS[args.sort], undefined, page, limit);

      const reviews = [];
      for (let i = 0; i < result.reviews.length; i++) {
        const review = result.reviews[i];
        reviews.push({
          id: review.id,
          name: review.name,
          rating: review.rating,
          title: review.title,
          comment: review.comment,
          fit: review.fit,
          verifiedPurchase: review.verifiedPurchase,
          helpfulCount: review.helpfulCount,
          date: new Date(review.date).toISOString()
        });
      }
      return { reviews: reviews, page: result.page, totalPages: result.totalPages, total: result.total };
    }
  }
};

export const schema = createSchema({ typeDefs: typeDefs, resolvers: resolvers });