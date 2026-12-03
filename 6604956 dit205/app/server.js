require('dotenv').config({path:require('path').join(__dirname,'.env')});
const express=require('express');
const mysql=require('mysql2/promise');
const fs=require('fs');
const path=require('path');
const crypto=require('crypto');

const app=express();
app.use(express.json({limit:'100kb'}));
app.use(express.static(__dirname));

const config={
 host:process.env.TIDB_HOST||'127.0.0.1',
 port:Number(process.env.TIDB_PORT||4000),
 user:process.env.TIDB_USER||'root',
 password:process.env.TIDB_PASSWORD||'',
 database:process.env.TIDB_DATABASE||'foodrsu',
 ssl:process.env.TIDB_HOST&&process.env.TIDB_HOST.includes('tidbcloud.com')?{rejectUnauthorized:true,ca:process.env.TIDB_CA?fs.readFileSync(process.env.TIDB_CA):undefined}:undefined,
 connectTimeout:5000
};
const sessions=new Map();
let pool;

function createPool(){
 return mysql.createPool({host:config.host,port:config.port,user:config.user,password:config.password,ssl:config.ssl,connectTimeout:config.connectTimeout,database:config.database,waitForConnections:true,connectionLimit:10,maxIdle:2,idleTimeout:30000,enableKeepAlive:true,keepAliveInitialDelay:10000});
}
async function connect(){
 if(pool){
  try{await pool.query('SELECT 1');return true}
  catch(error){console.error('TiDB connection error:',error.code,error.message);await pool.end().catch(()=>{});pool=null}
 }
 const candidate=createPool();
 try{await candidate.query('SELECT 1');pool=candidate;return true}
 catch(error){await candidate.end().catch(()=>{});console.error('TiDB connection error:',error.code,error.message);pool=null;return false}
}
async function resetPool(){
 const stale=pool;
 pool=null;
 if(stale)await stale.end().catch(()=>{});
 return connect();
}
async function initDatabase(){
 if(!pool)throw new Error('Database unavailable');
 const sql=fs.readFileSync(path.join(__dirname,'database.sql'),'utf8');
 for(const statement of sql.split(';').map(s=>s.trim()).filter(Boolean))await pool.query(statement);
}
function readCookie(req,name){
 const cookies=(req.headers.cookie||'').split(';');
 for(const entry of cookies){const part=entry.trim();if(part.startsWith(name+'='))return decodeURIComponent(part.slice(name.length+1))}
 return '';
}
function authenticate(req,res,next){
 const token=readCookie(req,'foodrsu_session');
 const session=sessions.get(token);
 if(!session||session.expires<Date.now()){if(token)sessions.delete(token);return res.status(401).json({error:'กรุณาเข้าสู่ระบบใหม่'})}
 req.user=session.user;
 req.sessionToken=token;
 next();
}
function requireRole(...roles){
 return (req,res,next)=>roles.includes(req.user.role)?next():res.status(403).json({error:'ไม่มีสิทธิ์ใช้งานส่วนนี้'});
}
function requireDatabase(req,res,next){
 if(!pool)return res.status(503).json({error:'ฐานข้อมูลยังไม่พร้อมใช้งาน'});
 next();
}
function asyncRoute(handler){
 return (req,res,next)=>Promise.resolve(handler(req,res,next)).catch(next);
}
function validateId(value){
 const id=Number(value);
 return Number.isSafeInteger(id)&&id>0?id:null;
}
function verifyPassword(password,encodedHash){
 const [algorithm,saltHex,hashHex]=String(encodedHash||'').split('$');
 if(algorithm!=='scrypt'||!/^[a-f0-9]{32}$/i.test(saltHex||'')||!/^[a-f0-9]{128}$/i.test(hashHex||''))return Promise.resolve(false);
 const salt=Buffer.from(saltHex,'hex'),expected=Buffer.from(hashHex,'hex');
 return new Promise((resolve,reject)=>{
  crypto.scrypt(password,salt,expected.length,(error,actual)=>{
   if(error)return reject(error);
   resolve(crypto.timingSafeEqual(expected,actual));
  });
 });
}
async function merchantRestaurantIds(merchantId){
 const [rows]=await pool.execute('SELECT restaurant_id FROM merchant_restaurants WHERE merchant_id=?',[merchantId]);
 return rows.map(row=>Number(row.restaurant_id));
}
function isValidPrice(value){
 return Number.isFinite(Number(value))&&Number(value)>0&&Number(value)<=100000;
}
function orderQuery(where='1=1'){
 return `SELECT o.id,o.customer_id,o.restaurant_id,o.rider_id,o.total,o.status,
   r.name AS restaurant_name,r.location AS restaurant_location,u.full_name AS customer_name,
   GROUP_CONCAT(CONCAT(oi.item_name,' × ',oi.quantity) ORDER BY oi.id SEPARATOR ', ') AS items
   FROM orders o
   JOIN restaurants r ON r.id=o.restaurant_id
   JOIN users u ON u.id=o.customer_id
   LEFT JOIN order_items oi ON oi.order_id=o.id
   WHERE ${where}
   GROUP BY o.id,o.customer_id,o.restaurant_id,o.rider_id,o.total,o.status,r.name,r.location,u.full_name`;
}

app.get('/api/health',asyncRoute(async(req,res)=>{
 if(!pool){
  const connected=await connect();
  return res.status(connected?200:503).json({connected,database:config.database});
 }
 try{await pool.query('SELECT 1');res.json({connected:true,database:config.database})}
 catch(error){
  const connected=await resetPool();
  res.status(connected?200:503).json({connected,database:config.database,...(connected?{reconnected:true}:{error:error.code})});
 }
}));

app.post('/api/init',authenticate,requireRole('admin'),asyncRoute(async(req,res)=>{
 if(!await connect())return res.status(503).json({error:'เชื่อมต่อฐานข้อมูลไม่ได้'});
 await initDatabase();
 res.json({success:true,message:'สร้างและโหลดตารางฐานข้อมูลเรียบร้อย'});
}));

app.post('/api/login',asyncRoute(async(req,res)=>{
 const username=String(req.body?.username||'').trim().toLowerCase();
 const password=String(req.body?.password||'');
 if(!username||username.length>100||!password||password.length>256)return res.status(401).json({error:'ชื่อผู้ใช้หรือรหัสผ่านไม่ถูกต้อง'});
 if(!pool)return res.status(503).json({error:'ฐานข้อมูลยังไม่พร้อมใช้งาน'});
 const [rows]=await pool.execute('SELECT id,username,full_name,role,status,password_hash FROM users WHERE username=? LIMIT 1',[username]);
 const storedUser=rows[0];
 if(!storedUser||storedUser.status!=='active'||!await verifyPassword(password,storedUser.password_hash))return res.status(401).json({error:'ชื่อผู้ใช้หรือรหัสผ่านไม่ถูกต้อง'});
 const {password_hash,...user}=storedUser;
 const token=crypto.randomBytes(32).toString('hex');
 sessions.set(token,{user,expires:Date.now()+12*60*60*1000});
 res.setHeader('Set-Cookie',`foodrsu_session=${token}; HttpOnly; SameSite=Strict; Path=/; Max-Age=43200${process.env.NODE_ENV==='production'?'; Secure':''}`);
 res.json(user);
}));

app.post('/api/logout',authenticate,(req,res)=>{
 sessions.delete(req.sessionToken);
 res.setHeader('Set-Cookie','foodrsu_session=; HttpOnly; SameSite=Strict; Path=/; Max-Age=0');
 res.json({success:true});
});
app.get('/api/me',authenticate,(req,res)=>res.json(req.user));

app.get('/api/restaurants',authenticate,requireDatabase,asyncRoute(async(req,res)=>{
 if(req.user.role==='merchant'){
  const ids=await merchantRestaurantIds(req.user.id);
  if(!ids.length)return res.json([]);
  const [rows]=await pool.query(`SELECT id,name,location,status FROM restaurants WHERE id IN (${ids.map(()=>'?').join(',')}) ORDER BY name`,ids);
  return res.json(rows);
 }
 const [rows]=await pool.query('SELECT id,name,location,status FROM restaurants ORDER BY name');
 res.json(rows);
}));
app.get('/api/menu-items',authenticate,requireDatabase,asyncRoute(async(req,res)=>{
 const restaurantId=validateId(req.query.restaurantId);
 const whereParts=[],params=[];
 if(req.user.role==='merchant'){
  const ids=await merchantRestaurantIds(req.user.id);
  if(!ids.length)return res.json([]);
  if(restaurantId&&!ids.includes(restaurantId))return res.status(403).json({error:'ไม่มีสิทธิ์จัดการร้านค้านี้'});
  whereParts.push(`m.restaurant_id IN (${ids.map(()=>'?').join(',')})`);
  params.push(...ids);
 }
 if(restaurantId){whereParts.push('m.restaurant_id=?');params.push(restaurantId)}
 const where=whereParts.length?'WHERE '+whereParts.join(' AND '):'';
 const [rows]=await pool.execute(`SELECT m.id,m.restaurant_id,m.name,m.price,m.category,m.available,r.name AS restaurant_name,r.status AS restaurant_status FROM menu_items m JOIN restaurants r ON r.id=m.restaurant_id ${where} ORDER BY r.name,m.name`,params);
 res.json(rows);
}));
app.post('/api/menu-items',authenticate,requireRole('merchant'),requireDatabase,asyncRoute(async(req,res)=>{
 const {name,price,category='อาหารจานเดียว'}=req.body||{};
 const restaurantId=validateId(req.body?.restaurantId);
 const cleanName=String(name||'').trim();
 if(!restaurantId||!cleanName||cleanName.length>150||!isValidPrice(price))return res.status(400).json({error:'กรุณาระบุร้าน ชื่อเมนู และราคาที่ถูกต้อง'});
 const ids=await merchantRestaurantIds(req.user.id);
 if(!ids.includes(restaurantId))return res.status(403).json({error:'ไม่มีสิทธิ์จัดการร้านค้านี้'});
 const [result]=await pool.execute('INSERT INTO menu_items(restaurant_id,name,price,category,available) VALUES(?,?,?,?,TRUE)',[restaurantId,cleanName,Number(price),String(category).slice(0,50)]);
 res.status(201).json({id:result.insertId,restaurant_id:restaurantId,name:cleanName,price:Number(price),category});
}));
app.patch('/api/menu-items/:id',authenticate,requireRole('merchant'),requireDatabase,asyncRoute(async(req,res)=>{
 const id=validateId(req.params.id),{name,price,category,available}=req.body||{};
 const cleanName=String(name||'').trim();
 if(!id)return res.status(400).json({error:'รหัสเมนูไม่ถูกต้อง'});
 if(!cleanName||cleanName.length>150||!isValidPrice(price))return res.status(400).json({error:'กรุณาระบุชื่อเมนูและราคาที่ถูกต้อง'});
 const ids=await merchantRestaurantIds(req.user.id);
 if(!ids.length)return res.status(403).json({error:'ไม่มีร้านค้าที่ได้รับมอบหมาย'});
 const [result]=await pool.execute(`UPDATE menu_items SET name=?,price=?,category=?,available=? WHERE id=? AND restaurant_id IN (${ids.map(()=>'?').join(',')})`,[cleanName,Number(price),String(category||'อาหารจานเดียว').slice(0,50),available===false?0:1,id,...ids]);
 if(!result.affectedRows)return res.status(404).json({error:'ไม่พบเมนูนี้'});
 res.json({id,name:cleanName,price:Number(price),category,available:available!==false});
}));
app.delete('/api/menu-items/:id',authenticate,requireRole('merchant'),requireDatabase,asyncRoute(async(req,res)=>{
 const id=validateId(req.params.id);
 if(!id)return res.status(400).json({error:'รหัสเมนูไม่ถูกต้อง'});
 const ids=await merchantRestaurantIds(req.user.id);
 if(!ids.length)return res.status(403).json({error:'ไม่มีร้านค้าที่ได้รับมอบหมาย'});
 const [result]=await pool.execute(`DELETE FROM menu_items WHERE id=? AND restaurant_id IN (${ids.map(()=>'?').join(',')})`,[id,...ids]);
 if(!result.affectedRows)return res.status(404).json({error:'ไม่พบเมนูนี้'});
 res.json({success:true});
}));

app.get('/api/users',authenticate,requireRole('admin'),requireDatabase,asyncRoute(async(req,res)=>{
 const [rows]=await pool.query('SELECT id,username,full_name,role,status,created_at FROM users ORDER BY id');
 res.json(rows);
}));
app.patch('/api/users/:id',authenticate,requireRole('admin'),requireDatabase,asyncRoute(async(req,res)=>{
 const id=validateId(req.params.id),{status}=req.body||{};
 if(!id||!['active','pending','suspended'].includes(status))return res.status(400).json({error:'สถานะหรือรหัสผู้ใช้ไม่ถูกต้อง'});
 if(id===req.user.id&&status!=='active')return res.status(400).json({error:'ไม่สามารถปิดใช้งานบัญชีแอดมินที่กำลังเข้าสู่ระบบ'});
 const [result]=await pool.execute('UPDATE users SET status=? WHERE id=?',[status,id]);
 if(!result.affectedRows)return res.status(404).json({error:'ไม่พบผู้ใช้นี้'});
 res.json({id,status});
}));
app.patch('/api/restaurants/:id',authenticate,requireRole('admin'),requireDatabase,asyncRoute(async(req,res)=>{
 const id=validateId(req.params.id),{status}=req.body||{};
 if(!id||!['active','pending'].includes(status))return res.status(400).json({error:'สถานะหรือรหัสร้านค้าไม่ถูกต้อง'});
 const [result]=await pool.execute('UPDATE restaurants SET status=? WHERE id=?',[status,id]);
 if(!result.affectedRows)return res.status(404).json({error:'ไม่พบร้านค้านี้'});
 res.json({id,status});
}));

app.get('/api/orders',authenticate,requireDatabase,asyncRoute(async(req,res)=>{
 let where='1=1',params=[];
 if(req.user.role==='customer'){where='o.customer_id=?';params=[req.user.id]}
 else if(req.user.role==='merchant'){
  const ids=await merchantRestaurantIds(req.user.id);
  if(!ids.length)return res.json([]);
  where=`o.restaurant_id IN (${ids.map(()=>'?').join(',')})`;params=ids;
 }
 else if(req.user.role==='rider'){where='(o.status=? OR o.rider_id=?)';params=['พร้อมจัดส่ง',req.user.id]}
 const [rows]=await pool.execute(orderQuery(where)+' ORDER BY o.id DESC',params);
 res.json(rows);
}));
app.post('/api/orders',authenticate,requireRole('customer'),requireDatabase,asyncRoute(async(req,res)=>{
 const {restaurantId,items}=req.body||{};
 const rId=validateId(restaurantId);
 if(!rId||!Array.isArray(items)||items.length===0||items.length>50)return res.status(400).json({error:'กรุณาเลือกร้านและรายการอาหาร'});
 const normalized=new Map();
 for(const item of items){
  const menuItemId=validateId(item?.menuItemId),quantity=Number(item?.quantity);
  if(!menuItemId||!Number.isInteger(quantity)||quantity<1||quantity>99)return res.status(400).json({error:'รายการสินค้าไม่ถูกต้อง'});
  normalized.set(menuItemId,(normalized.get(menuItemId)||0)+quantity);
 }
 const connection=await pool.getConnection();
 try{
  await connection.beginTransaction();
  const ids=[...normalized.keys()];
  const placeholders=ids.map(()=>'?').join(',');
  const [menu]=await connection.query(`SELECT id,restaurant_id,name,price FROM menu_items WHERE available=TRUE AND restaurant_id=? AND id IN (${placeholders})`,[rId,...ids]);
  if(menu.length!==ids.length){await connection.rollback();return res.status(400).json({error:'มีเมนูที่ไม่พร้อมจำหน่ายในตะกร้า'})}
  const [restaurants]=await connection.execute('SELECT id FROM restaurants WHERE id=? AND status=?',[rId,'active']);
  if(!restaurants.length){await connection.rollback();return res.status(400).json({error:'ร้านค้านี้ยังไม่เปิดให้บริการ'})}
  const total=menu.reduce((sum,item)=>sum+Number(item.price)*normalized.get(item.id),0);
  const [order]=await connection.execute('INSERT INTO orders(customer_id,restaurant_id,total,status) VALUES(?,?,?,?)',[req.user.id,rId,total,'รอรับออเดอร์']);
  for(const item of menu){
   await connection.execute('INSERT INTO order_items(order_id,menu_item_id,item_name,quantity,unit_price) VALUES(?,?,?,?,?)',[order.insertId,item.id,item.name,normalized.get(item.id),item.price]);
  }
  await connection.commit();
  res.status(201).json({id:order.insertId,customer_id:req.user.id,restaurant_id:rId,total,status:'รอรับออเดอร์'});
 }catch(error){await connection.rollback();throw error}
 finally{connection.release()}
}));
app.patch('/api/orders/:id',authenticate,requireDatabase,asyncRoute(async(req,res)=>{
 const id=validateId(req.params.id),action=String(req.body?.action||'');
 if(!id)return res.status(400).json({error:'รหัสออเดอร์ไม่ถูกต้อง'});
 const merchantIds=req.user.role==='merchant'?await merchantRestaurantIds(req.user.id):[];
 const connection=await pool.getConnection();
 try{
  await connection.beginTransaction();
  const [rows]=await connection.execute('SELECT id,customer_id,restaurant_id,rider_id,status FROM orders WHERE id=? FOR UPDATE',[id]);
  const order=rows[0];
  if(!order){await connection.rollback();return res.status(404).json({error:'ไม่พบออเดอร์นี้'})}
  let nextStatus,riderId=order.rider_id;
  if(action==='cancel'&&req.user.role==='customer'&&order.customer_id===req.user.id&&order.status==='รอรับออเดอร์')nextStatus='ยกเลิก';
  else if(action==='accept'&&req.user.role==='merchant'&&merchantIds.includes(Number(order.restaurant_id))&&order.status==='รอรับออเดอร์')nextStatus='กำลังทำอาหาร';
  else if(action==='ready'&&req.user.role==='merchant'&&merchantIds.includes(Number(order.restaurant_id))&&order.status==='กำลังทำอาหาร')nextStatus='พร้อมจัดส่ง';
  else if(action==='take'&&req.user.role==='rider'&&order.status==='พร้อมจัดส่ง'&&!order.rider_id){nextStatus='กำลังจัดส่ง';riderId=req.user.id}
  else if(action==='deliver'&&req.user.role==='rider'&&order.status==='กำลังจัดส่ง'&&order.rider_id===req.user.id)nextStatus='ส่งสำเร็จ';
  else if(action==='admin-status'&&req.user.role==='admin'&&['รอรับออเดอร์','กำลังทำอาหาร','พร้อมจัดส่ง','กำลังจัดส่ง','ส่งสำเร็จ','ยกเลิก'].includes(req.body?.status)){nextStatus=req.body.status;riderId=order.rider_id}
  else{await connection.rollback();return res.status(403).json({error:'เปลี่ยนสถานะออเดอร์นี้ไม่ได้'})}
  await connection.execute('UPDATE orders SET status=?,rider_id=? WHERE id=?',[nextStatus,riderId,id]);
  await connection.commit();
  res.json({id,status:nextStatus,rider_id:riderId});
 }catch(error){await connection.rollback();throw error}
 finally{connection.release()}
}));

app.get('/api/database',authenticate,requireRole('admin'),requireDatabase,asyncRoute(async(req,res)=>{
 const [tables]=await pool.query('SHOW TABLES');
 const key=Object.keys(tables[0]||{})[0];
 const names=tables.map(row=>row[key]);
 const result={database:config.database,tables:[]};
 for(const name of names){
  const [columns]=await pool.query(`SHOW COLUMNS FROM \`${name}\``);
  const [rows]=await pool.query(`SELECT * FROM \`${name}\` LIMIT 100`);
  result.tables.push({name,columns,rows});
 }
 res.json(result);
}));

app.use(async(error,req,res,next)=>{
 console.error('Request error:',error.code||error.name,error.message);
 if(res.headersSent)return next(error);
 if(['ECONNRESET','PROTOCOL_CONNECTION_LOST','ETIMEDOUT','EPIPE','PROTOCOL_ENQUEUE_AFTER_FATAL_ERROR'].includes(error.code)){
  const connected=await resetPool().catch(reconnectError=>{console.error('TiDB reconnect error:',reconnectError.code,reconnectError.message);return false});
  return res.status(503).json({error:'การเชื่อมต่อ TiDB Cloud สะดุด กรุณาลองอีกครั้ง',retry:connected});
 }
 res.status(500).json({error:'เกิดข้อผิดพลาดในระบบ กรุณาลองอีกครั้ง'});
});

const port=Number(process.env.PORT||3000);
app.listen(port,async()=>{
 const connected=await connect();
 console.log(`FOODRSU API: http://127.0.0.1:${port}`);
 console.log(`TiDB: ${config.database} (${connected?'connected':'not available'})`);
});
