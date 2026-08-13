let token=localStorage.getItem("token");
let user=JSON.parse(localStorage.getItem("user")||"null");
let cart=JSON.parse(localStorage.getItem("cart")||"[]");

const $=id=>document.getElementById(id);
function showPage(id){
  document.querySelectorAll(".page").forEach(x=>x.classList.add("hidden"));
  $(id).classList.remove("hidden");
  if(id==="shop") loadProducts();
  if(id==="cart") renderCart();
  if(id==="orders") loadOrders();
  if(id==="admin"){loadAdminProducts();loadAdminOrders();}
}
function api(url,options={}){
  options.headers={...(options.headers||{}),...(token?{Authorization:"Bearer "+token}:{})};
  if(options.body) options.headers["Content-Type"]="application/json";
  return fetch(url,options).then(r=>r.json().then(d=>({ok:r.ok,data:d})));
}
function updateNav(){
  $("loginNav").style.display=token?"none":"inline-block";
  $("logoutNav").style.display=token?"inline-block":"none";
  $("adminNav").style.display=user?.role==="Admin"?"inline-block":"none";
  $("cartCount").textContent=cart.reduce((s,x)=>s+x.quantity,0);
}
async function loadProducts(){
  const r=await api("/api/products");
  $("products").innerHTML=r.data.map(p=>`
  <div class="product"><img src="${p.image||'https://via.placeholder.com/400x250'}">
  <h3>${p.name}</h3><p>${p.description||""}</p><div class="price">₹${p.price.toFixed(2)}</div>
  <p>Stock: ${p.stock}</p><button ${p.stock<1?"disabled":""} onclick="addCart(${p.id})">Add to Cart</button></div>`).join("");
}
async function addCart(id){
  const r=await api("/api/products"); const p=r.data.find(x=>x.id===id); if(!p)return;
  const x=cart.find(x=>x.productId===id);
  if(x)x.quantity++; else cart.push({productId:id,quantity:1,name:p.name,price:p.price});
  localStorage.setItem("cart",JSON.stringify(cart)); updateNav(); alert("Added to cart");
}
function renderCart(){
  $("cartItems").innerHTML=cart.length?cart.map((x,i)=>`
  <div class="cart-row"><b>${x.name}</b> — ₹${x.price} × ${x.quantity}
  <button class="smallbtn" onclick="changeQty(${i},1)">+</button>
  <button class="smallbtn" onclick="changeQty(${i},-1)">−</button>
  <button class="smallbtn danger" onclick="removeCart(${i})">Remove</button></div>`).join(""):"<p>Your cart is empty.</p>";
  const total=cart.reduce((s,x)=>s+x.price*x.quantity,0);
  $("cartTotal").innerHTML=`<h3>Total: ₹${total.toFixed(2)}</h3>`;
}
function changeQty(i,d){cart[i].quantity+=d;if(cart[i].quantity<1)cart.splice(i,1);localStorage.setItem("cart",JSON.stringify(cart));updateNav();renderCart();}
function removeCart(i){cart.splice(i,1);localStorage.setItem("cart",JSON.stringify(cart));updateNav();renderCart();}
async function checkout(){
  if(!token){showPage("login");$("checkoutMsg").textContent="Please login before checkout.";return;}
  if(!cart.length)return;
  const r=await api("/api/orders",{method:"POST",body:JSON.stringify({items:cart.map(x=>({productId:x.productId,quantity:x.quantity}))})});
  $("checkoutMsg").textContent=r.data.message+(r.data.orderId?` Order #${r.data.orderId}`:"");
  if(r.ok){cart=[];localStorage.setItem("cart","[]");updateNav();renderCart();}
}
async function login(){
  const r=await api("/api/login",{method:"POST",body:JSON.stringify({email:$("loginEmail").value,password:$("loginPassword").value})});
  $("loginMsg").textContent=r.data.message||"Login successful";
  if(r.ok){token=r.data.token;user=r.data.user;localStorage.setItem("token",token);localStorage.setItem("user",JSON.stringify(user));updateNav();showPage("shop");}
}
async function register(){
  const r=await api("/api/register",{method:"POST",body:JSON.stringify({name:$("regName").value,email:$("regEmail").value,password:$("regPassword").value})});
  $("regMsg").textContent=r.data.message;
}
function logout(){token=null;user=null;localStorage.removeItem("token");localStorage.removeItem("user");updateNav();showPage("shop");}
async function loadOrders(){
  if(!token){$("ordersList").innerHTML="<p>Please login to view orders.</p>";return;}
  const r=await api("/api/orders");
  $("ordersList").innerHTML=r.ok?r.data.map(o=>`<div class="order"><h3>Order #${o.id}</h3><p>Total: ₹${o.total.toFixed(2)}</p><p class="status">Status: ${o.status}</p><p>${o.items.map(i=>`${i.name} × ${i.quantity}`).join(", ")}</p><small>${new Date(o.created_at).toLocaleString()}</small></div>`).join(""):"<p>"+r.data.message+"</p>";
}
async function addProduct(){
  const body={name:$("pName").value,description:$("pDesc").value,price:Number($("pPrice").value),stock:Number($("pStock").value),image:$("pImage").value};
  const r=await api("/api/products",{method:"POST",body:JSON.stringify(body)});alert(r.data.message);loadAdminProducts();
}
async function loadAdminProducts(){
  const r=await api("/api/products"); if(!r.ok)return;
  $("adminProducts").innerHTML=r.data.map(p=>`<div class="card"><b>${p.name}</b> — ₹${p.price} — Stock ${p.stock}
  <button class="smallbtn danger" onclick="deleteProduct(${p.id})">Delete</button></div>`).join("");
}
async function deleteProduct(id){if(!confirm("Delete this product?"))return;const r=await api("/api/products/"+id,{method:"DELETE"});alert(r.data.message);loadAdminProducts();}
async function loadAdminOrders(){
  const r=await api("/api/orders"); if(!r.ok)return;
  $("adminOrders").innerHTML=r.data.map(o=>`<div class="order"><b>#${o.id}</b> — ${o.name} — ₹${o.total.toFixed(2)} — 
  <select onchange="updateStatus(${o.id},this.value)">
  ${["Pending","Processing","Shipped","Delivered","Cancelled"].map(s=>`<option ${s===o.status?"selected":""}>${s}</option>`).join("")}</select></div>`).join("");
}
async function updateStatus(id,status){const r=await api("/api/orders/"+id+"/status",{method:"PUT",body:JSON.stringify({status})});alert(r.data.message);}
updateNav();showPage("shop");
