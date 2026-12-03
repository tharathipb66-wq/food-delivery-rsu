CREATE DATABASE IF NOT EXISTS foodrsu CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;
USE foodrsu;

CREATE TABLE IF NOT EXISTS users (
  id INT AUTO_INCREMENT PRIMARY KEY,
  username VARCHAR(100) UNIQUE NOT NULL,
  password_hash VARCHAR(255) NOT NULL,
  full_name VARCHAR(150) NOT NULL,
  role ENUM('customer','merchant','rider','admin') NOT NULL,
  status ENUM('active','pending','suspended') DEFAULT 'active',
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
);

INSERT INTO users (username,password_hash,full_name,role,status) VALUES
('customer@rsu.ac.th','scrypt$79ad4aa7332b2e68f51c7a46622d19a1$46b9649627aca117cbb00be97558d137ed2221bbfc1f8cf1e1cd041ed0c2bf6a54ea27fab6c8b3be8a291234d0979616471508f115736d190ff7ebe564a7bca1','สมชาย ใจดี','customer','active'),
('merchant@rsu.ac.th','scrypt$33f0ec2f4e84955f93a8c72bc7e6aef7$120c029a9d1116deefeea357679a796e5db3a7c39f4b39865ef25d3610fd2e7e2829f35737d791bedee0b56586c699bdf4c87b0173157f733b61638285832332','ร้านเจ๊หน่อย','merchant','active'),
('rider@rsu.ac.th','scrypt$a67d9c3280b89bfe79ac6c71c271530c$9013a28d139bf79fa986fad0798cbfc9047575b0441808a95016d963d863de75d5f2d381fa6f90a9fafd129ec117e9478f848e9ea6232156cb2c1c1249fb1d7b','ณัฐพล ส่งไว','rider','active'),
('admin@rsu.ac.th','scrypt$53e3dcb6281e45898b76bf11e17031fa$c8e41dbc5303827704c988f86a6c05a04673fe447c15fb56d8cbe06e515c47ac1532bc6a710a9f63115d10e7c8948e7e024082c2ab02962a2d92c0d51287f85a','ผู้ดูแลระบบ FOODRSU','admin','active')
ON DUPLICATE KEY UPDATE password_hash=VALUES(password_hash),full_name=VALUES(full_name),role=VALUES(role);

CREATE TABLE IF NOT EXISTS restaurants (
  id INT AUTO_INCREMENT PRIMARY KEY,
  name VARCHAR(150),
  location VARCHAR(150),
  status ENUM('active','pending') DEFAULT 'pending'
);
CREATE TABLE IF NOT EXISTS merchant_restaurants (
  merchant_id INT NOT NULL,
  restaurant_id INT NOT NULL,
  PRIMARY KEY (merchant_id,restaurant_id),
  INDEX merchant_restaurants_restaurant_id_idx (restaurant_id)
);
CREATE TABLE IF NOT EXISTS menu_items (
  id INT AUTO_INCREMENT PRIMARY KEY,
  restaurant_id INT,
  name VARCHAR(150),
  price DECIMAL(10,2),
  category VARCHAR(50),
  available BOOLEAN DEFAULT TRUE
);
CREATE TABLE IF NOT EXISTS orders (
  id INT AUTO_INCREMENT PRIMARY KEY,
  customer_id INT,
  restaurant_id INT,
  rider_id INT,
  total DECIMAL(10,2),
  status VARCHAR(30)
);
CREATE TABLE IF NOT EXISTS order_items (
  id INT AUTO_INCREMENT PRIMARY KEY,
  order_id INT NOT NULL,
  menu_item_id INT,
  item_name VARCHAR(150) NOT NULL,
  quantity INT NOT NULL,
  unit_price DECIMAL(10,2) NOT NULL,
  INDEX order_items_order_id_idx (order_id)
);
CREATE TABLE IF NOT EXISTS deliveries (
  id INT AUTO_INCREMENT PRIMARY KEY,
  order_id INT,
  rider_id INT,
  status VARCHAR(30),
  updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
);

INSERT INTO restaurants (name,location,status)
SELECT 'ร้านเจ๊หน่อย','ตึก 6','active' FROM DUAL
WHERE NOT EXISTS (SELECT 1 FROM restaurants WHERE name='ร้านเจ๊หน่อย');
INSERT INTO restaurants (name,location,status)
SELECT 'พีชชาบู','ตึกกิจกรรม','active' FROM DUAL
WHERE NOT EXISTS (SELECT 1 FROM restaurants WHERE name='พีชชาบู');
INSERT INTO restaurants (name,location,status)
SELECT 'บ้านกาแฟ','อาคาร IT','pending' FROM DUAL
WHERE NOT EXISTS (SELECT 1 FROM restaurants WHERE name='บ้านกาแฟ');

INSERT INTO merchant_restaurants (merchant_id,restaurant_id)
SELECT u.id,r.id FROM users u JOIN restaurants r ON r.name='ร้านเจ๊หน่อย'
WHERE u.username='merchant@rsu.ac.th'
AND NOT EXISTS (SELECT 1 FROM merchant_restaurants mr WHERE mr.merchant_id=u.id AND mr.restaurant_id=r.id);
INSERT INTO merchant_restaurants (merchant_id,restaurant_id)
SELECT u.id,r.id FROM users u JOIN restaurants r ON r.name='พีชชาบู'
WHERE u.username='merchant@rsu.ac.th'
AND NOT EXISTS (SELECT 1 FROM merchant_restaurants mr WHERE mr.merchant_id=u.id AND mr.restaurant_id=r.id);

INSERT INTO menu_items (restaurant_id,name,price,category)
SELECT r.id,'ข้าวกะเพราหมูกรอบ',55,'อาหารจานเดียว' FROM restaurants r
WHERE r.name='ร้านเจ๊หน่อย' AND NOT EXISTS (SELECT 1 FROM menu_items WHERE restaurant_id=r.id AND name='ข้าวกะเพราหมูกรอบ');
INSERT INTO menu_items (restaurant_id,name,price,category)
SELECT r.id,'ข้าวผัดไข่',45,'อาหารจานเดียว' FROM restaurants r
WHERE r.name='ร้านเจ๊หน่อย' AND NOT EXISTS (SELECT 1 FROM menu_items WHERE restaurant_id=r.id AND name='ข้าวผัดไข่');
INSERT INTO menu_items (restaurant_id,name,price,category)
SELECT r.id,'ชาบูหมูรวม',89,'ชาบู' FROM restaurants r
WHERE r.name='พีชชาบู' AND NOT EXISTS (SELECT 1 FROM menu_items WHERE restaurant_id=r.id AND name='ชาบูหมูรวม');
INSERT INTO menu_items (restaurant_id,name,price,category)
SELECT r.id,'ลาเต้เย็น',55,'เครื่องดื่ม' FROM restaurants r
WHERE r.name='บ้านกาแฟ' AND NOT EXISTS (SELECT 1 FROM menu_items WHERE restaurant_id=r.id AND name='ลาเต้เย็น');
