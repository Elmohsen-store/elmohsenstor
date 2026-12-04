if(!window.supabaseClient){throw new Error('تعذر تهيئة Supabase. راجع config.js واتصال الإنترنت.')}
const db=window.supabaseClient;const $=id=>document.getElementById(id);const Q=new URLSearchParams(location.search);const esc=s=>String(s??'').replace(/[&<>'"]/g,m=>({'&':'&amp;','<':'&lt;','>':'&gt;',"'":'&#39;','"':'&quot;'}[m]));const money=n=>Number(n||0).toLocaleString('ar-EG')+' ج.م';const CK='al_mohsen_cart';const toast=m=>{let x=$('toast');if(x){x.textContent=m;x.style.display='block';setTimeout(()=>x.style.display='none',2000)}};async function session(){return(await db.auth.getSession()).data.session}const ADMIN_UID='909bc6ab-d966-49f3-b8e9-3b59d091868c';async function me(){let s=await session();if(!s)return null;let r=(await db.from('profiles').select('*').eq('id',s.user.id).maybeSingle()).data;if(s.user.id===ADMIN_UID)return {...(r||{}),id:s.user.id,account_type:'admin',full_name:r?.full_name||s.user.email};return r}async function guard(){let s=await session();if(!s){location.href='index.html?page=login&next='+encodeURIComponent(location.href);return null}return s}async function logout(){await db.auth.signOut();location.href='index.html'}function guest(){try{return JSON.parse(localStorage.getItem(CK)||'[]')}catch{return[]}}function save(c){localStorage.setItem(CK,JSON.stringify(c))}async function sync(){let s=await session();if(!s)return;const pending=guest();for(const x of pending){const {error}=await db.from('cart_items').upsert({user_id:s.user.id,product_id:x.id,quantity:x.qty},{onConflict:'user_id,product_id'});if(error){console.error('cart sync:',error);toast('تعذر مزامنة السلة؛ لم يتم حذف السلة المحلية');return}}save([])}async function cart(){let s=await session();if(!s)return guest();let {data}=await db.from('cart_items').select('id,product_id,quantity,products(id,name,price,image_url,stock)').eq('user_id',s.user.id);return(data||[]).map(x=>({...x.products,qty:x.quantity,cart_id:x.id}))}async function add(id){
  try{
    const {data:prod,error:pe}=await db.from('products')
      .select('id,name,price,image_url,stock,is_active')
      .eq('id',id).maybeSingle();
    if(pe) throw pe;
    if(!prod || prod.is_active === false) throw new Error('المنتج غير متاح حالياً');
    const stock=Number(prod.stock);
    if(!Number.isFinite(stock) || stock<=0) throw new Error('المنتج غير متاح حالياً');

    const s=await session();
    if(!s){
      const c=guest();
      const item=c.find(x=>String(x.id)===String(id));
      const qty=Number(item?.qty||0);
      if(qty>=stock) throw new Error('الكمية المطلوبة غير متاحة');
      if(item) item.qty=qty+1;
      else c.push({...prod,qty:1});
      save(c);
    }else{
      const q=await db.from('cart_items').select('id,quantity')
        .eq('user_id',s.user.id).eq('product_id',id).maybeSingle();
      if(q.error) throw q.error;
      const qty=Number(q.data?.quantity||0);
      if(qty>=stock) throw new Error('الكمية المطلوبة غير متاحة');
      const result=q.data
        ? await db.from('cart_items').update({quantity:qty+1})
            .eq('id',q.data.id).eq('user_id',s.user.id)
        : await db.from('cart_items').insert({user_id:s.user.id,product_id:id,quantity:1});
      if(result.error) throw result.error;
    }
    toast('تمت إضافة المنتج للسلة');
    return true;
  }catch(err){
    console.error('add to cart:',err);
    toast(err.message || 'تعذرت الإضافة للسلة');
    return false;
  }
}
window.add=add;
window.addToCart=add;

let buyingNow=false;
async function buyNow(id){
  if(buyingNow) return;
  buyingNow=true;
  const btn=[...document.querySelectorAll('button')]
    .find(b=>(b.getAttribute('onclick')||'').includes('buyNow'));
  const oldText=btn?.textContent;
  if(btn){btn.disabled=true;btn.textContent='جارٍ التجهيز...';}
  try{
    const added=await add(id);
    if(!added) return;
    const s=await session();
    location.href=s
      ? 'index.html?page=checkout'
      : 'index.html?page=login&next='+encodeURIComponent('index.html?page=checkout');
  }catch(err){
    console.error('buy now:',err);
    toast('تعذر بدء الشراء: '+(err.message||'خطأ غير معروف'));
  }finally{
    buyingNow=false;
    if(btn){btn.disabled=false;btn.textContent=oldText||'شراء الآن';}
  }
}
window.buyNow=buyNow;

function improveProductImage(url){
  const img=document.querySelector('.product-detail-img, main .product-img');
  if(!img || !url) return;
  img.loading='eager';
  img.decoding='async';
  img.style.imageRendering='auto';
  img.style.objectFit='contain';
  img.style.width='100%';
  img.style.height='100%';
  img.style.maxWidth='100%';
  img.style.filter='contrast(1.03) saturate(1.02)';
  img.style.background='#fff';

  // If the image is stored in a public Supabase bucket, request a larger
  // server-rendered version. Keep the original as a safe fallback.
  const original=String(url);
  img.dataset.originalSrc=original;
  const marker='/storage/v1/object/public/';
  if(original.includes(marker)){
    const transformed=original.replace(marker,'/storage/v1/render/image/public/')
      +(original.includes('?')?'&':'?')+'width=1600&quality=90';
    img.onerror=()=>{
      if(img.src!==original){img.onerror=()=>{img.style.opacity='.45';};img.src=original;}
      else img.style.opacity='.45';
    };
    img.src=transformed;
  }
}
async function page(){let p=new URLSearchParams(location.search).get('page')||'home';await sync();if(p==='login')return loginPage();if(p==='home')return home();if(p==='product')return product();if(p==='cart')return cartPage();if(p==='checkout')return checkout();if(p==='account')return account();if(p==='buyer')return buyer();if(p==='seller')return seller();if(p==='admin')return admin();
if(p==='admin-orders')return adminOrders();
if(p==='admin-products')return adminProducts();
if(p==='admin-sellers')return adminSellers();
if(p==='admin-users')return adminUsers();if(p==='orders')return orders();if(p==='order')return order();if(p==='wishlist')return wishlist();if(p==='addresses')return addresses();if(p==='add-product')return addProduct();if(p==='seller-products')return sellerProducts();if(p==='seller-orders')return sellerOrders()}
function layout(title,links=''){document.title=title+' - المحسن ستور';
if(!document.getElementById('site-logo-style')){const st=document.createElement('style');st.id='site-logo-style';st.textContent='.side-logo{width:170px;height:105px;object-fit:contain;display:block;border-radius:14px;margin:auto}.brand-logo{width:118px;height:68px;object-fit:contain;display:block;border-radius:10px}.side-brand{display:flex!important;align-items:center;justify-content:center}';document.head.appendChild(st)}
document.body.insertAdjacentHTML('afterbegin',`<button class="menu-toggle" type="button" aria-label="فتح القائمة" onclick="openSideMenu()">☰</button><div class="side-overlay" onclick="closeSideMenu()"></div><aside class="side-menu" id="sideMenu"><div class="side-head"><a href="index.html" class="side-brand"><img class="side-logo" src="logo.png" alt="المحسن ستور"></a><button class="side-close" type="button" onclick="closeSideMenu()">×</button></div><nav class="side-links"><a href="index.html">🏠 الرئيسية</a><a href="index.html?page=account">👤 حسابي / لوحة التحكم</a><a href="index.html?page=buyer">🛒 لوحة المشتري</a><a href="index.html?page=seller">🏪 لوحة البائع</a><a href="index.html#categories">📂 الفئات</a><a href="index.html?page=cart">🛒 السلة</a><a href="index.html?page=wishlist">❤️ المفضلة</a>${links}</nav></aside>`)}
function openSideMenu(){document.body.classList.add('menu-open')}
function closeSideMenu(){document.body.classList.remove('menu-open')}
async function home(){layout('المحسن ستور');document.querySelector('main').innerHTML=`<div class="top-strip">عروض مميزة • شحن سريع • تسوق آمن وسهل</div><header class="shop-header"><div class="header-inner"><a class="brand" href="index.html"><img class="brand-logo" src="logo.png" alt="المحسن ستور"></a><div class="search-box"><input id="search" placeholder="ابحث عن منتج..." oninput="filterProducts(this.value)"><button onclick="filterProducts(document.getElementById('search').value)">بحث</button></div><div class="header-actions"><a href="index.html?page=account">حسابي</a><a href="index.html?page=cart">🛒 السلة</a></div></div></header><section class="hero-shop"><div><span>مرحبًا بك</span><h1>تسوّق بسهولة من المحسن ستور</h1><p>اكتشف المنتجات واطلبها بسهولة.</p><a class="hero-btn" href="#products">تسوق الآن</a></div></section><section class="benefits"><div>🚚<b>شحن سريع</b><small>إلى جميع المحافظات</small></div><div>🔒<b>دفع آمن</b><small>خيارات دفع متعددة</small></div><div>↩️<b>سهولة الطلب</b><small>خطوات بسيطة</small></div><div>💬<b>دعم العملاء</b><small>نحن في خدمتك</small></div></section><section class="container shop-section" id="categories"><div class="section-title"><h2>تسوّق حسب القسم</h2><span>اختر القسم</span></div><div id="cats" class="category-row"></div></section><section class="container shop-section" id="products"><div class="section-title"><h2>منتجاتنا</h2><span id="product-count"></span></div><div id="products-grid" class="product-grid"></div></section>`;let {data,error}=await db.from('products').select('id,name,description,price,category,image_url,icon,stock').eq('is_active',true).order('created_at',{ascending:false});if(error)return $('products-grid').innerHTML='<div class="empty">تعذر تحميل المنتجات.</div>';window.products=data||[];let cats=[...new Set(window.products.map(x=>x.category).filter(Boolean))];$('cats').innerHTML='<button class="cat-btn active" onclick="renderCat(\'كل المنتجات\',this)">كل المنتجات</button>'+cats.map(c=>`<button class="cat-btn" onclick='renderCat(${JSON.stringify(c)},this)'>${esc(c)}</button>`).join('');renderCat('كل المنتجات')}
function filterProducts(q){let v=String(q||'').trim().toLowerCase();renderProductRows((window.products||[]).filter(p=>!v||String(p.name||'').toLowerCase().includes(v)||String(p.description||'').toLowerCase().includes(v)))}
function renderCat(c,el){document.querySelectorAll('.cat-btn').forEach(x=>x.classList.remove('active'));if(el)el.classList.add('active');renderProductRows(c==='كل المنتجات'?(window.products||[]):(window.products||[]).filter(x=>x.category===c))}
function renderProductRows(rows){let grid=$('products-grid');if(!grid)return;$('product-count').textContent=`${rows.length} منتج`;grid.innerHTML=rows.map(p=>`<article class="product-card"><a class="product-image-wrap" href="index.html?page=product&id=${encodeURIComponent(p.id)}"><img class="product-img" src="${esc(p.image_url||'')}" onerror="this.style.display='none'"><div class="fallback-icon">${esc(p.icon||'🛍️')}</div></a><div class="product-body"><a class="product-name" href="index.html?page=product&id=${encodeURIComponent(p.id)}">${esc(p.name)}</a><div class="price">${money(p.price)}</div><button class="cart-btn" onclick='add(${JSON.stringify(p.id)})'>أضف للسلة</button></div></article>`).join('')||'<div class="empty">لا توجد منتجات.</div>'}
async function product(){layout('تفاصيل المنتج');let id=Q.get('id'),{data:p,error:productError}=await db.from('products').select('*').eq('id',id).single();if(!p){document.querySelector('main').innerHTML='<div class="empty">المنتج غير موجود.</div>';return}let desc=String(p.description||('شراء '+p.name+' من المحسن ستور.')).replace(/\s+/g,' ').trim();let {data:sellerProfile}=await db.from('seller_public_profiles').select('full_name,store_name').eq('id',p.seller_id).maybeSingle();let seller=sellerProfile?.store_name||sellerProfile?.full_name||'المحسن ستور';document.title=`${p.name} - المحسن ستور`;let setMeta=(name,content)=>{let m=document.querySelector(`meta[name="${name}"]`);if(!m){m=document.createElement('meta');m.name=name;document.head.appendChild(m)}m.content=content};setMeta('description',desc.slice(0,160));let canonical=document.querySelector('link[rel="canonical"]');if(!canonical){canonical=document.createElement('link');canonical.rel='canonical';document.head.appendChild(canonical)}canonical.href=new URL(`index.html?page=product&id=${encodeURIComponent(p.id)}`,location.href).href;let oldLd=document.getElementById('product-jsonld');if(oldLd)oldLd.remove();let ld=document.createElement('script');ld.id='product-jsonld';ld.type='application/ld+json';ld.textContent=JSON.stringify({'@context':'https://schema.org','@type':'Product','name':p.name,'description':desc,'image':p.image_url?[p.image_url]:[],'sku':String(p.id),'category':p.category||undefined,'brand':{'@type':'Brand','name':'المحسن ستور'},'offers':{'@type':'Offer','url':canonical.href,'priceCurrency':'EGP','price':Number(p.price||0).toFixed(2),'availability':Number(p.stock)>0?'https://schema.org/InStock':'https://schema.org/OutOfStock','seller':{'@type':'Organization','name':seller}}},(k,v)=>v===undefined?undefined:v);document.head.appendChild(ld);document.querySelector('main').innerHTML=`<div class="card"><div class="row"><div><img class="product-img" src="${esc(p.image_url||'')}" onerror="this.style.display='none'"><div style="font-size:70px;text-align:center">${esc(p.icon||'🛍️')}</div></div><div><h1>${esc(p.name)}</h1><p class="price">${money(p.price)}</p><p>${esc(p.description||'لا يوجد وصف.')}</p><p>القسم: ${esc(p.category||'غير محدد')}</p><p>المتاح: ${p.stock}</p><p>البائع: ${esc(seller)}</p><button onclick="add(${JSON.stringify(p.id)})">أضف للسلة</button> <button onclick="buyNow(${JSON.stringify(p.id)})">شراء الآن</button></div></div></div><div id="reviews" class="card" style="margin-top:18px"><h2>مراجعات العملاء</h2></div>`;improveProductImage(p.image_url);let {data:r}=await db.from('reviews').select('rating,comment,profiles(full_name)').eq('product_id',id).order('created_at',{ascending:false});$('reviews').innerHTML+=[...(r||[])].map(x=>`<p><b>${'⭐'.repeat(x.rating)}</b> ${esc(x.comment||'')} — ${esc(x.profiles?.full_name||'عميل')}</p>`).join('')||'<p class="muted">لا توجد مراجعات.</p>'}async function cartPage(){layout('السلة');let items=await cart();document.querySelector('main').innerHTML='<div class="container"><h1>سلة المشتريات</h1><div id="list"></div></div>';if(!items.length)return $('list').innerHTML='<div class="card empty">السلة فارغة.<br><br><a class="btn" href="index.html">تصفح المنتجات</a></div>';let total=0;$('list').innerHTML='<div class="card">'+items.map(x=>{total+=x.price*x.qty;return `<div class="row" style="align-items:center;border-bottom:1px solid #eee;padding:12px"><div><b>${esc(x.name)}</b><p class="price">${money(x.price)}</p></div><div><button onclick='changeQty(${JSON.stringify(x.id)},${x.qty-1})'>−</button> ${x.qty} <button onclick='changeQty(${JSON.stringify(x.id)},${x.qty+1})'>+</button></div><b>${money(x.price*x.qty)}</b><button class="danger" onclick='removeCart(${JSON.stringify(x.id)})'>حذف</button></div>`}).join('')+`<h2>الإجمالي: ${money(total)}</h2><a class="btn" href="index.html?page=checkout">إتمام الطلب</a></div>`}async function changeQty(id,q){let s=await session();if(!s){let c=guest(),x=c.find(y=>y.id==id);if(x){if(q<=0)c=c.filter(y=>String(y.id)!==String(id));else{if(q>Number(x.stock))return toast('الكمية المطلوبة غير متاحة');x.qty=q}}save(c)}else if(q>0){let {data:p}=await db.from('products').select('stock').eq('id',id).maybeSingle();if(q>Number(p?.stock||0))return toast('الكمية المطلوبة غير متاحة');let {error}=await db.from('cart_items').update({quantity:q}).eq('user_id',s.user.id).eq('product_id',id);if(error)return toast(error.message)}else await db.from('cart_items').delete().eq('user_id',s.user.id).eq('product_id',id);cartPage()}async function removeCart(id){changeQty(id,0)}
async function checkout(){layout('إتمام الطلب');let s=await guard();if(!s)return;let items=await cart();if(!items.length)return location.href='index.html?page=cart';let {data:ship,error:shipError}=await db.from('shipping_methods').select('*').eq('is_active',true);if(shipError){document.querySelector('main').innerHTML='<div class="empty">تعذر تحميل طرق الشحن: '+esc(shipError.message)+'</div>';return}document.querySelector('main').innerHTML=`<div class="container"><div class="steps"><span class="step active">1 العنوان</span><span class="step active">2 الشحن</span><span class="step active">3 الدفع</span><span class="step">4 المراجعة</span><span class="step">5 التأكيد</span></div><div class="row"><form id="checkout" class="card"><h2>عنوان الشحن</h2><input id="name" placeholder="الاسم" required><input id="phone" placeholder="الهاتف" required><input id="gov" placeholder="المحافظة" required><input id="city" placeholder="المدينة" required><input id="address" placeholder="العنوان" required><h2>الشحن</h2><div id="ship">${(ship||[]).map((x,i)=>`<label><input type="radio" name="ship" value="${x.id}" ${i===0?'checked':''}> ${esc(x.name)} — ${money(x.price)} — ${esc(x.estimated_days||'')}</label>`).join('')||'<p>لا توجد طرق شحن متاحة حالياً.</p>'}</div><h2>الدفع</h2><select id="payment"><option value="cod">الدفع عند الاستلام</option><option value="vodafone_cash">فودافون كاش</option><option value="instapay">إنستا باي</option><option value="card">بطاقة بنكية</option></select><button ${!(ship||[]).length?'disabled':''}>حفظ الطلب والمتابعة عبر واتساب</button><p class="muted">اختيارات الدفع الإلكتروني تحتاج تأكيدًا يدويًا؛ لا توجد بوابة دفع مفعّلة حاليًا.</p></form><div class="card"><h2>ملخص الطلب</h2>${items.map(x=>`<p>${esc(x.name)} × ${x.qty} — ${money(x.price*x.qty)}</p>`).join('')}</div></div></div>`;let p=await me();$('name').value=p?.full_name||'';$('phone').value=p?.phone||'';$('checkout').onsubmit=async e=>{e.preventDefault();let sm=(ship||[]).find(x=>String(x.id)===$('checkout').querySelector('[name=ship]:checked')?.value);if(!sm)return alert('اختر طريقة الشحن.');const shippingId=Number(sm.id);if(!Number.isSafeInteger(shippingId)||shippingId<=0)return alert('رقم طريقة الشحن غير صحيح. حدّث الصفحة وحاول مرة أخرى.');let addr={name:$('name').value.trim(),phone:$('phone').value.trim(),governorate:$('gov').value.trim(),city:$('city').value.trim(),address:$('address').value.trim()};if(Object.values(addr).some(v=>!v))return alert('أكمل بيانات العنوان.');let payment=$('payment').value,paymentText={cod:'الدفع عند الاستلام',vodafone_cash:'فودافون كاش',instapay:'إنستا باي',card:'بطاقة بنكية'}[payment]||payment;let orderLines=items.map((x,i)=>`${i+1}) ${x.name} × ${x.qty}`).join('\n');let button=$('checkout').querySelector('button');button.disabled=true;button.textContent='جارٍ حفظ الطلب...';try{let productIds=items.map(x=>String(x.id));
let {data:liveProducts,error:productsError}=await db.from('products').select('id,name,price,stock,is_active,seller_id').in('id',productIds);
if(productsError)throw productsError;
if(!liveProducts||liveProducts.length!==productIds.length)throw new Error('بعض المنتجات لم تعد متاحة');
let liveById=new Map(liveProducts.map(x=>[String(x.id),x]));
let safeItems=items.map(x=>{
  const p=liveById.get(String(x.id));
  if(!p||!p.is_active)throw new Error('المنتج '+(x.name||'')+' لم يعد متاحًا');
  const qty=Number(x.qty);
  if(!Number.isInteger(qty)||qty<1||qty>Number(p.stock))throw new Error('المخزون غير كافٍ للمنتج: '+p.name);
  return {product_id:p.id,product_name:p.name,unit_price:Number(p.price),price:Number(p.price),quantity:qty,seller_id:p.seller_id||null};
});
const subtotal=safeItems.reduce((sum,x)=>sum+x.unit_price*x.quantity,0);
const total=subtotal+Number(sm.price||0);
let {data:createdOrder,error:orderError}=await db.from('orders').insert({
  user_id:s.user.id,total_price:total,status:'pending',payment_method:payment,
  shipping_address:addr,shipping_method_id:shippingId
}).select('id').single();
if(orderError)throw orderError;
if(!createdOrder?.id)throw new Error('لم يتم استلام رقم الطلب من قاعدة البيانات');
let orderId=createdOrder.id;
let {error:itemsError}=await db.from('order_items').insert(safeItems.map(x=>({...x,order_id:orderId})));
if(itemsError){
  const {error:rollbackError}=await db.from('orders').delete().eq('id',orderId);
  if(rollbackError)console.error('order rollback:',rollbackError);
  throw itemsError;
}let message=`🛍️ طلب جديد - المحسن ستور\n\n👤 الاسم: ${addr.name}\n📱 هاتف العميل: ${addr.phone}\n📍 المحافظة: ${addr.governorate}\n🏙️ المدينة: ${addr.city}\n🏠 العنوان: ${addr.address}\n\n📦 المنتجات:\n${orderLines}\n\n🚚 الشحن: ${sm.name}\n💳 الدفع: ${paymentText}\n💰 الإجمالي المعتمد: ${money(total)}\n🧾 رقم الطلب: ${orderId}\n\nيرجى التواصل مع العميل لتأكيد الطلب.`;let clear=await db.from('cart_items').delete().eq('user_id',s.user.id);if(clear.error)console.warn('cart clear:',clear.error.message);save([]);location.href='https://wa.me/201159442588?text='+encodeURIComponent(message)}catch(err){console.error('order save:',err);alert('تعذر حفظ الطلب: '+(err.message||'خطأ غير معروف')+'\nلم يتم تحويلك إلى واتساب.');button.disabled=false;button.textContent='حفظ الطلب والمتابعة عبر واتساب'}}}async function account(){let s=await session();if(!s)return location.href='index.html?page=login';let p=await me();location.href=p?.account_type==='admin'?'index.html?page=admin':p?.account_type==='seller'?'index.html?page=seller':'index.html?page=buyer'}
async function buyer(){layout('حسابي');let s=await guard();if(!s)return;let p=await me();if(p?.account_type!=='buyer')return account();document.querySelector('main').innerHTML=`<div class="container"><div class="card"><h2>مرحباً ${esc(p?.full_name||s.user.email)}</h2><div class="grid"><a class="card" href="index.html?page=orders">📦 طلباتي</a><a class="card" href="index.html?page=wishlist">❤️ المفضلة</a><a class="card" href="index.html?page=addresses">📍 عناويني</a><a class="card" href="index.html?page=cart">🛒 السلة</a><button onclick="logout()">🚪 تسجيل الخروج</button></div></div></div>`}
async function seller(){layout('لوحة البائع');let s=await guard();if(!s)return;let p=await me();if(p?.account_type!=='seller')return account();let {data}=await db.from('products').select('id').eq('seller_id',s.user.id);document.querySelector('main').innerHTML=`<div class="container"><div class="grid"><div class="card"><h3>📊 المنتجات</h3><b>${(data||[]).length}</b></div><a class="card" href="index.html?page=seller-products">🛍 المنتجات</a><a class="card" href="index.html?page=add-product">➕ إضافة منتج</a><a class="card" href="index.html?page=seller-orders">📦 الطلبات</a><button onclick="logout()">🚪 تسجيل الخروج</button></div></div>`}
async function admin(){layout('لوحة المدير');let s=await guard();if(!s)return;let p=await me();if(p?.account_type!=='admin')return account();let [{data:users},{data:products},{data:orders},{data:apps}]=await Promise.all([db.from('profiles').select('id'),db.from('products').select('*').order('created_at',{ascending:false}),db.from('orders').select('*').order('created_at',{ascending:false}),db.from('seller_applications').select('*').eq('status','pending')]);document.querySelector('main').innerHTML=`<div class="container"><div class="grid"><div class="card">👥 المستخدمون<br><b>${(users||[]).length}</b></div><div class="card">🛍 المنتجات<br><b>${(products||[]).length}</b></div><div class="card">📦 الطلبات<br><b>${(orders||[]).length}</b></div><div class="card">💰 المبيعات<br><b>${money((orders||[]).reduce((a,x)=>a+Number(x.total_price||0),0))}</b></div></div><div class="grid" style="margin:16px 0"><a class="card" href="index.html?page=admin-orders">📦 إدارة الطلبات</a><a class="card" href="index.html?page=admin-products">🛍 إدارة المنتجات</a><a class="card" href="index.html?page=admin-sellers">🏪 طلبات البائعين</a><a class="card" href="index.html?page=admin-users">👥 المستخدمون</a></div><div class="card"><h2>طلبات البائعين</h2>${(apps||[]).map(x=>`<div style="padding:10px;border-bottom:1px solid #eee"><b>${esc(x.store_name||x.full_name)}</b><p>${esc(x.full_name)} — ${esc(x.phone)}</p><button onclick="reviewSeller(${JSON.stringify(x.id)},'approved')">موافقة</button> <button class="danger" onclick="reviewSeller(${JSON.stringify(x.id)},'rejected')">رفض</button></div>`).join('')||'<p class="muted">لا توجد طلبات معلقة.</p>'}</div><div class="card"><h2>الطلبات</h2>${(orders||[]).map(o=>`<div style="padding:10px;border-bottom:1px solid #eee">#${o.id} — ${money(o.total_price)} <select onchange="setOrderStatus(${JSON.stringify(o.id)},this.value)"><option ${o.status==='pending'?'selected':''}>pending</option><option ${o.status==='confirmed'?'selected':''}>confirmed</option><option ${o.status==='preparing'?'selected':''}>preparing</option><option ${o.status==='shipped'?'selected':''}>shipped</option><option ${o.status==='out_for_delivery'?'selected':''}>out_for_delivery</option><option ${o.status==='delivered'?'selected':''}>delivered</option><option ${o.status==='cancelled'?'selected':''}>cancelled</option></select></div>`).join('')}</div><div class="card"><h2>المنتجات</h2>${(products||[]).map(x=>`<div style="padding:10px;border-bottom:1px solid #eee">${esc(x.name)} — ${money(x.price)} — ${x.stock} <button class="${x.is_active?'danger':'secondary'}" onclick="toggleProduct(${JSON.stringify(x.id)},${!x.is_active})">${x.is_active?"إخفاء المنتج":"إظهار المنتج"}</button></div>`).join('')}</div></div>`}async function adminCheck(){let s=await guard();if(!s)return null;let p=await me();if(p?.account_type!=='admin'){location.href='index.html?page=account';return null}return s}
async function adminOrders(){layout('إدارة الطلبات');if(!await adminCheck())return;let {data,error}=await db.from('orders').select('*').order('created_at',{ascending:false});if(error)return document.querySelector('main').innerHTML='<div class="empty">تعذر تحميل الطلبات: '+esc(error.message)+'</div>';document.querySelector('main').innerHTML='<div class="container"><h1>إدارة الطلبات</h1>'+((data||[]).map(o=>`<div class="card" style="margin-bottom:12px"><b>طلب #${o.id}</b><p>${money(o.total_price)} — ${esc(o.payment_method||'')}</p><p>${esc(JSON.stringify(o.shipping_address||{}))}</p><select onchange="setOrderStatus(${JSON.stringify(o.id)},this.value)">${['pending','confirmed','preparing','shipped','out_for_delivery','delivered','cancelled'].map(x=>`<option value="${x}" ${o.status===x?'selected':''}>${x}</option>`).join('')}</select></div>`).join('')||'<div class="empty">لا توجد طلبات.</div>')+'</div>'}
async function adminProducts(){layout('إدارة المنتجات');if(!await adminCheck())return;let {data,error}=await db.from('products').select('*').order('created_at',{ascending:false});if(error)return document.querySelector('main').innerHTML='<div class="empty">تعذر تحميل المنتجات: '+esc(error.message)+'</div>';document.querySelector('main').innerHTML='<div class="container"><div class="section-title"><h1>إدارة المنتجات</h1><a class="btn hero-btn" href="index.html?page=add-product">＋ إضافة منتج</a></div><p>من هنا يمكنك إضافة منتج أو حذف منتج نهائيًا.</p>'+((data||[]).map(x=>`<div class="card" style="margin-bottom:10px"><b>${esc(x.name)}</b> — ${money(x.price)} — المخزون ${x.stock}<p>البائع: ${esc(x.seller_id||'غير محدد')}</p><p>الحالة: <b>${x.is_active?'ظاهر في المتجر':'مخفي عن المتجر'}</b></p><button type="button" class="${x.is_active?'danger':'secondary'}" onclick="toggleProduct(${JSON.stringify(x.id)},${!x.is_active})">${x.is_active?"إخفاء المنتج":"إظهار المنتج"}</button></div>`).join('')||'<div class="empty">لا توجد منتجات.</div>')+'</div>'}
async function adminSellers(){layout('إدارة البائعين');if(!await adminCheck())return;let {data,error}=await db.from('seller_applications').select('*').order('created_at',{ascending:false});if(error)return document.querySelector('main').innerHTML='<div class="empty">تعذر تحميل طلبات البائعين: '+esc(error.message)+'</div>';document.querySelector('main').innerHTML='<div class="container"><h1>طلبات البائعين</h1>'+((data||[]).map(x=>`<div class="card" style="margin-bottom:10px"><b>${esc(x.store_name||x.full_name)}</b><p>${esc(x.full_name)} — ${esc(x.email)} — ${esc(x.phone)}</p><p>الحالة: ${esc(x.status)}</p>${x.status==='pending'?`<button onclick="reviewSeller(${JSON.stringify(x.id)},'approved')">موافقة</button> <button class="danger" onclick="reviewSeller(${JSON.stringify(x.id)},'rejected')">رفض</button>`:''}</div>`).join('')||'<div class="empty">لا توجد طلبات بائعين.</div>')+'</div>'}
async function adminUsers(){layout('إدارة المستخدمين');if(!await adminCheck())return;let {data,error}=await db.from('profiles').select('*').order('created_at',{ascending:false});if(error)return document.querySelector('main').innerHTML='<div class="empty">تعذر تحميل المستخدمين: '+esc(error.message)+'</div>';document.querySelector('main').innerHTML='<div class="container"><h1>المستخدمون</h1>'+((data||[]).map(x=>`<div class="card" style="margin-bottom:10px"><b>${esc(x.full_name||'بدون اسم')}</b><p>${esc(x.phone||'')} — ${esc(x.account_type)}</p><small>${esc(x.id)}</small></div>`).join('')||'<div class="empty">لا يوجد مستخدمون.</div>')+'</div>'}
async function reviewSeller(id,status){
  try{
    const {data:a,error:ae}=await db.from('seller_applications').select('user_id').eq('id',id).single();
    if(ae||!a)throw ae||new Error('طلب البائع غير موجود');
    const current=await session();if(!current)throw new Error('انتهت الجلسة؛ سجّل الدخول مرة أخرى');
    const {error:ue}=await db.from('seller_applications').update({status,reviewed_by:current.user.id,reviewed_at:new Date().toISOString()}).eq('id',id);
    if(ue)throw ue;
    if(status==='approved'){
      const {error:pe}=await db.from('profiles').update({account_type:'seller'}).eq('id',a.user_id);
      if(pe)throw new Error('تم تحديث الطلب لكن تعذر تفعيل حساب البائع: '+pe.message);
    }
    toast('تم تحديث طلب البائع');
    if(new URLSearchParams(location.search).get('page')==='admin-sellers')await adminSellers();else await admin();
  }catch(err){console.error('review seller:',err);toast('تعذر تحديث طلب البائع: '+(err.message||'خطأ غير معروف'))}
}
async function setOrderStatus(id,status){
  const {error}=await db.from('orders').update({status}).eq('id',id);
  if(error){console.error('order status:',error);return toast('تعذر تحديث حالة الطلب: '+error.message)}
  toast('تم تحديث حالة الطلب');
  if(new URLSearchParams(location.search).get('page')==='admin-orders')await adminOrders();else await admin();
}
async function toggleProduct(id,v){
  const action=v?'إظهار':'إخفاء';
  if(!confirm(`هل تريد ${action} هذا المنتج؟`))return;
  const button=[...document.querySelectorAll('button')].find(b=>(b.getAttribute('onclick')||'').includes('toggleProduct')&&(b.getAttribute('onclick')||'').includes(String(id)));
  if(button){button.disabled=true;button.textContent='جارٍ التحديث...'}
  try{
    const {data,error}=await db.from('products').update({is_active:!!v}).eq('id',id).select('id,is_active').maybeSingle();
    if(error)throw error;
    if(!data)throw new Error('لم يتغير المنتج. تحقق من صلاحيات Supabase (RLS).');
    toast(v?'تم إظهار المنتج':'تم إخفاء المنتج');
    if(new URLSearchParams(location.search).get('page')==='admin')await admin();else await adminProducts();
  }catch(err){
    console.error('toggle product:',err);toast('تعذر تحديث المنتج: '+(err.message||'خطأ غير معروف'));
    if(button){button.disabled=false;button.textContent=v?'إظهار المنتج':'إخفاء المنتج'}
  }
}
window.toggleProduct=toggleProduct;

async function orders(){layout('طلباتي');let s=await guard();if(!s)return;let {data}=await db.from('orders').select('id,total_price,status,created_at').eq('user_id',s.user.id).order('created_at',{ascending:false});document.querySelector('main').innerHTML='<div class="container">'+((data||[]).map(o=>`<a class="card" style="display:block;margin-bottom:12px" href="index.html?page=order&id=${o.id}"><b>طلب #${o.id}</b><p>${money(o.total_price)}</p><span class="badge">${esc(o.status)}</span></a>`).join('')||'<div class="empty">لا توجد طلبات.</div>')+'</div>'}
async function order(){layout('تتبع الطلب');let s=await guard();if(!s)return;let {data:o}=await db.from('orders').select('*,shipping_methods(name)').eq('id',Q.get('id')).eq('user_id',s.user.id).single();if(!o)return document.querySelector('main').innerHTML='<div class="empty">الطلب غير موجود.</div>';let {data:items}=await db.from('order_items').select('quantity,price,products(name)').eq('order_id',o.id);let st=['pending','confirmed','preparing','shipped','out_for_delivery','delivered'],idx=Math.max(0,st.indexOf(o.status));document.querySelector('main').innerHTML=`<div class="container"><div class="card"><h2>طلب #${o.id}</h2><p>الإجمالي: ${money(o.total_price)}</p>${(items||[]).map(x=>`<p>${esc(x.products?.name)} × ${x.quantity} — ${money(x.price*x.quantity)}</p>`).join('')}</div><div class="card"><h2>تتبع الطلب</h2><div class="timeline">${st.map((x,i)=>`<div class="${i<=idx?'done':''}">${i<=idx?'✅':'⬜'} ${x}</div>`).join('')}</div></div></div>`}
async function wishlist(){layout('المفضلة');let s=await guard();if(!s)return;let {data}=await db.from('wishlist').select('id,products(id,name,price)').eq('user_id',s.user.id);document.querySelector('main').innerHTML='<div class="container grid">'+((data||[]).map(x=>`<div class="card"><h3>${esc(x.products.name)}</h3><p class="price">${money(x.products.price)}</p><a class="btn" href="index.html?page=product&id=${x.products.id}">عرض</a><button class="danger" onclick="delWish(${JSON.stringify(x.id)})">حذف</button></div>`).join('')||'<div class="empty">لا توجد منتجات مفضلة.</div>')+'</div>'}async function delWish(id){
  const {error}=await db.from('wishlist').delete().eq('id',id);
  if(error){console.error('delete wishlist:',error);return toast('تعذر حذف المنتج من المفضلة: '+error.message)}
  toast('تم الحذف من المفضلة');await wishlist();
}
async function addresses(){layout('عناويني');let s=await guard();if(!s)return;document.querySelector('main').innerHTML='<div class="container"><form id="f" class="card"><h2>إضافة عنوان</h2><input id="n" placeholder="الاسم" required><input id="ph" placeholder="الهاتف" required><input id="c" placeholder="المحافظة/المدينة" required><textarea id="a" placeholder="العنوان" required></textarea><button>حفظ</button></form><div id="list"></div></div>';async function load(){let {data}=await db.from('addresses').select('*').eq('user_id',s.user.id);$('list').innerHTML=(data||[]).map(x=>`<div class="card" style="margin-top:12px"><b>${esc(x.full_name)}</b><p>${esc(x.phone)} — ${esc(x.city)}</p><p>${esc(x.address)}</p><button class="danger" onclick="delAddr(${JSON.stringify(x.id)})">حذف</button></div>`).join('')}window.delAddr=async id=>{
  const {error}=await db.from('addresses').delete().eq('id',id);
  if(error){console.error('delete address:',error);return toast('تعذر حذف العنوان: '+error.message)}
  toast('تم حذف العنوان');await load();
};
$('f').onsubmit=async e=>{
  e.preventDefault();const button=e.target.querySelector('button');button.disabled=true;button.textContent='جارٍ الحفظ...';
  try{
    const {error}=await db.from('addresses').insert({user_id:s.user.id,full_name:$('n').value.trim(),phone:$('ph').value.trim(),city:$('c').value.trim(),address:$('a').value.trim()});
    if(error)throw error;
    e.target.reset();toast('تم حفظ العنوان');await load();
  }catch(err){console.error('save address:',err);toast('تعذر حفظ العنوان: '+err.message)}
  finally{button.disabled=false;button.textContent='حفظ'}
};load()}
async function addProduct(){layout('إضافة منتج');let s=await guard();if(!s)return;let p=await me();if(p?.account_type!=='seller'&&p?.account_type!=='admin')return account();document.querySelector('main').innerHTML='<div class="container"><div class="section-title"><h1>إضافة منتج جديد</h1><a class="btn secondary" href="'+(p.account_type==='admin'?'index.html?page=admin-products':'index.html?page=seller-products')+'">رجوع</a></div><form id="f" class="card"><input id="n" placeholder="اسم المنتج" required><textarea id="d" placeholder="الوصف"></textarea><div class="row"><input id="pr" type="number" min="0.01" step="0.01" placeholder="السعر" required><input id="st" type="number" min="0" step="1" placeholder="الكمية" required></div><input id="cat" placeholder="القسم"><input id="img" type="file" accept="image/*"><button type="submit">＋ إضافة ونشر المنتج</button></form></div>';$('f').onsubmit=async e=>{e.preventDefault();let url=null,f=$('img').files[0],button=$('f').querySelector('button');if(Number($('pr').value)<=0||Number($('st').value)<0)return alert('أدخل سعرًا وكمية صحيحين.');button.disabled=true;button.textContent='جارٍ إضافة المنتج...';try{if(f){let path=s.user.id+'/'+Date.now()+'-'+f.name.replace(/[^a-zA-Z0-9._-]/g,'_'),u=await db.storage.from('products').upload(path,f);if(u.error)throw u.error;url=db.storage.from('products').getPublicUrl(path).data.publicUrl}let {data:created,error}=await db.from('products').insert({name:$('n').value.trim(),description:$('d').value.trim(),price:Number($('pr').value),stock:Number($('st').value),category:$('cat').value.trim(),image_url:url,seller_id:s.user.id,is_active:true}).select('id').single();if(error)throw error;if(!created?.id)throw new Error('لم يتم تأكيد إضافة المنتج من قاعدة البيانات');toast('تمت إضافة المنتج بنجاح');location.href=p.account_type==='admin'?'index.html?page=admin-products':'index.html?page=seller-products'}catch(err){alert('تعذر إضافة المنتج: '+(err.message||'خطأ غير معروف'));button.disabled=false;button.textContent='＋ إضافة ونشر المنتج'}}}
async function sellerProducts(){layout('منتجاتي');let s=await guard();if(!s)return;let {data}=await db.from('products').select('*').eq('seller_id',s.user.id);document.querySelector('main').innerHTML='<div class="container"><a class="btn" href="index.html?page=add-product">+ إضافة منتج</a><div class="grid" style="margin-top:18px">'+((data||[]).map(x=>`<div class="card"><h3>${esc(x.name)}</h3><p class="price">${money(x.price)}</p><p>المخزون: ${x.stock}</p><button class="danger" onclick="delProd(${JSON.stringify(x.id)})">حذف</button></div>`).join('')||'<div class="empty">لا توجد منتجات.</div>')+'</div></div>'}async function delProd(id){
  if(!confirm('حذف المنتج نهائيًا؟'))return;
  const {data,error}=await db.from('products').delete().eq('id',id).select('id').maybeSingle();
  if(error){toast('تعذر حذف المنتج: '+error.message);return}
  if(!data){toast('لم يتم حذف المنتج. تحقق من صلاحيات Supabase.');return}
  toast('تم حذف المنتج بنجاح');
  await sellerProducts();
}
window.delProd=delProd;

async function sellerOrders(){layout('طلبات البائع');let s=await guard();if(!s)return;let {data}=await db.from('order_items').select('order_id,quantity,price,products!inner(name,seller_id),orders(status,total_price)').eq('products.seller_id',s.user.id);document.querySelector('main').innerHTML='<div class="container">'+((data||[]).map(x=>`<div class="card" style="margin-bottom:12px"><b>طلب #${x.order_id}</b><p>${esc(x.products.name)} × ${x.quantity}</p><span class="badge">${esc(x.orders.status)}</span></div>`).join('')||'<div class="empty">لا توجد طلبات.</div>')+'</div>'}
page().catch(e=>{console.error('Store page error:',e);let main=document.querySelector('main');if(main)main.innerHTML='<div class="container"><div class="card empty">حدث خطأ أثناء تحميل الصفحة. حدّث الصفحة، وإذا استمرت المشكلة راجع إعدادات Supabase.<\/div><\/div>'});

async function loginPage(){if(!document.getElementById('login-page-style')){let st=document.createElement('style');st.id='login-page-style';st.textContent="\n/* ===== 🎨 عدّل الألوان من هنا فقط ===== */\n:root{\n  --page-bg:#a00303;       /* خلفية الصفحة */\n  --box-bg:#967e7e;        /* خلفية الصندوق */\n  --text-color:#222222;    /* لون الكتابة */\n  --muted-color:#666666;  /* النص الصغير */\n  --input-border:#241d1d; /* حدود الخانات */\n  --button-bg:#3f3c3c;    /* لون الزر */\n  --button-text:#8b8585;  /* كتابة الزر */\n  --message-color:#960505;\n}\n\n/* ===== 📐 شكل الصفحة ===== */\n .login-page *{box-sizing:border-box;font-family:Arial,sans-serif}\n.login-page{\n  margin:0;\n  background:var(--page-bg);\n  min-height:100vh;\n  display:grid;\n  place-items:center;\n  color:var(--text-color);\n}\n.login-page .box{\n  width:min(440px,92%);\n  background:var(--box-bg);\n  color:var(--text-color);\n  border-radius:15px;\n  padding:25px;\n  box-shadow:0 5px 25px #0003;\n}\n\n/* ===== 📝 الخانات ===== */\n.login-page input,.login-page select{\n  width:100%;\n  padding:20px;\n  margin:7px 0;\n  border:1px solid var(--input-border);\n  border-radius:8px;\n  background:#555050;\n  color:var(--text-color);\n}\n\n/* ===== 🔘 الزر ===== */\n.login-page button{\n  width:100%;\n  background:var(--button-bg);\n  color:var(--button-text);\n  border:0;\n  padding:20px;\n  border-radius:8px;\n  margin-top:10px;\n  cursor:pointer;\n}\n.login-page button:disabled{opacity:.6;cursor:not-allowed}\n\n/* ===== 🔗 الروابط والرسائل ===== */\n.login-page .link{text-align:center;margin-top:14px}\n.login-page .link a{color:var(--button-bg)}\n.login-page .msg{color:var(--message-color);min-height:20px;line-height:1.7}\n.login-page .small{font-size:13px;color:var(--muted-color);margin-top:6px;line-height:1.7}\n\n/* ===== 🛒 بيانات البائع ===== */\n.login-page .seller{display:none}\n.login-page .seller.show{display:block}\n";document.head.appendChild(st)}document.querySelector('main').innerHTML="<div class=\"login-page\"><div class=\"box\"><h1 id=\"storeTitle\">المحسن ستور</h1><h2 id=\"title\">تسجيل الدخول</h2>\n<div id=\"signupFields\" class=\"seller\">\n<label>نوع الحساب<select id=\"accountType\"><option value=\"buyer\">مشتري</option><option value=\"seller\">بائع</option></select></label>\n<label id=\"nameWrap\" class=\"seller\">اسمك بالكامل<input id=\"fullName\" type=\"text\" placeholder=\"الاسم بالكامل\" autocomplete=\"name\"></label>\n<label id=\"storeWrap\" class=\"seller\">اسم المتجر أو النشاط<input id=\"storeName\" type=\"text\" placeholder=\"اسم المتجر\"></label>\n<label id=\"addressWrap\" class=\"seller\">العنوان / مكان النشاط<input id=\"address\" type=\"text\" placeholder=\"العنوان\"></label>\n</div>\n<input id=\"email\" type=\"email\" placeholder=\"البريد الإلكتروني\" autocomplete=\"email\">\n<input id=\"phone\" type=\"tel\" placeholder=\"رقم الهاتف\" autocomplete=\"tel\" style=\"display:none\">\n<input id=\"password\" type=\"password\" placeholder=\"كلمة المرور\" autocomplete=\"current-password\">\n<button id=\"action\" type=\"button\">دخول</button>\n<div class=\"link\"><a href=\"#\" id=\"toggle\">ليس لديك حساب؟ إنشاء حساب</a></div><p id=\"msg\" class=\"msg\" role=\"alert\"></p>\n<p class=\"small\">بيانات البائع الأساسية (الاسم والبريد والهاتف وبيانات النشاط) تصل إلى المدير للمراجعة. كلمة المرور لا يتم حفظها أو إرسالها للمدير.</p></div>\n<!--\n====================================================\n✏️ التعديل السريع:\n- الألوان: غيّرها في :root أعلى الملف.\n- اسم المتجر: غيّر النص داخل #storeTitle.\n- عنوان الصفحة: غيّر النص داخل #title.\n- لا تعدّل JavaScript بالأسفل إذا لم تكن تريد\n  تغيير طريقة تسجيل الدخول والتسجيل.\n====================================================\n--></div>";
'use strict';
const db=window.supabaseClient;const ADMIN_UID='909bc6ab-d966-49f3-b8e9-3b59d091868c';
const $=id=>document.getElementById(id); let signupMode=false;
function refreshType(){
 const seller=$('accountType').value==='seller';
 $('nameWrap').classList.add('show');
 ['storeWrap','addressWrap'].forEach(id=>$(id).classList.toggle('show',seller));
}
$('accountType').onchange=refreshType;
$('toggle').onclick=e=>{e.preventDefault();signupMode=!signupMode;$('title').textContent=signupMode?'إنشاء حساب':'تسجيل الدخول';$('action').textContent=signupMode?'إنشاء الحساب':'دخول';$('toggle').textContent=signupMode?'لديك حساب؟ تسجيل الدخول':'ليس لديك حساب؟ إنشاء حساب';$('signupFields').classList.toggle('show',signupMode);$('phone').style.display=signupMode?'block':'none';$('msg').textContent='';if(signupMode)refreshType();};
$('action').onclick=async()=>{
 const email=$('email').value.trim(), password=$('password').value, phone=$('phone').value.trim(); $('msg').textContent='';
 if(!email||!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)){ $('msg').textContent='اكتب بريدًا إلكترونيًا صحيحًا.';return;}
 if(signupMode && !phone){$('msg').textContent='اكتب رقم الهاتف.';return;}
 if(signupMode && !/^[0-9+\s()-]{7,20}$/.test(phone)){ $('msg').textContent='اكتب رقم هاتف صحيح.';return;}
 if(password.length<6){$('msg').textContent='كلمة المرور يجب أن تكون 6 أحرف على الأقل.';return;}
 if(signupMode && !$('fullName').value.trim()){$('msg').textContent='اكتب اسمك بالكامل.';return;}
 if(signupMode && $('accountType').value==='seller'){
   if(!$('storeName').value.trim()||!$('address').value.trim()){$('msg').textContent='اكتب الاسم واسم المتجر والعنوان للبائع.';return;}
 }
 $('action').disabled=true;
 try{
  if(signupMode){
   const type=$('accountType').value;
   const {data,error}=await db.auth.signUp({email,password,options:{data:{phone,account_type:type,full_name:$('fullName').value.trim(),store_name:$('storeName').value.trim(),address:$('address').value.trim()}}});
   if(error) throw error;
   if(data.session){ const uid=data.session.user.id; const {data:profile}=await db.from('profiles').select('account_type').eq('id',uid).maybeSingle(); const type=uid===ADMIN_UID?'admin':profile?.account_type; const next=Q.get('next');location.href=next&&next.startsWith('index.html')?next:(type==='seller'?'index.html?page=seller':type==='admin'?'index.html?page=admin':'index.html?page=buyer'); }
   else $('msg').textContent=type==='seller'?'تم إنشاء طلب البائع. بعد تأكيد البريد، سيظهر طلبك للمدير للمراجعة.':'تم إنشاء الحساب. إذا ظهر طلب تأكيد البريد، أكّد بريدك ثم سجّل الدخول.';
  }else{
   const {data,error}=await db.auth.signInWithPassword({email,password}); if(error) throw error; const uid=data.user.id; const {data:profile}=await db.from('profiles').select('account_type').eq('id',uid).maybeSingle(); const type=uid===ADMIN_UID?'admin':profile?.account_type; const next=Q.get('next');location.href=next&&next.startsWith('index.html')?next:(type==='seller'?'index.html?page=seller':type==='admin'?'index.html?page=admin':'index.html?page=buyer');
  }
 }catch(e){$('msg').textContent=e.message||'حدث خطأ غير متوقع. تأكد من إعداد Supabase ومفتاحه.';}
 finally{$('action').disabled=false;}
};

}
