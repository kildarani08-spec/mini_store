-- 1. A temporary table shaped exactly like the CSV (every column as text)
CREATE TABLE IF NOT EXISTS pincode_import (
  circlename TEXT, regionname TEXT, divisionname TEXT, officename TEXT, pincode TEXT,
  officetype TEXT, delivery TEXT, district TEXT, statename TEXT, latitude TEXT, longitude TEXT
);

-- 2. The real lookup table: one row per pincode
CREATE TABLE IF NOT EXISTS pincodes (
  pincode CHAR(6) PRIMARY KEY,
  district VARCHAR(80) NOT NULL,
  state VARCHAR(80) NOT NULL,
  deliverable BOOLEAN NOT NULL DEFAULT TRUE
);