const roleDetails={
 customer:{name:'ลูกค้า',title:'หน้าหลัก',initial:'CU',nav:['ค้นหาร้าน','ออเดอร์ของฉัน','ติดตามส่งของ']},
 merchant:{name:'ร้านค้า',title:'จัดการร้านค้า',initial:'ME',nav:['ภาพรวมร้าน','จัดการเมนู','ออเดอร์เข้ามา']},
 rider:{name:'ไรเดอร์',title:'งานจัดส่ง',initial:'RI',nav:['งานว่าง','งานของฉัน','ประวัติส่ง']},
 admin:{name:'ผู้ดูแลระบบ',title:'ผู้ดูแลระบบ',initial:'AD',nav:['ภาพรวมระบบ','จัดการผู้ใช้','อนุมัติร้านค้า','รายการออเดอร์']}
};
let currentUser=null;
let cart=[];
let activeIndex=0;
let merchantRestaurantId=1;
const loginPage=document.querySelector('#loginPage');
const appShell=document.querySelector('#appShell');
const roleView=document.querySelector('#roleView');

function escapeHtml(value){
 return String(value??'').replace(/[&<>"']/g,char=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[char]));
}
async function api(url,options={},attempt=0){
 const response=await fetch(url,{...options,headers:{...(options.body?{'Content-Type':'application/json'}:{}),...(options.headers||{})}});
 const data=await response.json().catch(()=>({}));
 if(response.status===503&&data.retry&&(!options.method||options.method.toUpperCase()==='GET')&&attempt<1){
  await new Promise(resolve=>setTimeout(resolve,200));
  return api(url,options,attempt+1);
 }
 if(!response.ok)throw new Error(data.error||`คำขอไม่สำเร็จ (${response.status})`);
 return data;
}
function toast(message){
 let element=document.querySelector('.toast');
 if(!element){element=document.createElement('div');element.className='toast';document.body.appendChild(element)}
 element.textContent=message;
 element.classList.add('show');
 clearTimeout(element.hideTimer);
 element.hideTimer=setTimeout(()=>element.classList.remove('show'),2800);
}
function saveCart(){localStorage.setItem('foodrsu-cart',JSON.stringify(cart))}
function money(value){return Number(value||0).toLocaleString('th-TH',{minimumFractionDigits:0,maximumFractionDigits:2})}
function orderLabel(id){return `#ORD-${id}`}
function orderStatus(status){return `<b class="status">${escapeHtml(status)}</b>`}
function showError(error){toast(error.message||'เกิดข้อผิดพลาด กรุณาลองอีกครั้ง')}

document.querySelectorAll('.demo-list button').forEach(button=>{
 button.addEventListener('click',()=>{
  const credentials={
   customer:'customer@rsu.ac.th',
   merchant:'merchant@rsu.ac.th',
   rider:'rider@rsu.ac.th',
   admin:'admin@rsu.ac.th'
  };
  document.querySelector('#username').value=credentials[button.dataset.role];
  document.querySelector('#password').value='123456';
 });
});

document.querySelector('#loginForm').addEventListener('submit',async event=>{
 event.preventDefault();
 const button=event.currentTarget.querySelector('[type=submit]');
 button.disabled=true;
 try{
  const user=await api('/api/login',{method:'POST',body:JSON.stringify({
   username:document.querySelector('#username').value.trim(),
   password:document.querySelector('#password').value
  })});
  await showApp(user);
 }catch(error){showError(error)}
 finally{button.disabled=false}
});
document.querySelector('#logoutBtn').addEventListener('click',async()=>{
 try{await api('/api/logout',{method:'POST'});currentUser=null;appShell.classList.add('hidden');loginPage.classList.remove('hidden')}
 catch(error){showError(error)}
});

async function initialize(){
 try{
  cart=JSON.parse(localStorage.getItem('foodrsu-cart')||'[]');
  if(!Array.isArray(cart))cart=[];
  currentUser=await api('/api/me');
  await showApp(currentUser);
 }catch(error){
  if(error.message!=='กรุณาเข้าสู่ระบบใหม่')showError(error);
 }
}
async function showApp(user){
 if(!roleDetails[user.role])throw new Error('บัญชีนี้ไม่มีบทบาทที่ใช้งานได้');
 currentUser=user;
 loginPage.classList.add('hidden');
 appShell.classList.remove('hidden');
 document.querySelector('#profileName').textContent=user.full_name;
 document.querySelector('#profileRole').textContent=roleDetails[user.role].name;
 document.querySelector('#avatar').textContent=roleDetails[user.role].initial;
 document.querySelector('#dateLabel').textContent=new Intl.DateTimeFormat('th-TH',{weekday:'long',day:'numeric',month:'long',year:'numeric'}).format(new Date());
 const role=roleDetails[user.role];
 document.querySelector('#pageTitle').textContent=role.title;
 document.querySelector('#roleNav').innerHTML=role.nav.map((label,index)=>`<button class="nav-item ${index===0?'active':''}" data-index="${index}"><span>${['⌂','▣','◷','✓'][index]} &nbsp; ${escapeHtml(label)}</span></button>`).join('');
 document.querySelectorAll('.nav-item').forEach(button=>button.addEventListener('click',()=>{
  activeIndex=Number(button.dataset.index);
  document.querySelectorAll('.nav-item').forEach(item=>item.classList.toggle('active',item===button));
  renderSection().catch(showError);
 }));
 activeIndex=0;
 await renderSection();
}

async function renderSection(){
 if(!currentUser)return;
 roleView.innerHTML='<section class="card">กำลังโหลดข้อมูล...</section>';
 if(currentUser.role==='customer')return activeIndex===1?renderCustomerOrders():activeIndex===2?renderCustomerTracking():renderCustomerHome();
 if(currentUser.role==='merchant')return activeIndex===1?renderMerchantMenu():activeIndex===2?renderMerchantOrders():renderMerchantHome();
 if(currentUser.role==='rider')return activeIndex===1?renderRiderJobs():activeIndex===2?renderRiderHistory():renderRiderHome();
 if(currentUser.role==='admin')return activeIndex===1?renderAdminUsers():activeIndex===2?renderAdminRestaurants():activeIndex===3?renderAdminOrders():renderAdminHome();
}
function restaurantOptions(restaurants,selectedId){
 return restaurants.map(restaurant=>`<option value="${restaurant.id}" ${Number(restaurant.id)===Number(selectedId)?'selected':''}>${escapeHtml(restaurant.name)}</option>`).join('');
}
function menuCard(item,restaurant){
 const canOrder=restaurant.status==='active'&&Number(item.available)!==0;
 return `<article class="menu-item" data-restaurant-id="${restaurant.id}"><div class="food-thumb">🍽️</div><b>${escapeHtml(item.name)}</b><span>${escapeHtml(restaurant.name)} · ฿${money(item.price)}</span><button class="action add-cart" ${canOrder?'':'disabled'} onclick="addCart(${item.id},${restaurant.id})">${canOrder?'+ ใส่ตะกร้า':'ร้านปิดชั่วคราว'}</button></article>`;
}
async function renderCustomerHome(){
 const [restaurants,menuItems,orders]=await Promise.all([api('/api/restaurants'),api('/api/menu-items'),api('/api/orders')]);
 const available=restaurants.filter(restaurant=>restaurant.status==='active');
 const lastOrder=orders[0];
 roleView.innerHTML=`<section class="stats">
  <div class="stat accent"><small>สถานะออเดอร์ล่าสุด</small><b>${escapeHtml(lastOrder?.status||'ยังไม่มีออเดอร์')}</b></div>
  <div class="stat"><small>ร้านที่เปิดให้บริการ</small><b>${available.length} ร้าน</b></div>
  <div class="stat"><small>ออเดอร์ทั้งหมด</small><b>${orders.length} รายการ</b></div>
  <div class="stat"><small>เมนูพร้อมสั่ง</small><b>${menuItems.filter(item=>item.restaurant_status==='active'&&Number(item.available)!==0).length} เมนู</b></div>
 </section><section class="card">
  <div class="card-heading"><h3>เมนูรอบมหาวิทยาลัย</h3><button class="cart-button" onclick="showCart()">ตะกร้า <b>${cart.reduce((sum,item)=>sum+item.quantity,0)}</b></button></div>
  ${available.length?`<label class="filter-label" for="restaurantFilter">เลือกร้าน</label><select class="filter-select" id="restaurantFilter" onchange="filterRestaurant(this.value)"><option value="all">ทุกร้าน</option>${restaurantOptions(available)}</select>`:'<p>ยังไม่มีร้านที่เปิดให้บริการ</p>'}
  <div class="menu-grid" id="customerMenu">${menuItems.filter(item=>item.restaurant_status==='active'&&Number(item.available)!==0).map(item=>menuCard(item,available.find(restaurant=>restaurant.id===item.restaurant_id))).join('')||'<p>ร้านที่เปิดอยู่ยังไม่มีเมนูพร้อมจำหน่าย</p>'}</div>
 </section>`;
}
window.filterRestaurant=value=>{
 document.querySelectorAll('#customerMenu .menu-item').forEach(card=>{
  card.hidden=value!=='all'&&Number(card.dataset.restaurantId)!==Number(value);
 });
};
window.addCart=(menuItemId,restaurantId)=>{
 const current=cart.find(item=>item.menuItemId===menuItemId);
 if(current)current.quantity++;
 else cart.push({menuItemId,restaurantId,quantity:1});
 if(cart.some(item=>item.restaurantId!==restaurantId)){
  cart.pop();
  return toast('สั่งได้ครั้งละหนึ่งร้าน กรุณาล้างตะกร้าก่อนเลือกร้านอื่น');
 }
 saveCart();
 toast('เพิ่มเมนูลงตะกร้าแล้ว');
 renderSection().catch(showError);
};
window.showCart=async()=>{
 try{
  const menuItems=await api('/api/menu-items');
  const lines=cart.map(item=>{
   const menu=menuItems.find(entry=>entry.id===item.menuItemId);
   return menu?{...item,menu}:null;
  }).filter(Boolean);
  const total=lines.reduce((sum,item)=>sum+Number(item.menu.price)*item.quantity,0);
  openModal('ตะกร้าอาหาร',lines.length?`${lines.map(item=>`<div class="order-row"><span>${escapeHtml(item.menu.name)} × ${item.quantity}</span><b>฿${money(item.menu.price*item.quantity)}</b></div>`).join('')}<div class="order-row"><b>รวมทั้งหมด</b><b>฿${money(total)}</b></div><button class="primary modal-action" onclick="checkout()">ยืนยันสั่งซื้อ</button><button class="action" onclick="clearCart()">ล้างตะกร้า</button>`:'<p>ยังไม่มีสินค้าในตะกร้า</p>');
 }catch(error){showError(error)}
};
window.clearCart=()=>{cart=[];saveCart();closeModal();toast('ล้างตะกร้าแล้ว');renderSection().catch(showError)};
window.checkout=async()=>{
 if(!cart.length)return;
 const button=document.querySelector('.modal-action');
 if(button)button.disabled=true;
 try{
  const result=await api('/api/orders',{method:'POST',body:JSON.stringify({restaurantId:cart[0].restaurantId,items:cart.map(item=>({menuItemId:item.menuItemId,quantity:item.quantity}))})});
  cart=[];saveCart();closeModal();toast(`สั่งอาหารสำเร็จ ${orderLabel(result.id)}`);
  await renderSection();
 }catch(error){showError(error);if(button)button.disabled=false}
};

async function renderCustomerOrders(){
 const orders=await api('/api/orders');
 roleView.innerHTML=`<section class="card"><h3>ออเดอร์ของฉัน</h3>${orders.map(order=>`<div class="order-row"><span><b>${orderLabel(order.id)}</b><br>${escapeHtml(order.restaurant_name)} · ${escapeHtml(order.items||'')}<br><small>ยอดรวม ฿${money(order.total)}</small></span>${orderStatus(order.status)}${order.status==='รอรับออเดอร์'?`<button class="action" onclick="updateOrder(${order.id},'cancel')">ยกเลิก</button>`:''}</div>`).join('')||'<p>ยังไม่มีออเดอร์</p>'}</section>`;
}
async function renderCustomerTracking(){
 const orders=await api('/api/orders');
 const order=orders[0];
 if(!order){roleView.innerHTML='<section class="card"><h3>ติดตามออเดอร์</h3><p>ยังไม่มีออเดอร์ให้ติดตาม</p></section>';return}
 const steps=['รอรับออเดอร์','กำลังทำอาหาร','พร้อมจัดส่ง','กำลังจัดส่ง','ส่งสำเร็จ'];
 const current=steps.indexOf(order.status);
 roleView.innerHTML=`<section class="card"><h3>ติดตามออเดอร์ ${orderLabel(order.id)}</h3><p>${escapeHtml(order.restaurant_name)} · ${escapeHtml(order.items||'')}</p><div class="tracking">${steps.map((step,index)=>`<div class="${index<current?'done':index===current?'current':''}">${index<current?'✓':index===current?'●':'○'} ${step}</div>`).join('')}${order.status==='ยกเลิก'?'<div class="tracking-cancelled">ออเดอร์ถูกยกเลิก</div>':''}</div><div class="map"><div class="rider-dot">${order.status==='กำลังจัดส่ง'?'🏍️':'🍽️'}</div></div></section>`;
}
window.updateOrder=async(id,action)=>{
 try{await api(`/api/orders/${id}`,{method:'PATCH',body:JSON.stringify({action})});toast('อัปเดตสถานะออเดอร์แล้ว');await renderSection()}
 catch(error){showError(error)}
};

async function merchantData(){
 const [orders,menuItems,restaurants]=await Promise.all([api('/api/orders'),api('/api/menu-items'),api('/api/restaurants')]);
 if(!restaurants.some(restaurant=>restaurant.id===merchantRestaurantId))merchantRestaurantId=restaurants[0]?.id||0;
 return {orders,menuItems,restaurants};
}
async function renderMerchantHome(){
 const {orders,menuItems,restaurants}=await merchantData();
 const shopMenus=menuItems.filter(item=>item.restaurant_id===merchantRestaurantId);
 roleView.innerHTML=`<section class="stats"><div class="stat accent"><small>ออเดอร์รอดำเนินการ</small><b>${orders.filter(order=>['รอรับออเดอร์','กำลังทำอาหาร'].includes(order.status)).length}</b></div><div class="stat"><small>ยอดขายออเดอร์สำเร็จ</small><b>฿${money(orders.filter(order=>order.status==='ส่งสำเร็จ').reduce((sum,order)=>sum+Number(order.total),0))}</b></div><div class="stat"><small>ร้านที่ดูแล</small><b>${restaurants.length}</b></div><div class="stat"><small>ออเดอร์ทั้งหมด</small><b>${orders.length}</b></div></section><section class="grid-main"><div class="card"><h3>ออเดอร์ล่าสุด</h3>${orders.slice(0,5).map(order=>merchantOrderRow(order)).join('')||'<p>ยังไม่มีออเดอร์</p>'}</div><div class="card"><div class="card-heading"><h3>เมนูอาหาร</h3><button class="action" onclick="openAddMenu()">+ เพิ่มเมนู</button></div>${restaurantOptions(restaurants,merchantRestaurantId)?`<select class="filter-select" aria-label="เลือกร้านค้า" onchange="changeMerchantRestaurant(this.value)">${restaurantOptions(restaurants,merchantRestaurantId)}</select>`:''}${shopMenus.slice(0,5).map(item=>`<div class="order-row"><span>${escapeHtml(item.name)}</span><b>฿${money(item.price)}</b></div>`).join('')||'<p>ยังไม่มีเมนู</p>'}</div></section>`;
}
function merchantOrderRow(order){
 const action=order.status==='รอรับออเดอร์'?`<button class="action" onclick="updateOrder(${order.id},'accept')">รับออเดอร์</button>`:order.status==='กำลังทำอาหาร'?`<button class="action" onclick="updateOrder(${order.id},'ready')">ทำเสร็จ พร้อมส่ง</button>`:'';
 return `<div class="order-row"><span><b>${orderLabel(order.id)}</b> · ${escapeHtml(order.customer_name)} · ฿${money(order.total)}<br><small>${escapeHtml(order.restaurant_name)} · ${escapeHtml(order.items||'')}</small></span>${orderStatus(order.status)}${action}</div>`;
}
async function renderMerchantOrders(){
 const {orders}=await merchantData();
 roleView.innerHTML=`<section class="card"><h3>ออเดอร์เข้ามา</h3>${orders.map(merchantOrderRow).join('')||'<p>ยังไม่มีออเดอร์เข้ามา</p>'}</section>`;
}
async function renderMerchantMenu(){
 const {menuItems,restaurants}=await merchantData();
 const shopMenus=menuItems.filter(item=>item.restaurant_id===merchantRestaurantId);
 roleView.innerHTML=`<section class="card"><div class="card-heading"><h3>จัดการเมนู (${shopMenus.length} รายการ)</h3><button class="action" onclick="openAddMenu()">+ เพิ่มเมนู</button></div>${restaurants.length>1?`<label class="filter-label" for="merchantRestaurantFilter">เลือกร้านค้า</label><select class="filter-select" id="merchantRestaurantFilter" onchange="changeMerchantRestaurant(this.value)">${restaurantOptions(restaurants,merchantRestaurantId)}</select>`:''}${shopMenus.map(item=>`<div class="order-row"><span><b>${escapeHtml(item.name)}</b><br><small>${escapeHtml(item.category||'อาหารจานเดียว')} · ${Number(item.available)?'พร้อมขาย':'ปิดขาย'}</small></span><span>฿${money(item.price)}</span><button class="action" onclick="openEditMenu(${item.id})">แก้ไข</button><button class="action danger-action" onclick="deleteMenu(${item.id})">ลบ</button></div>`).join('')||'<p>ยังไม่มีเมนู</p>'}</section>`;
}
window.changeMerchantRestaurant=value=>{
 merchantRestaurantId=Number(value);
 renderSection().catch(showError);
};
window.openAddMenu=()=>openModal('เพิ่มเมนูใหม่','<label for="menuName">ชื่อเมนู</label><input id="menuName" maxlength="150" placeholder="เช่น ข้าวมันไก่"><label for="menuPrice">ราคา (บาท)</label><input id="menuPrice" type="number" min="1" max="100000" step="0.01" placeholder="55"><button class="primary modal-action" onclick="addMenu()">บันทึกเมนู</button>');
window.addMenu=async()=>{
 const name=document.querySelector('#menuName').value.trim(),price=Number(document.querySelector('#menuPrice').value);
 if(!name||!Number.isFinite(price)||price<=0)return toast('กรุณากรอกชื่อและราคาที่ถูกต้อง');
 try{await api('/api/menu-items',{method:'POST',body:JSON.stringify({restaurantId:merchantRestaurantId,name,price,category:'อาหารจานเดียว'})});closeModal();toast('เพิ่มเมนูเรียบร้อย');await renderSection()}
 catch(error){showError(error)}
};
window.openEditMenu=async id=>{
 try{
  const item=(await api('/api/menu-items')).find(entry=>entry.id===id);
  if(!item)throw new Error('ไม่พบเมนูนี้');
  openModal('แก้ไขเมนู',`<label for="menuName">ชื่อเมนู</label><input id="menuName" maxlength="150" value="${escapeHtml(item.name)}"><label for="menuPrice">ราคา (บาท)</label><input id="menuPrice" type="number" min="1" max="100000" step="0.01" value="${Number(item.price)}"><label for="menuAvailable">สถานะเมนู</label><select id="menuAvailable"><option value="true" ${Number(item.available)?'selected':''}>พร้อมขาย</option><option value="false" ${!Number(item.available)?'selected':''}>ปิดขาย</option></select><button class="primary modal-action" onclick="saveEditMenu(${id})">บันทึกการแก้ไข</button>`);
 }catch(error){showError(error)}
};
window.saveEditMenu=async id=>{
 const name=document.querySelector('#menuName').value.trim(),price=Number(document.querySelector('#menuPrice').value),available=document.querySelector('#menuAvailable').value==='true';
 if(!name||!Number.isFinite(price)||price<=0)return toast('กรุณากรอกชื่อและราคาที่ถูกต้อง');
 try{await api(`/api/menu-items/${id}`,{method:'PATCH',body:JSON.stringify({name,price,available})});closeModal();toast('บันทึกเมนูแล้ว');await renderSection()}
 catch(error){showError(error)}
};
window.deleteMenu=async id=>{
 if(!confirm('ยืนยันลบเมนูนี้?'))return;
 try{await api(`/api/menu-items/${id}`,{method:'DELETE'});toast('ลบเมนูแล้ว');await renderSection()}
 catch(error){showError(error)}
};

async function getOrders(){return api('/api/orders')}
function riderJobRow(order){
 const action=order.status==='พร้อมจัดส่ง'?`<button class="action" onclick="updateOrder(${order.id},'take')">รับงาน</button>`:order.status==='กำลังจัดส่ง'?`<button class="action" onclick="updateOrder(${order.id},'deliver')">ยืนยันส่งสำเร็จ</button>`:'';
 return `<div class="order-row"><span><b>${orderLabel(order.id)}</b><br>${escapeHtml(order.restaurant_name)} → ${escapeHtml(order.restaurant_location)}<br><small>${escapeHtml(order.items||'')} · ฿${money(order.total)}</small></span>${orderStatus(order.status)}${action}</div>`;
}
async function renderRiderHome(){
 const orders=await getOrders();
 const available=orders.filter(order=>order.status==='พร้อมจัดส่ง');
 const active=orders.filter(order=>order.status==='กำลังจัดส่ง');
 const currentJobs=orders.filter(order=>['พร้อมจัดส่ง','กำลังจัดส่ง'].includes(order.status));
 roleView.innerHTML=`<section class="stats"><div class="stat accent"><small>งานที่รอรับ</small><b>${available.length} งาน</b></div><div class="stat"><small>งานที่กำลังส่ง</small><b>${active.length} งาน</b></div><div class="stat"><small>ส่งสำเร็จ</small><b>${orders.filter(order=>order.status==='ส่งสำเร็จ'&&order.rider_id===currentUser.id).length} งาน</b></div><div class="stat"><small>งานทั้งหมดที่เห็น</small><b>${orders.length} งาน</b></div></section><section class="grid-main"><div class="card"><h3>งานจัดส่งที่ใช้งานได้</h3>${currentJobs.map(riderJobRow).join('')||'<p>ยังไม่มีงานส่งที่เปิดอยู่</p>'}</div><div class="card"><h3>แผนที่ส่งของ</h3><div class="map"><div class="rider-dot">🏍️</div></div></div></section>`;
}
async function renderRiderJobs(){await renderRiderHome()}
async function renderRiderHistory(){
 const orders=await getOrders(),history=orders.filter(order=>order.status==='ส่งสำเร็จ'&&order.rider_id===currentUser.id);
 roleView.innerHTML=`<section class="card"><h3>ประวัติการส่งงาน (${history.length} รายการ)</h3>${history.map(order=>`<div class="order-row"><span><b>${orderLabel(order.id)}</b> · ${escapeHtml(order.restaurant_name)} → ${escapeHtml(order.restaurant_location)}<br><small>${escapeHtml(order.items||'')}</small></span>${orderStatus('ส่งสำเร็จ')}</div>`).join('')||'<p>ยังไม่มีประวัติการส่ง</p>'}</section>`;
}

async function renderAdminHome(){
 const [users,restaurants,orders]=await Promise.all([api('/api/users'),api('/api/restaurants'),api('/api/orders')]);
 roleView.innerHTML=`<section class="stats"><div class="stat accent"><small>ผู้ใช้ทั้งหมด</small><b>${users.length}</b></div><div class="stat"><small>ร้านที่เปิด</small><b>${restaurants.filter(item=>item.status==='active').length}</b></div><div class="stat"><small>ร้านรออนุมัติ</small><b>${restaurants.filter(item=>item.status==='pending').length}</b></div><div class="stat"><small>ออเดอร์ทั้งหมด</small><b>${orders.length}</b></div></section><section class="grid-main"><div class="card"><h3>ร้านค้าล่าสุด</h3>${restaurants.map(restaurant=>`<div class="order-row"><span>${escapeHtml(restaurant.name)}</span>${orderStatus(restaurant.status)}</div>`).join('')}</div><div class="card"><h3>ออเดอร์ล่าสุด</h3>${orders.slice(0,5).map(order=>`<div class="order-row"><span>${orderLabel(order.id)} · ${escapeHtml(order.customer_name)}</span>${orderStatus(order.status)}</div>`).join('')||'<p>ยังไม่มีออเดอร์</p>'}</div></section>`;
}
async function renderAdminUsers(){
 const users=await api('/api/users');
 roleView.innerHTML=`<section class="card"><h3>จัดการผู้ใช้ (${users.length})</h3><div class="table-wrap"><table class="data-table"><thead><tr><th>ชื่อ</th><th>บัญชี</th><th>บทบาท</th><th>สถานะ</th><th>จัดการ</th></tr></thead><tbody>${users.map(user=>`<tr><td>${escapeHtml(user.full_name)}</td><td>${escapeHtml(user.username)}</td><td>${escapeHtml(roleDetails[user.role]?.name||user.role)}</td><td>${escapeHtml(user.status)}</td><td><select onchange="setUserStatus(${user.id},this.value)" ${user.id===currentUser.id?'disabled':''}><option value="active" ${user.status==='active'?'selected':''}>ใช้งาน</option><option value="pending" ${user.status==='pending'?'selected':''}>รอตรวจสอบ</option><option value="suspended" ${user.status==='suspended'?'selected':''}>ระงับ</option></select></td></tr>`).join('')}</tbody></table></div></section>`;
}
window.setUserStatus=async(id,status)=>{
 try{await api(`/api/users/${id}`,{method:'PATCH',body:JSON.stringify({status})});toast('อัปเดตสถานะผู้ใช้แล้ว');await renderSection()}
 catch(error){showError(error);await renderSection().catch(showError)}
};
async function renderAdminRestaurants(){
 const restaurants=await api('/api/restaurants');
 roleView.innerHTML=`<section class="card"><h3>อนุมัติร้านค้า (${restaurants.filter(item=>item.status==='pending').length} ร้านรอดำเนินการ)</h3>${restaurants.map(restaurant=>`<div class="order-row"><span><b>${escapeHtml(restaurant.name)}</b><br><small>${escapeHtml(restaurant.location||'')}</small></span>${orderStatus(restaurant.status)}${restaurant.status==='pending'?`<button class="action" onclick="setRestaurantStatus(${restaurant.id},'active')">อนุมัติ</button>`:`<button class="action" onclick="setRestaurantStatus(${restaurant.id},'pending')">ปิดร้าน</button>`}</div>`).join('')||'<p>ยังไม่มีร้านค้า</p>'}</section>`;
}
window.setRestaurantStatus=async(id,status)=>{
 try{await api(`/api/restaurants/${id}`,{method:'PATCH',body:JSON.stringify({status})});toast(status==='active'?'อนุมัติร้านค้าแล้ว':'ปิดร้านค้าแล้ว');await renderSection()}
 catch(error){showError(error)}
};
async function renderAdminOrders(){
 const orders=await api('/api/orders');
 const statuses=['รอรับออเดอร์','กำลังทำอาหาร','พร้อมจัดส่ง','กำลังจัดส่ง','ส่งสำเร็จ','ยกเลิก'];
 roleView.innerHTML=`<section class="card"><h3>รายการออเดอร์ (${orders.length})</h3>${orders.map(order=>`<div class="order-row"><span><b>${orderLabel(order.id)}</b> · ${escapeHtml(order.customer_name)} · ${escapeHtml(order.restaurant_name)}<br><small>${escapeHtml(order.items||'')} · ฿${money(order.total)}</small></span>${orderStatus(order.status)}<select onchange="setOrderStatus(${order.id},this.value)"><option value="">เปลี่ยนสถานะ</option>${statuses.map(status=>`<option value="${escapeHtml(status)}">${escapeHtml(status)}</option>`).join('')}</select></div>`).join('')||'<p>ยังไม่มีออเดอร์</p>'}</section>`;
}
window.setOrderStatus=async(id,status)=>{
 if(!status)return;
 try{await api(`/api/orders/${id}`,{method:'PATCH',body:JSON.stringify({action:'admin-status',status})});toast('อัปเดตสถานะออเดอร์แล้ว');await renderSection()}
 catch(error){showError(error);await renderSection().catch(showError)}
};

window.openModal=(title,body)=>{
 closeModal();
 const backdrop=document.createElement('div');
 backdrop.className='modal-backdrop';
 backdrop.innerHTML=`<div class="modal" role="dialog" aria-modal="true"><button class="modal-close" aria-label="ปิด" onclick="closeModal()">×</button><h2>${escapeHtml(title)}</h2>${body}</div>`;
 backdrop.addEventListener('click',event=>{if(event.target===backdrop)closeModal()});
 document.body.appendChild(backdrop);
 backdrop.querySelector('input')?.focus();
};
window.closeModal=()=>document.querySelector('.modal-backdrop')?.remove();
document.addEventListener('keydown',event=>{if(event.key==='Escape')closeModal()});

initialize();
