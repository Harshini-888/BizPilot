import { createClient } from "https://esm.sh/@supabase/supabase-js@2";
import { SUPABASE_URL, SUPABASE_ANON_KEY } from "./config.js";

const $ = (id) => document.getElementById(id);
const configured = Boolean(SUPABASE_URL && SUPABASE_ANON_KEY);
const supabase = configured ? createClient(SUPABASE_URL, SUPABASE_ANON_KEY, {
  auth: { persistSession: true, autoRefreshToken: true, detectSessionInUrl: true }
}) : null;

const today = new Date().toISOString().slice(0,10);
const money = (n) => new Intl.NumberFormat("en-IN", {style:"currency", currency:"INR", maximumFractionDigits:2}).format(Number(n)||0);
const esc = (v) => String(v ?? "").replace(/[&<>"']/g, c => ({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
const uid = () => (crypto.randomUUID ? crypto.randomUUID() : `${Date.now()}-${Math.random().toString(16).slice(2)}`);
const demoSeed = {
  expenses: [
    {id:"e1",description:"Packaging materials",category:"Supplies",amount:1850,date:today},
    {id:"e2",description:"Shop electricity",category:"Utilities",amount:920,date:today},
    {id:"e3",description:"Social media promotion",category:"Marketing",amount:1200,date:today}
  ],
  products: [
    {id:"p1",name:"Canvas tote bag",sku:"BAG-014",price:499,stock:18,low_stock_threshold:5},
    {id:"p2",name:"Ceramic coffee mug",sku:"MUG-022",price:349,stock:4,low_stock_threshold:6},
    {id:"p3",name:"Desk planner",sku:"STN-008",price:249,stock:32,low_stock_threshold:8},
    {id:"p4",name:"Gift box set",sku:"GFT-031",price:799,stock:3,low_stock_threshold:5}
  ],
  orders: [
    {id:"o1",customer_name:"Aarav Sharma",customer_contact:"",item:"Canvas tote bag × 2",amount:998,status:"Completed",date:today},
    {id:"o2",customer_name:"Mira Reddy",customer_contact:"",item:"Gift box set",amount:799,status:"Pending",date:today},
    {id:"o3",customer_name:"Kabir Mehta",customer_contact:"",item:"Desk planner × 3",amount:747,status:"Completed",date:today},
    {id:"o4",customer_name:"Anaya Rao",customer_contact:"",item:"Ceramic coffee mug",amount:349,status:"Pending",date:today}
  ]
};
let state = {mode:"demo", user:null, data:structuredClone(demoSeed), page:"overview", authMode:"signup"};
let currentInvoice = null;

function toast(message, kind="success") {
  const el=$("toast"); el.textContent=message; el.className=`toast show ${kind}`;
  clearTimeout(toast.timer); toast.timer=setTimeout(()=>el.className="toast",3200);
}
function show(view) {
  ["welcomeView","authView","appView"].forEach(id=>$(id).classList.toggle("hidden",id!==view));
}
function setSaveStatus(label, good=true) {
  $("saveStatus").innerHTML=`<i class="${good?"":"bad"}"></i> ${esc(label)}`;
}
function setPage(page) {
  state.page=page;
  document.querySelectorAll(".page").forEach(p=>p.classList.toggle("active",p.id===`page-${page}`));
  document.querySelectorAll(".nav-item").forEach(b=>b.classList.toggle("active",b.dataset.page===page));
  $("pageCrumb").textContent=page.charAt(0).toUpperCase()+page.slice(1);
  $("sidebar").classList.remove("mobile-open");
  render();
}
function loadDemo() {
  state.mode="demo"; state.user=null; state.data=structuredClone(demoSeed);
  $("demoBanner").classList.remove("hidden");
  $("userName").textContent="Demo workspace"; $("userMode").textContent="Sample data";
  $("userAvatar").textContent="D"; setSaveStatus("Demo mode",false);
  show("appView"); setPage("overview");
}
function showAuth(mode="signup") {
  state.authMode=mode;
  $("authTitle").textContent=mode==="signup"?"Create your workspace":"Welcome back";
  $("authSubtitle").textContent=mode==="signup"?"Start with your email. Your business records stay tied to your account.":"Sign in to open your private business workspace.";
  $("authSubmit").innerHTML=mode==="signup"?'Create account <span>→</span>':'Sign in <span>→</span>';
  $("confirmWrap").classList.toggle("hidden",mode!=="signup");
  $("forgotBtn").classList.toggle("hidden",mode!=="login");
  $("authSwitchText").textContent=mode==="signup"?"Already have an account?":"New to BizPilot?";
  $("authSwitch").textContent=mode==="signup"?"Sign in":"Create account";
  $("authPassword").autocomplete=mode==="signup"?"new-password":"current-password";
  $("authForm").reset(); show("authView");
}
async function start() {
  $("todayLabel").textContent=new Intl.DateTimeFormat("en-IN",{weekday:"long",day:"numeric",month:"long",year:"numeric"}).format(new Date());
  if (!configured) { show("welcomeView"); return; }
  try {
    const {data:{session}}=await supabase.auth.getSession();
    if(session) await enterCloud(session.user); else show("welcomeView");
    supabase.auth.onAuthStateChange((_event,session)=> {
      if(session && state.user?.id!==session.user.id) enterCloud(session.user);
      if(!session && state.mode==="cloud") { state.user=null; show("welcomeView"); }
    });
  } catch(e) { console.error(e); show("welcomeView"); toast("Could not check your sign-in session. Please try again.","error"); }
}
async function enterCloud(user) {
  state.mode="cloud"; state.user=user; $("demoBanner").classList.add("hidden");
  $("userName").textContent=user.email || "My workspace"; $("userMode").textContent="Private cloud workspace";
  $("userAvatar").textContent=(user.email||"U").slice(0,1).toUpperCase();
  setSaveStatus("Cloud connected",true); show("appView");
  try { await loadCloudData(); setPage("overview"); }
  catch(e) { console.error(e); toast("Your account opened, but records could not load. Check your database setup.","error"); }
}
async function loadCloudData() {
  const tables=["expenses","products","orders"];
  const results=await Promise.all(tables.map(t=>supabase.from(t).select("*").order("created_at",{ascending:false})));
  for(let i=0;i<tables.length;i++) {
    if(results[i].error) throw results[i].error;
    state.data[tables[i]]=results[i].data || [];
  }
  setSaveStatus("Cloud connected",true); render();
}
async function persist(table, row, operation="upsert") {
  if(state.mode==="demo") { toast("Demo only — create an account to save your own records."); return false; }
  setSaveStatus("Saving…",false);
  const result=operation==="delete"
    ? await supabase.from(table).delete().eq("id",row.id)
    : await supabase.from(table).upsert({...row,user_id:state.user.id});
  if(result.error) { console.error(result.error); setSaveStatus("Save failed",false); toast(result.error.message || "Could not save this record.","error"); return false; }
  setSaveStatus("All changes saved",true); return true;
}
function total(list, key) { return list.reduce((s,x)=>s+(Number(x[key])||0),0); }
function completedSales() { return total(state.data.orders.filter(o=>o.status==="Completed"),"amount"); }
function expenseTotal() { return total(state.data.expenses,"amount"); }
function lowStock() { return state.data.products.filter(p=>Number(p.stock)<=Number(p.low_stock_threshold)); }

function render() {
  if(!$("appView") || $("appView").classList.contains("hidden")) return;
  const d=state.data, sales=completedSales(), costs=expenseTotal();
  $("metricSales").textContent=money(sales); $("metricExpenses").textContent=money(costs);
  $("metricProfit").textContent=money(sales-costs); $("metricProfit").classList.toggle("negative",sales-costs<0);
  $("metricOpen").textContent=d.orders.filter(o=>o.status==="Pending").length;
  $("navOrders").textContent=d.orders.length;
  $("productCount").textContent=d.products.length; $("unitCount").textContent=total(d.products,"stock");
  $("lowCount").textContent=lowStock().length; $("expenseTotal").textContent=money(costs);
  $("expenseCount").textContent=d.expenses.length;
  const catTotals={}; d.expenses.forEach(e=>catTotals[e.category]=(catTotals[e.category]||0)+Number(e.amount));
  $("topExpenseCategory").textContent=Object.keys(catTotals).sort((a,b)=>catTotals[b]-catTotals[a])[0]||"—";
  $("reportSales").textContent=money(sales); $("reportExpenses").textContent=money(costs); $("reportProfit").textContent=money(sales-costs);
  renderChart(); renderLowStock(); renderRecent(); renderOrders(); renderInventory(); renderExpenses(); renderInvoiceOptions(); renderHealth();
}
function renderChart() {
  const months=Array.from({length:6},(_,i)=>{const dt=new Date();dt.setMonth(dt.getMonth()-5+i);return {m:dt.toLocaleString("en-IN",{month:"short"}),n:dt.getMonth(),y:dt.getFullYear(),v:0};});
  state.data.orders.filter(o=>o.status==="Completed").forEach(o=>{const dt=new Date(o.date+"T00:00:00");const m=months.find(x=>x.m===dt.toLocaleString("en-IN",{month:"short"})&&x.y===dt.getFullYear());if(m)m.v+=Number(o.amount)||0;});
  const max=Math.max(1,...months.map(x=>x.v));
  $("salesChart").innerHTML=months.map(x=>`<div class="bar-col"><div class="bar-value">${x.v?money(x.v):""}</div><div class="bar-track"><i style="height:${Math.max(4,x.v/max*100)}%"></i></div><small>${x.m}</small></div>`).join("");
}
function renderLowStock() {
  const list=lowStock();
  $("lowStockList").innerHTML=list.length?list.slice(0,5).map(p=>`<div class="compact-row"><div class="product-avatar">${esc((p.name||"?").slice(0,1).toUpperCase())}</div><div class="compact-main"><b>${esc(p.name)}</b><small>${esc(p.sku||"No SKU")}</small></div><span class="stock-warning">${Number(p.stock)} left</span></div>`).join(""):`<div class="empty-state small-empty"><span>✓</span><b>Stock looks good</b><small>No low-stock alerts right now.</small></div>`;
}
function statusPill(status) { return `<span class="status status-${String(status).toLowerCase()}">${esc(status)}</span>`; }
function renderRecent() {
  const rows=[...state.data.orders].sort((a,b)=>(b.date||"").localeCompare(a.date||"")).slice(0,5);
  $("recentOrders").innerHTML=rows.length?`<div class="table-scroll"><table><thead><tr><th>Customer</th><th>Item</th><th>Date</th><th>Status</th><th class="right">Amount</th></tr></thead><tbody>${rows.map(o=>`<tr><td><b>${esc(o.customer_name)}</b></td><td>${esc(o.item)}</td><td>${esc(o.date)}</td><td>${statusPill(o.status)}</td><td class="right amount">${money(o.amount)}</td></tr>`).join("")}</tbody></table></div>`:`<div class="empty-state"><b>No orders yet</b><small>Add your first order to see activity here.</small></div>`;
}
function tableEmpty(label) { return `<div class="empty-state"><span>⌁</span><b>${label}</b><small>Records you add will appear here.</small></div>`; }
function renderOrders() {
  const q=($("orderSearch")?.value||"").toLowerCase(), f=$("orderFilter")?.value||"all";
  const rows=state.data.orders.filter(o=>(`${o.customer_name} ${o.item}`.toLowerCase().includes(q))&&(f==="all"||o.status===f));
  $("ordersTable").innerHTML=rows.length?`<div class="table-scroll"><table><thead><tr><th>Customer</th><th>Item / service</th><th>Date</th><th>Status</th><th class="right">Amount</th><th></th></tr></thead><tbody>${rows.map(o=>`<tr><td><b>${esc(o.customer_name)}</b><small class="cell-sub">${esc(o.customer_contact||"")}</small></td><td>${esc(o.item)}</td><td>${esc(o.date)}</td><td><select class="inline-status" data-status-id="${esc(o.id)}"><option ${o.status==="Pending"?"selected":""}>Pending</option><option ${o.status==="Completed"?"selected":""}>Completed</option><option ${o.status==="Cancelled"?"selected":""}>Cancelled</option></select></td><td class="right amount">${money(o.amount)}</td><td><button class="icon-action danger" data-delete="orders" data-id="${esc(o.id)}" title="Delete order">×</button></td></tr>`).join("")}</tbody></table></div>`:tableEmpty("No matching orders");
}
function renderInventory() {
  const q=($("productSearch")?.value||"").toLowerCase(), f=$("stockFilter")?.value||"all";
  const rows=state.data.products.filter(p=>(`${p.name} ${p.sku}`.toLowerCase().includes(q))&&(f==="all"||(f==="low"?Number(p.stock)<=Number(p.low_stock_threshold):Number(p.stock)>Number(p.low_stock_threshold))));
  $("inventoryTable").innerHTML=rows.length?`<div class="table-scroll"><table><thead><tr><th>Product</th><th>SKU</th><th>Unit price</th><th>Stock level</th><th>Stock update</th><th></th></tr></thead><tbody>${rows.map(p=>`<tr><td><div class="product-cell"><div class="product-avatar">${esc((p.name||"?").slice(0,1).toUpperCase())}</div><b>${esc(p.name)}</b></div></td><td>${esc(p.sku||"—")}</td><td class="amount">${money(p.price)}</td><td><span class="${Number(p.stock)<=Number(p.low_stock_threshold)?"stock-warning":"stock-good"}">${Number(p.stock)} units</span><small class="cell-sub">Alert at ${Number(p.low_stock_threshold)}</small></td><td><div class="stock-controls"><button data-stock="-1" data-id="${esc(p.id)}" aria-label="Decrease stock">−</button><button data-stock="1" data-id="${esc(p.id)}" aria-label="Increase stock">＋</button></div></td><td><button class="icon-action danger" data-delete="products" data-id="${esc(p.id)}" title="Delete product">×</button></td></tr>`).join("")}</tbody></table></div>`:tableEmpty("No matching products");
}
function renderExpenses() {
  const q=($("expenseSearch")?.value||"").toLowerCase(), f=$("expenseFilter")?.value||"all";
  const rows=state.data.expenses.filter(e=>(`${e.description} ${e.category}`.toLowerCase().includes(q))&&(f==="all"||e.category===f));
  $("expensesTable").innerHTML=rows.length?`<div class="table-scroll"><table><thead><tr><th>Description</th><th>Category</th><th>Date</th><th class="right">Amount</th><th></th></tr></thead><tbody>${rows.map(e=>`<tr><td><b>${esc(e.description)}</b></td><td><span class="category-tag">${esc(e.category)}</span></td><td>${esc(e.date)}</td><td class="right amount">${money(e.amount)}</td><td><button class="icon-action danger" data-delete="expenses" data-id="${esc(e.id)}" title="Delete expense">×</button></td></tr>`).join("")}</tbody></table></div>`:tableEmpty("No matching expenses");
}
function renderInvoiceOptions() {
  const select=$("invoiceOrder"), old=select.value;
  select.innerHTML='<option value="">Choose an order</option>'+state.data.orders.map(o=>`<option value="${esc(o.id)}">${esc(o.customer_name)} — ${esc(o.item)} (${money(o.amount)})</option>`).join("");
  if(state.data.orders.some(o=>o.id===old))select.value=old;
}
function renderHealth() {
  const d=state.data, checks=[];
  checks.push({ok:d.orders.length>0,title:d.orders.length?`${d.orders.length} order records available`:"Add your first order",desc:d.orders.length?"Keep order status updated as work progresses.":"Order records help you understand sales activity."});
  checks.push({ok:lowStock().length===0,title:lowStock().length?`${lowStock().length} product(s) at or below their stock alert`:"No low-stock alerts",desc:lowStock().length?"Review stock levels before accepting more orders.":"Your current stock levels are above their alert thresholds."});
  checks.push({ok:d.expenses.length>0,title:d.expenses.length?"Expenses are being tracked":"Start recording business expenses",desc:"Profit estimates are only as complete as the costs you record."});
  checks.push({ok:d.products.length>0,title:d.products.length?"Inventory list is active":"Add products to your inventory",desc:"Use consistent product names and SKUs to make records easier to search."});
  $("healthChecks").innerHTML=checks.map(c=>`<div class="health-row"><span class="${c.ok?"health-ok":"health-warn"}">${c.ok?"✓":"!"}</span><div><b>${esc(c.title)}</b><small>${esc(c.desc)}</small></div></div>`).join("");
}
function openModal(type) {
  const forms={
    orders:{title:"Add a new order",fields:`<label>Customer name<input name="customer_name" required maxlength="100" placeholder="Customer or company"></label><label>Contact (optional)<input name="customer_contact" maxlength="120" placeholder="Email or phone"></label><label class="full">Item / service<input name="item" required maxlength="160" placeholder="What did they order?"></label><label>Order amount (₹)<input name="amount" type="number" min="0" step=".01" required></label><label>Order date<input name="date" type="date" value="${today}" required></label><label>Status<select name="status"><option>Pending</option><option>Completed</option><option>Cancelled</option></select></label>`},
    products:{title:"Add a product",fields:`<label class="full">Product name<input name="name" required maxlength="120" placeholder="Product or service name"></label><label>SKU / code<input name="sku" maxlength="50" placeholder="Optional"></label><label>Unit price (₹)<input name="price" type="number" min="0" step=".01" required></label><label>Current stock<input name="stock" type="number" min="0" step="1" required value="0"></label><label>Low-stock alert at<input name="low_stock_threshold" type="number" min="0" step="1" value="5" required></label>`},
    expenses:{title:"Record an expense",fields:`<label class="full">Description<input name="description" required maxlength="140" placeholder="What was the expense for?"></label><label>Category<select name="category"><option>Supplies</option><option>Rent</option><option>Utilities</option><option>Travel</option><option>Marketing</option><option>Salary</option><option>Other</option></select></label><label>Amount (₹)<input name="amount" type="number" min="0.01" step=".01" required></label><label class="full">Date<input name="date" type="date" value="${today}" required></label>`}
  };
  const cfg=forms[type]; $("modalTitle").textContent=cfg.title;
  $("recordForm").innerHTML=cfg.fields+`<div class="full form-actions"><button type="button" id="cancelRecord" class="btn btn-quiet">Cancel</button><button class="btn btn-primary" type="submit">Save record →</button></div>`;
  $("modalBackdrop").classList.remove("hidden");
  $("cancelRecord").onclick=closeModal;
  $("recordForm").onsubmit=async e=>{
    e.preventDefault(); const raw=Object.fromEntries(new FormData(e.currentTarget).entries());
    const row={id:uid(),...raw};
    ["amount","price","stock","low_stock_threshold"].forEach(k=>{if(k in row)row[k]=Number(row[k]);});
    if(type==="orders" && row.status==="Completed") { /* sales are counted only when completed */ }
    if(state.mode==="cloud" && !await persist(type,row))return;
    state.data[type].unshift(row); closeModal(); render(); toast("Record added.");
  };
}
function closeModal(){ $("modalBackdrop").classList.add("hidden"); $("recordForm").onsubmit=null; }
async function deleteRow(table,id) {
  if(!confirm("Delete this record? This cannot be undone."))return;
  if(state.mode==="cloud" && !await persist(table,{id},"delete"))return;
  state.data[table]=state.data[table].filter(x=>x.id!==id); render(); toast("Record deleted.");
}
async function updateStock(id,delta) {
  const p=state.data.products.find(x=>x.id===id); if(!p)return;
  const next=Math.max(0,Number(p.stock)+delta); const updated={...p,stock:next};
  if(state.mode==="cloud" && !await persist("products",updated))return;
  p.stock=next; render();
}
async function updateStatus(id,status) {
  const o=state.data.orders.find(x=>x.id===id); if(!o)return;
  const updated={...o,status};
  if(state.mode==="cloud" && !await persist("orders",updated))return;
  o.status=status; render(); toast("Order status updated.");
}
function invoiceData() {
  return {business:$("invBusiness").value.trim(),address:$("invAddress").value.trim(),number:$("invNumber").value.trim(),date:$("invDate").value,customer:$("invCustomer").value.trim(),contact:$("invContact").value.trim(),item:$("invItem").value.trim(),amount:Number($("invAmount").value),tax:Number($("invTax").value)||0,notes:$("invNotes").value.trim()};
}
function buildInvoice(d) {
  const tax=d.amount*d.tax/100, grand=d.amount+tax;
  $("invoicePaper").classList.remove("empty-preview");
  $("invoicePaper").innerHTML=`<div class="invoice-brand">${esc(d.business||"Your business")}<small>${esc(d.address)}</small></div><div class="invoice-title">INVOICE</div><div class="invoice-meta"><div><small>INVOICE TO</small><b>${esc(d.customer)}</b><span>${esc(d.contact)}</span></div><div><small>INVOICE DETAILS</small><b>${esc(d.number)}</b><span>${esc(d.date)}</span></div></div><table class="invoice-lines"><thead><tr><th>Description</th><th class="right">Amount</th></tr></thead><tbody><tr><td>${esc(d.item)}</td><td class="right">${money(d.amount)}</td></tr></tbody></table><div class="invoice-totals"><div><span>Subtotal</span><b>${money(d.amount)}</b></div><div><span>Tax (${d.tax}%)</span><b>${money(tax)}</b></div><div class="grand-total"><span>Total due</span><b>${money(grand)}</b></div></div><div class="invoice-note">${esc(d.notes||"Thank you for your business.")}</div><div class="invoice-footer">Generated with BizPilot · Please verify details before sending</div>`;
  currentInvoice=d; $("printInvoice").disabled=false;
}
function exportCSV(filename, rows) {
  if(!rows.length){toast("There are no records to export yet.","error");return;}
  const keys=[...new Set(rows.flatMap(r=>Object.keys(r)))];
  const csv=[keys.join(","),...rows.map(r=>keys.map(k=>`"${String(r[k]??"").replace(/"/g,'""')}"`).join(","))].join("\r\n");
  download(filename,"\uFEFF"+csv,"text/csv;charset=utf-8");
}
function download(filename,content,type) {
  const blob=new Blob([content],{type}), url=URL.createObjectURL(blob), a=document.createElement("a");
  a.href=url;a.download=filename;a.click();URL.revokeObjectURL(url);
}
function exportAll() {
  const payload={exportedAt:new Date().toISOString(),format:"BizPilot data export",data:state.data};
  download("bizpilot-data-backup.json",JSON.stringify(payload,null,2),"application/json");
  $("accountDropdown").classList.add("hidden"); toast("Your data backup has been downloaded.");
}
function showPrivacy(){window.open("privacy.html","_blank","noopener");}
function bindEvents() {
  $("tryDemo").onclick=loadDemo; $("goAuth").onclick=()=>configured?showAuth("signup"):toast("Cloud sign-in is not connected yet. Follow the setup guide to connect Supabase.","error");
  $("bannerSignup").onclick=()=>configured?showAuth("signup"):toast("Connect your Supabase project first using the setup guide.","error");
  $("backDemo").onclick=()=>show("welcomeView"); $("authSwitch").onclick=()=>showAuth(state.authMode==="signup"?"login":"signup");
  $("authForm").onsubmit=async e=>{
    e.preventDefault();
    if(!configured){toast("Supabase is not connected. Complete the setup guide first.","error");return;}
    const email=$("authEmail").value.trim(), password=$("authPassword").value;
    if(state.authMode==="signup" && password!==$("authConfirm").value){toast("The passwords do not match.","error");return;}
    $("authSubmit").disabled=true; $("authSubmit").textContent="Please wait…";
    try {
      if(state.authMode==="signup") {
        const {data,error}=await supabase.auth.signUp({email,password,options:{emailRedirectTo:location.origin}});
        if(error)throw error;
        if(data.session) { await enterCloud(data.user); toast("Your account is ready."); }
        else toast("Account created. Check your email to verify it, then sign in.");
      } else {
        const {data,error}=await supabase.auth.signInWithPassword({email,password}); if(error)throw error;
        await enterCloud(data.user); toast("Signed in successfully.");
      }
    } catch(err){toast(err.message||"Authentication failed.","error");}
    finally{$("authSubmit").disabled=false;$("authSubmit").innerHTML=state.authMode==="signup"?'Create account <span>→</span>':'Sign in <span>→</span>';}
  };
  $("forgotBtn").onclick=async()=>{
    if(!configured)return;
    const email=$("authEmail").value.trim(); if(!email){toast("Enter your email address first.","error");return;}
    const {error}=await supabase.auth.resetPasswordForEmail(email,{redirectTo:location.origin});
    toast(error?error.message:"If the account exists, a password-reset email will be sent.",error?"error":"success");
  };
  $("signOutBtn").onclick=async()=>{
    $("accountDropdown").classList.add("hidden");
    if(state.mode==="cloud"){const {error}=await supabase.auth.signOut();if(error){toast(error.message,"error");return;}}
    state.user=null;state.mode="demo";show("welcomeView");
  };
  $("accountMenu").onclick=()=>$("accountDropdown").classList.toggle("hidden");
  $("exportAllBtn").onclick=exportAll; $("privacyBtn").onclick=showPrivacy;
  $("helpBtn").onclick=()=>toast("Use Overview for a snapshot, then add orders, products and expenses from their sections.");
  $("mobileMenu").onclick=()=>$("sidebar").classList.toggle("mobile-open");
  document.querySelectorAll(".nav-item").forEach(b=>b.onclick=()=>setPage(b.dataset.page));
  document.querySelectorAll("[data-goto]").forEach(b=>b.onclick=()=>setPage(b.dataset.goto));
  $("topNewOrder").onclick=()=>openModal("orders"); $("addOrderBtn").onclick=()=>openModal("orders");
  $("addProductBtn").onclick=()=>openModal("products"); $("addExpenseBtn").onclick=()=>openModal("expenses");
  $("closeModal").onclick=closeModal; $("modalBackdrop").onclick=e=>{if(e.target===$("modalBackdrop"))closeModal();};
  ["orderSearch","orderFilter"].forEach(id=>$(id).addEventListener("input",renderOrders));
  ["productSearch","stockFilter"].forEach(id=>$(id).addEventListener("input",renderInventory));
  ["expenseSearch","expenseFilter"].forEach(id=>$(id).addEventListener("input",renderExpenses));
  document.body.addEventListener("click",e=>{
    const del=e.target.closest("[data-delete]"); if(del)deleteRow(del.dataset.delete,del.dataset.id);
    const stock=e.target.closest("[data-stock]"); if(stock)updateStock(stock.dataset.id,Number(stock.dataset.stock));
  });
  document.body.addEventListener("change",e=>{if(e.target.matches("[data-status-id]"))updateStatus(e.target.dataset.statusId,e.target.value);});
  $("invoiceOrder").onchange=()=>{
    const o=state.data.orders.find(x=>x.id===$("invoiceOrder").value); if(!o)return;
    $("invCustomer").value=o.customer_name; $("invContact").value=o.customer_contact||"";
    $("invItem").value=o.item; $("invAmount").value=o.amount;
  };
  $("invoiceForm").onsubmit=e=>{e.preventDefault();const d=invoiceData();if(!d.business||!d.customer||!d.item||d.amount<0){toast("Please complete the required invoice details.","error");return;}buildInvoice(d);};
  $("invDate").value=today; $("invNumber").value=`BP-${new Date().getFullYear()}-${String(Date.now()).slice(-5)}`;
  $("printInvoice").onclick=()=>{if(!currentInvoice)return;const w=window.open("","_blank","width=900,height=750");if(!w){toast("Allow pop-ups to print the invoice.","error");return;}w.document.write(`<!doctype html><html><head><title>Invoice ${esc(currentInvoice.number)}</title><style>body{font-family:Arial,sans-serif;padding:40px;color:#172033}.paper{max-width:720px;margin:auto}.invoice-brand{font-size:25px;font-weight:bold}.invoice-brand small{display:block;font-size:12px;font-weight:normal;margin-top:8px}.invoice-title{text-align:right;font-size:28px;font-weight:bold;margin:28px 0}.invoice-meta{display:flex;justify-content:space-between;margin:25px 0}.invoice-meta div{display:grid;gap:7px}.invoice-meta small{color:#667085;font-size:10px}.invoice-lines{width:100%;border-collapse:collapse;margin-top:40px}.invoice-lines th,.invoice-lines td{padding:15px;border-bottom:1px solid #ddd;text-align:left}.right{text-align:right!important}.invoice-totals{width:260px;margin:25px 0 25px auto}.invoice-totals div{display:flex;justify-content:space-between;padding:8px}.grand-total{font-size:18px;border-top:2px solid #222}.invoice-note{margin-top:45px;padding-top:18px;border-top:1px solid #ddd}.invoice-footer{font-size:11px;color:#777;margin-top:50px}.empty-preview{display:none}</style></head><body><div class="paper">${$("invoicePaper").innerHTML}</div><script>window.onload=()=>window.print()<\/script></body></html>`);w.document.close();};
  $("exportReportBtn").onclick=()=>exportCSV("bizpilot-business-report.csv",[{metric:"Completed sales",amount:completedSales()},{metric:"Recorded expenses",amount:expenseTotal()},{metric:"Estimated result",amount:completedSales()-expenseTotal()},{metric:"Orders",amount:state.data.orders.length},{metric:"Products",amount:state.data.products.length}]);
  $("demoBanner").querySelector("b").textContent="Create an account";
  $("accountDropdown").addEventListener("click",e=>e.stopPropagation());
  document.addEventListener("click",e=>{if(!e.target.closest("#accountMenu")&&!e.target.closest("#accountDropdown"))$("accountDropdown").classList.add("hidden");});
}
bindEvents();
start();
