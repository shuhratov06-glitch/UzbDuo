// Telegram va Supabase taqlidi (real tarmoqqa chiqmaydi).
const fs=require('fs'), real=global.fetch, F=process.env.MOCK_DB;
global.fetch=async(url,o={})=>{
  url=String(url);
  if(url.startsWith('https://api.telegram.org')){ fs.appendFileSync(F+'.tg',(o.body||'')+'\n'); return new Response('{"ok":true}'); }
  if(url.startsWith('https://sb.test')){
    if(o.method==='POST'){ fs.writeFileSync(F,JSON.stringify([{data:JSON.parse(o.body).data}])); return new Response(null,{status:201}); }
    return new Response(fs.existsSync(F)?fs.readFileSync(F):'[]');
  }
  return real(url,o);
};
