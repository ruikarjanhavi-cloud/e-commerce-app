const express = require("express");
const path = require("path");
const bcrypt = require("bcryptjs");
const jwt = require("jsonwebtoken");
const Database = require("better-sqlite3");

const app = express();
const PORT = 5000;
const JWT_SECRET = "ecommerce_demo_secret_change_me";
const db = new Database("ecommerce.db");

app.use(express.json());
app.use(express.static(path.join(__dirname, "public")));

db.exec(`
CREATE TABLE IF NOT EXISTS users (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  name TEXT NOT NULL,
  email TEXT UNIQUE NOT NULL,
  password TEXT NOT NULL,
  role TEXT NOT NULL DEFAULT 'User'
);
CREATE TABLE IF NOT EXISTS products (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  name TEXT NOT NULL,
  description TEXT,
  price REAL NOT NULL,
  image TEXT,
  stock INTEGER NOT NULL DEFAULT 0
);
CREATE TABLE IF NOT EXISTS orders (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id INTEGER NOT NULL,
  total REAL NOT NULL,
  status TEXT NOT NULL DEFAULT 'Pending',
  created_at TEXT NOT NULL,
  FOREIGN KEY(user_id) REFERENCES users(id)
);
CREATE TABLE IF NOT EXISTS order_items (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  order_id INTEGER NOT NULL,
  product_id INTEGER NOT NULL,
  quantity INTEGER NOT NULL,
  price REAL NOT NULL,
  FOREIGN KEY(order_id) REFERENCES orders(id),
  FOREIGN KEY(product_id) REFERENCES products(id)
);
`);

function seed() {
  const count = db.prepare("SELECT COUNT(*) AS c FROM users").get().c;
  if (!count) {
    db.prepare("INSERT INTO users (name,email,password,role) VALUES (?,?,?,?)")
      .run("Admin", "admin@example.com", bcrypt.hashSync("admin123", 10), "Admin");
    db.prepare("INSERT INTO users (name,email,password,role) VALUES (?,?,?,?)")
      .run("Demo User", "user@example.com", bcrypt.hashSync("user123", 10), "User");
  }
  const products = db.prepare("SELECT COUNT(*) AS c FROM products").get().c;
  if (!products) {
    const add = db.prepare("INSERT INTO products (name,description,price,image,stock) VALUES (?,?,?,?,?)");
    [
      ["Wireless Headphones","Comfortable Bluetooth headphones",2499,"https://images.unsplash.com/photo-1505740420928-5e560c06d30e?w=800",20],
      ["Smart Watch","Fitness and notification smart watch",3299,"https://images.unsplash.com/photo-1523275335684-37898b6baf30?w=800",15],
      ["Running Shoes","Lightweight everyday running shoes",1999,"https://images.unsplash.com/photo-1542291026-7eec264c27ff?w=800",25],
      ["Backpack","Durable laptop backpack",1499,"https://images.unsplash.com/photo-1553062407-98eeb64c6a62?w=800",18],
      ["Coffee Mug","Ceramic coffee mug",499,"https://images.unsplash.com/photo-1514228742587-6b1558fcf93a?w=800",30],
      ["Sunglasses","Classic UV protection sunglasses",899,"https://images.unsplash.com/photo-1511499767150-a48a237f0083?w=800",22]
    ].forEach(p => add.run(...p));
  }
}
seed();

function auth(req,res,next) {
  const token = req.headers.authorization?.split(" ")[1];
  if (!token) return res.status(401).json({message:"Login required"});
  try { req.user = jwt.verify(token, JWT_SECRET); next(); }
  catch { res.status(401).json({message:"Invalid token"}); }
}
function admin(req,res,next) {
  if (req.user.role !== "Admin") return res.status(403).json({message:"Admin only"});
  next();
}

app.post("/api/register", (req,res) => {
  const {name,email,password} = req.body;
  if (!name || !email || !password) return res.status(400).json({message:"All fields are required"});
  try {
    const hash = bcrypt.hashSync(password,10);
    const info = db.prepare("INSERT INTO users (name,email,password,role) VALUES (?,?,?,'User')").run(name,email,hash);
    res.json({message:"Registration successful", id:info.lastInsertRowid});
  } catch { res.status(400).json({message:"Email already exists"}); }
});

app.post("/api/login", (req,res) => {
  const {email,password} = req.body;
  const user = db.prepare("SELECT * FROM users WHERE email=?").get(email);
  if (!user || !bcrypt.compareSync(password,user.password))
    return res.status(401).json({message:"Invalid email or password"});
  const token = jwt.sign({id:user.id,name:user.name,email:user.email,role:user.role},JWT_SECRET,{expiresIn:"2h"});
  res.json({token,user:{id:user.id,name:user.name,email:user.email,role:user.role}});
});

app.get("/api/products",(req,res) => {
  res.json(db.prepare("SELECT * FROM products ORDER BY id DESC").all());
});

app.post("/api/products",auth,admin,(req,res) => {
  const {name,description,price,image,stock} = req.body;
  if (!name || price === undefined) return res.status(400).json({message:"Name and price required"});
  const info = db.prepare("INSERT INTO products (name,description,price,image,stock) VALUES (?,?,?,?,?)")
    .run(name,description||"",Number(price),image||"",Number(stock||0));
  res.json({message:"Product added",id:info.lastInsertRowid});
});

app.put("/api/products/:id",auth,admin,(req,res) => {
  const {name,description,price,image,stock} = req.body;
  db.prepare("UPDATE products SET name=?,description=?,price=?,image=?,stock=? WHERE id=?")
    .run(name,description,Number(price),image,Number(stock),req.params.id);
  res.json({message:"Product updated"});
});

app.delete("/api/products/:id",auth,admin,(req,res) => {
  db.prepare("DELETE FROM products WHERE id=?").run(req.params.id);
  res.json({message:"Product deleted"});
});

app.post("/api/orders",auth,(req,res) => {
  const items = Array.isArray(req.body.items) ? req.body.items : [];
  if (!items.length) return res.status(400).json({message:"Cart is empty"});
  const getProduct = db.prepare("SELECT * FROM products WHERE id=?");
  let total = 0;
  const checked = [];
  for (const item of items) {
    const p = getProduct.get(item.productId);
    const qty = Number(item.quantity);
    if (!p || !Number.isInteger(qty) || qty < 1 || qty > p.stock)
      return res.status(400).json({message:`Invalid stock for product ${item.productId}`});
    total += p.price * qty;
    checked.push({p,qty});
  }
  const createOrder = db.transaction(() => {
    const order = db.prepare("INSERT INTO orders (user_id,total,status,created_at) VALUES (?,?,?,?)")
      .run(req.user.id,total,"Pending",new Date().toISOString());
    const addItem = db.prepare("INSERT INTO order_items (order_id,product_id,quantity,price) VALUES (?,?,?,?)");
    const reduce = db.prepare("UPDATE products SET stock=stock-? WHERE id=?");
    checked.forEach(x => { addItem.run(order.lastInsertRowid,x.p.id,x.qty,x.p.price); reduce.run(x.qty,x.p.id); });
    return order.lastInsertRowid;
  });
  res.json({message:"Order placed successfully",orderId:createOrder()});
});

app.get("/api/orders",auth,(req,res) => {
  const orders = req.user.role === "Admin"
    ? db.prepare(`SELECT o.*,u.name,u.email FROM orders o JOIN users u ON u.id=o.user_id ORDER BY o.id DESC`).all()
    : db.prepare(`SELECT * FROM orders WHERE user_id=? ORDER BY id DESC`).all(req.user.id);
  for (const o of orders) {
    o.items = db.prepare(`SELECT oi.*,p.name FROM order_items oi JOIN products p ON p.id=oi.product_id WHERE oi.order_id=?`).all(o.id);
  }
  res.json(orders);
});

app.put("/api/orders/:id/status",auth,admin,(req,res) => {
  const allowed = ["Pending","Processing","Shipped","Delivered","Cancelled"];
  if (!allowed.includes(req.body.status)) return res.status(400).json({message:"Invalid status"});
  db.prepare("UPDATE orders SET status=? WHERE id=?").run(req.body.status,req.params.id);
  res.json({message:"Order status updated"});
});

app.get("/api/me",auth,(req,res)=>res.json(req.user));

app.get("*",(req,res)=>res.sendFile(path.join(__dirname,"public","index.html")));

app.listen(PORT,()=>console.log(`E-Commerce app running at http://localhost:${PORT}`));
