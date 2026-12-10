-- First 2 digits of an Indian pincode → state (simplified; real sites use the full India Post list)
CREATE TABLE IF NOT EXISTS pincode_states (
  prefix VARCHAR(2) PRIMARY KEY,
  state VARCHAR(50) NOT NULL
);

INSERT INTO pincode_states (prefix, state) VALUES
('11','Delhi'), ('12','Haryana'), ('13','Haryana'), ('14','Punjab'), ('15','Punjab'),
('30','Rajasthan'), ('31','Rajasthan'), ('32','Rajasthan'), ('33','Rajasthan'), ('34','Rajasthan'),
('36','Gujarat'), ('37','Gujarat'), ('38','Gujarat'), ('39','Gujarat'),
('40','Maharashtra'), ('41','Maharashtra'), ('42','Maharashtra'), ('43','Maharashtra'), ('44','Maharashtra'),
('50','Telangana'), ('52','Andhra Pradesh'), ('53','Andhra Pradesh'),
('56','Karnataka'), ('57','Karnataka'), ('58','Karnataka'), ('59','Karnataka'),
('60','Tamil Nadu'), ('61','Tamil Nadu'), ('62','Tamil Nadu'), ('63','Tamil Nadu'), ('64','Tamil Nadu'),
('67','Kerala'), ('68','Kerala'), ('69','Kerala'),
('70','West Bengal'), ('71','West Bengal'), ('72','West Bengal'), ('73','West Bengal'), ('74','West Bengal')
ON CONFLICT (prefix) DO NOTHING;