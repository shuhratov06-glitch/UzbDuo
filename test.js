const {spawn}=require('child_process'), fs=require('fs'), path=require('path'), crypto=require('crypto'), assert=require('assert');
const TOKEN='123456:abcdefghijklmnopqrstuvwxyz', ADMIN=8675023286, USER=111111, DB='/tmp/uzb-test-'+Date.now(), URL_='http://127.0.0.1:3456';
const start=()=>new Promise(ok=>{const p=spawn('node',['-r',path.join(__dirname,'mock.js'),path.join(__dirname,'..','server.js')],{env:{...process.env,BOT_TOKEN:TOKEN,PORT:'3456',SUPABASE_URL:'https://sb.test',SUPABASE_SERVICE_ROLE_KEY:'k',TELEGRAM_WEBHOOK_SECRET:'sec',MINI_APP_URL:'https://app.test/',MOCK_DB:DB}});p.stdout.on('data',d=>String(d).includes('ishga')&&ok(p));p.stderr.on('data',d=>process.stderr.write(d));});
const sign=id=>{const p={auth_date:String(Math.floor(Date.now()/1000)),user:JSON.stringify({id,first_name:'T'+id})};const k=crypto.createHmac('sha256','WebAppData').update(TOKEN).digest();p.hash=crypto.createHmac('sha256',k).update(Object.entries(p).map(([a,b])=>a+'='+b).sort().join('\n')).digest('hex');return String(new URLSearchParams(p));};
const post=(u,body,h={})=>fetch(URL_+u,{method:'POST',headers:{'Content-Type':'application/json',...h},body:JSON.stringify(body)});
const api=async(id,action,payload={})=>{const r=await post('/api',{action,payload,initData:sign(id)});return {status:r.status,...await r.json()};};
const sent=()=>fs.existsSync(DB+'.tg')?fs.readFileSync(DB+'.tg','utf8'):'';
let n=0; const bot=async(id,text,extra={})=>{const before=sent().length;const r=await post('/telegram-webhook',{update_id:++n,message:{chat:{id,type:'private'},from:{id,first_name:'B'},text,...extra}},{'x-telegram-bot-api-secret-token':'sec'});assert.equal(r.status,200);return sent().slice(before);};
const ok=m=>console.log('PASS',m);
(async()=>{
  let p=await start();
  try{
    assert.match(await bot(USER,'/start'),/Assalomu/); ok('/start');
    for(const [t,re] of [['🛍 Mahsulot topish',/web_app/],['📱 Mini App’ni ochish',/web_app/],['📦 Buyurtmalarim',/yo‘q/],['❓ FAQ',/FAQ/],['🏢 Biz haqimizda',/UzbDuo/],['💬 Support',/yozing/]]){assert.match(await bot(USER,t),re);ok('menyu: '+t);}
    assert.match(await bot(USER,'Salom admin'),/Reply/); assert.match(await bot(ADMIN,'Javob',{reply_to_message:{from:{is_bot:true},text:'Mijoz Telegram ID: '+USER}}),/support javobi/); ok('support: bot -> admin Reply');
    await api(222222,'session'); assert.equal((await api(ADMIN,'chat',{id:'222222',text:'Salom'})).status,200); ok('admin manzilsiz mijozga yozadi (Mijoz topilmadi tuzatildi)');
    let s=await api(USER,'chat',{text:'Mini appdan'}); assert.equal(s.shop.chats[USER].length,3); assert.deepEqual(Object.keys(s.shop.chats),[String(USER)]); ok('support sinxron, faqat o‘z chati');
    assert.match(await bot(USER,'https://mobile.yangkeduo.com/goods.html?goods_id=1'),/product=/); ok('Pinduoduo havolasi');
    for(const u of ['/?product=x','/health'])assert.equal((await fetch(URL_+u)).status,200); ok('?product= sahifasi ochiladi');
    assert.equal((await post('/api',{action:'session',initData:sign(USER).replace(/hash=\w/,'hash=z')})).status,401); ok('soxta initData rad etildi');
    assert.equal((await api(USER,'session')).role,'customer'); assert.equal((await api(ADMIN,'session')).role,'admin');
    for(const a of ['faq','settings','banners','cargos','cards'])assert.equal((await api(USER,a,{list:[]})).status,403); ok('admin/mijoz huquqlari');
    await api(ADMIN,'settings',{aboutTitle:'Yangi',aboutText:'Matn2'}); assert.match(await bot(USER,'/about'),/Yangi.*Matn2/);
    await api(ADMIN,'faq',{list:[{q:'S1',a:'J1'}]}); assert.match(await bot(USER,'/faq'),/S1/); await api(ADMIN,'faq',{list:[]}); assert.doesNotMatch(await bot(USER,'/faq'),/S1/); ok('Biz haqimizda va FAQ tahriri botda ko‘rinadi');
    await api(ADMIN,'cargos',{list:[{company:'C',zip:'100000'}]});
    await api(USER,'address',{data:{first:'Ali',address:'Toshkent',phone:'+998901234567',zip:'100000'}});
    const rid=(await api(USER,'request',{url:'https://mobile.yangkeduo.com/g',qty:1})).shop.requests[0].id;
    await api(ADMIN,'resolve',{id:rid,name:'Tovar',price:100,ship:10,found:'https://mobile.yangkeduo.com/g'});
    const id=(await api(USER,'create',{requestId:'request-0001',payment:'card',items:[{rid}]})).id; assert.ok(id); ok('buyurtma yaratildi');
    await api(ADMIN,'update',{id,paid:true}); await api(ADMIN,'update',{id,status:2}); await api(ADMIN,'update',{id,track:'TR1'}); await api(ADMIN,'update',{id,status:3});
    assert.equal((await api(USER,'session')).orders[0].status,3); assert.match(await bot(USER,'/orders'),/Xitoy kuryeriga/); ok('holat yangilandi (bot + Mini App)');
    const addr=phone=>api(USER,'address',{data:{first:'Ali',address:'Toshkent',zip:'100000',phone}});
    const src=f=>fs.readFileSync(path.join(__dirname,'..',f),'utf8').match(/const cleanPhone[\s\S]*?\n  return true;\n};/)[0];
    assert.equal(src('server.js'),src('index.html')); ok('telefon qoidasi frontend va backendda bir xil');
    for(const v of ['998901234567','+998901234567','901234567','998123456','8613812345678','+86 138-1234-5678','79161234567','+14155552671']){const r=await addr(v);assert.equal(r.status,200,v);assert.equal(r.shop.addresses[0].phone,v.replace(/[ -]/g,''));} ok('to‘g‘ri raqamlar qabul qilindi');
    for(const v of ['','12345','99890123456','+9989012345678','8613812345','1234567890123456','90abc4567','++998901234567','000000000']){assert.equal((await addr(v)).status,400,v);} ok('noto‘g‘ri raqamlar rad etildi');
    p.kill(); await new Promise(r=>p.on('exit',r)); p=await start(); assert.equal((await api(USER,'session')).orders.length,1); ok('qayta ishga tushganda ma’lumot saqlandi');
  } finally { p.kill(); }
})().catch(e=>{console.error('FAIL',e.message);process.exit(1);});
