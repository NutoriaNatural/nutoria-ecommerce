// Dedicated, ephemeral browser; static files + intercepted fictional API only.
import assert from "node:assert/strict";
import { createServer } from "node:http";
import { readFile, mkdir } from "node:fs/promises";
import { resolve, extname, sep } from "node:path";
import { pathToFileURL, fileURLToPath } from "node:url";
const {chromium}=await import(pathToFileURL(process.env.NUTORIA_PLAYWRIGHT_MODULE).href);
const root=fileURLToPath(new URL("../",import.meta.url));
const output=process.env.NUTORIA_ADMIN_SCREENSHOTS;if(!output)throw Error("Screenshot output directory required outside deployment");
await mkdir(output,{recursive:true});
const server=createServer(async(req,res)=>{
  try{const path=decodeURIComponent(new URL(req.url,"http://localhost").pathname);const file=resolve(root,'.'+(path.endsWith('/')?path+'index.html':path));if(!file.startsWith(root.endsWith(sep)?root:root+sep))throw Error("Invalid path");const bytes=await readFile(file);res.setHeader("Content-Type",({'.html':'text/html','.mjs':'text/javascript','.css':'text/css','.woff2':'font/woff2','.png':'image/png'})[extname(file)]||'application/octet-stream');res.end(bytes);}catch{res.writeHead(404);res.end();}
});
await new Promise(resolve=>server.listen(0,"127.0.0.1",resolve));
const origin=`http://127.0.0.1:${server.address().port}`;
const browser=await chromium.launch({executablePath:process.env.NUTORIA_CHROME_PATH,headless:true});
const fixture=i=>({id:`00000000-0000-4000-8000-${String(i).padStart(12,'0')}`,reference:`DEMO-${i}`,fulfillment_status:i%2?'preparing':'ready_to_prepare',payment_status:'approved',customer_name:`Cliente ficticio ${i}`,document_number:`DOC-${i}`,customer_phone:`TEL-${i}`,customer_email:`ficticio${i}@example.invalid`,shipping_address:'Dirección ficticia',shipping_address_detail:'Complemento ficticio',shipping_region:'Antioquia',shipping_city:'Envigado',created_at:'2026-12-07T12:00:00Z',fulfillment_notes:'NOTA PRIVADA NO COPIAR',subtotal_in_cents:2000000,shipping_in_cents:1600000,total_in_cents:3600000,items:[{product_name:'Producto ficticio',presentation:'250 g',quantity:1,line_total_in_cents:2000000}],history:[],notifications:[]});
const fixtures=Array.from({length:65},(_,i)=>fixture(65-i));
try{
  for(const width of [360,390,1280]){
    const context=await browser.newContext({viewport:{width,height:960},permissions:['clipboard-read','clipboard-write']});
    const page=await context.newPage();const requests=[],errors=[];let slow=false;
    page.on('pageerror',e=>errors.push(e.message));
    await page.route('**/*',async route=>{
      const url=new URL(route.request().url());if(url.origin!==origin)return route.abort();
      if(!url.pathname.startsWith('/api/'))return route.continue();
      assert.equal(route.request().method(),'GET','No writes permitted during browser test');
      let body;
      if(url.pathname==='/api/admin/session')body={authenticated:true,configured:true};
      else if(url.pathname==='/api/admin/orders'){
        requests.push(url);const q=url.searchParams.get('q')||'',status=url.searchParams.get('status');
        let orders=fixtures.filter(o=>(!status||o.fulfillment_status===status)&&[o.customer_name,o.document_number,o.customer_phone,o.customer_email,o.reference].some(v=>v.toLowerCase().includes(q.toLowerCase())));
        const size=Number(url.searchParams.get('pageSize')),total=orders.length,pages=Math.max(1,Math.ceil(total/size)),current=Math.min(pages,Number(url.searchParams.get('page')));
        body={orders:orders.slice((current-1)*size,current*size),total,pages,page:current,pageSize:size};
        if(slow&&q==='Cliente')await new Promise(r=>setTimeout(r,650));
      }else if(url.pathname==='/api/admin/order')body={order:fixtures.find(o=>o.id===url.searchParams.get('id'))};
      else throw Error('Unexpected API');
      return route.fulfill({status:200,contentType:'application/json',body:JSON.stringify(body)});
    });
    await page.goto(origin+'/admin/');await page.locator('.order-card').first().waitFor();
    assert.equal(await page.locator('.order-card').count(),20);assert.match(await page.locator('#orders-message').innerText(),/65 resultados/);
    await page.locator('#next-page').click();await page.waitForFunction(()=>document.querySelector('#page-summary').textContent==='Página 2 de 4');
    assert.match(await page.locator('.order-card').first().innerText(),/DEMO-45/);
    const initialCount=requests.length;await page.locator('#order-search').fill('DOC-');await page.locator('#order-search').fill('DOC-1');await page.locator('#order-search').fill('DOC-11');
    await page.waitForFunction(()=>document.querySelector('#orders-message').textContent.startsWith('1 resultado'));
    assert.equal(requests.length,initialCount+1);assert.equal(requests.at(-1).searchParams.get('page'),'1');assert.match(await page.locator('.order-card').innerText(),/DEMO-11/);
    await page.locator('#status-filter').selectOption('ready_to_prepare');await page.waitForFunction(()=>document.querySelector('#orders-message').textContent.startsWith('0 resultados'));
    await page.locator('#clear-filters').click();await page.waitForFunction(()=>document.querySelector('#orders-message').textContent.startsWith('65 resultados'));
    await page.locator('#page-size').selectOption('50');await page.waitForFunction(()=>document.querySelectorAll('.order-card').length===50);
    await page.locator('#page-size').selectOption('100');await page.waitForFunction(()=>document.querySelectorAll('.order-card').length===65);
    await page.locator('#page-size').selectOption('20');await page.waitForFunction(()=>document.querySelectorAll('.order-card').length===20);
    await page.getByRole('button',{name:'Abrir calendario Desde'}).click();
    const calendar=page.locator('#calendar-from');
    const currentBogota=new Intl.DateTimeFormat('en-CA',{timeZone:'America/Bogota',year:'numeric',month:'2-digit',day:'2-digit'}).format(new Date());
    assert.equal(await calendar.getByLabel('Año',{exact:true}).inputValue(),currentBogota.slice(0,4));assert.equal(Number(await calendar.getByLabel('Mes',{exact:true}).inputValue()),Number(currentBogota.slice(5,7))-1);
    await calendar.getByLabel('Año',{exact:true}).selectOption('2024');await calendar.getByLabel('Mes',{exact:true}).selectOption('1');
    assert.equal(await calendar.locator('.calendar-grid button').count(),29);
    await calendar.getByRole('button',{name:'Mes anterior',exact:true}).click();assert.equal(await calendar.locator('.calendar-grid button').count(),31);
    await calendar.getByRole('button',{name:'Mes siguiente',exact:true}).click();assert.equal(await calendar.locator('.calendar-grid button').count(),29);
    await calendar.getByRole('button',{name:'29/02/2024',exact:true}).click();assert.equal(await page.locator('#date-from').inputValue(),'29/02/2024');
    await page.locator('#date-to').fill('28/02/2024');await page.locator('#date-to').press('Tab');await page.waitForFunction(()=>document.querySelector('#orders-message').textContent.includes('posterior'));
    await page.locator('#clear-filters').click();await page.waitForFunction(()=>document.querySelector('#orders-message').textContent.startsWith('65 resultados'));
    await page.locator('.order-card').first().click();await page.getByRole('button',{name:'Copiar datos de envío'}).waitFor();
    await page.getByRole('button',{name:'Copiar datos de envío'}).click();await page.waitForFunction(()=>document.querySelector('.copy-message').textContent==='Datos de envío copiados');
    const clipboard=await page.evaluate(()=>navigator.clipboard.readText());assert.equal(clipboard.split('\n').length,8);assert.doesNotMatch(clipboard,/NOTA PRIVADA|Pago|Wompi/);
    const overflows=await page.evaluate(()=>({document:document.documentElement.scrollWidth>innerWidth,elements:[...document.querySelectorAll('.toolbar input,.toolbar select,.filter-actions button,.page-navigation button,.copy-shipping')].filter(e=>e.getBoundingClientRect().right>innerWidth||e.getBoundingClientRect().left<0).map(e=>e.id||e.textContent)}));
    assert.deepEqual(overflows,{document:false,elements:[]});
    await page.evaluate(()=>scrollTo(0,0));await page.screenshot({path:resolve(output,`panel-${width}.png`),fullPage:true});
    await page.getByRole('button',{name:'Abrir calendario Hasta'}).click();const popupBox=await page.locator('#calendar-to').boundingBox();assert.ok(popupBox.x>=0&&popupBox.x+popupBox.width<=width);
    await page.screenshot({path:resolve(output,`calendario-${width}.png`),fullPage:true});
    await page.keyboard.press('Escape');
    slow=true;await page.locator('#order-search').fill('Cliente');await page.waitForRequest(r=>new URL(r.url()).searchParams.get('q')==='Cliente');await page.locator('#order-search').fill('DOC-2');
    await page.waitForFunction(()=>document.querySelector('#orders-message').textContent.startsWith('11 resultados'));
    await page.waitForTimeout(700);assert.match(await page.locator('#orders-message').innerText(),/^11 resultados/);
    assert.deepEqual(errors,[]);console.log(JSON.stringify({width,passed:['pagination','debounce','combined_filters','clear','50_and_100','leap_calendar','invalid_range','clipboard_eight_fields','no_overflow','stale_response_guard'],writes:0}));
    await context.close();
  }
}finally{await browser.close();await new Promise(resolve=>server.close(resolve));}
