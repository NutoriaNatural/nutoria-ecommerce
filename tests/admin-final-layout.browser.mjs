// Visual-only checks. No database access; all API responses are fictional GET fixtures.
import assert from "node:assert/strict";
import { createServer } from "node:http";
import { readFile, mkdir } from "node:fs/promises";
import { resolve, extname, sep } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
const {chromium}=await import(pathToFileURL(process.env.NUTORIA_PLAYWRIGHT_MODULE).href);
const root=fileURLToPath(new URL("../",import.meta.url)),output=process.env.NUTORIA_ADMIN_SCREENSHOTS;
if(!output)throw Error("External screenshot directory required");await mkdir(output,{recursive:true});
const server=createServer(async(req,res)=>{try{const path=decodeURIComponent(new URL(req.url,"http://localhost").pathname);const file=resolve(root,'.'+(path.endsWith('/')?path+'index.html':path));if(!file.startsWith(root.endsWith(sep)?root:root+sep))throw Error();const body=await readFile(file);res.setHeader('Content-Type',({'.html':'text/html','.mjs':'text/javascript','.css':'text/css','.png':'image/png','.woff2':'font/woff2'})[extname(file)]||'application/octet-stream');res.end(body);}catch{res.writeHead(404);res.end();}});
await new Promise(r=>server.listen(0,'127.0.0.1',r));const origin=`http://127.0.0.1:${server.address().port}`;
const browser=await chromium.launch({executablePath:process.env.NUTORIA_CHROME_PATH,headless:true});
const order={id:'00000000-0000-4000-8000-000000000001',reference:'DEMO-VISUAL-01',customer_name:'Cliente ficticio',customer_email:'demo@example.invalid',customer_phone:'Teléfono ficticio',document_number:'Documento ficticio',shipping_address:'Dirección ficticia',shipping_region:'Antioquia',shipping_city:'Envigado',fulfillment_status:'ready_to_prepare',payment_status:'approved',created_at:'2026-12-07T12:00:00Z',subtotal_in_cents:2000000,shipping_in_cents:1600000,total_in_cents:3600000,items:[{product_name:'Producto ficticio',presentation:'250 g',quantity:1,line_total_in_cents:2000000}],history:[],notifications:[]};
try{
  for(const width of [360,390,1280]){
    const context=await browser.newContext({viewport:{width,height:1000}}),page=await context.newPage(),errors=[];
    page.on('pageerror',e=>errors.push(e.message));
    await page.route('**/*',async route=>{
      const url=new URL(route.request().url());if(url.origin!==origin)return route.abort();if(!url.pathname.startsWith('/api/'))return route.continue();
      assert.equal(route.request().method(),'GET');
      const orders=Array.from({length:4},(_,i)=>({...order,id:`00000000-0000-4000-8000-${String(i+1).padStart(12,'0')}`,reference:`DEMO-VISUAL-0${i+1}`}));
      const body=url.pathname==='/api/admin/session'?{authenticated:true,configured:true}:url.pathname==='/api/admin/orders'?{orders,total:4,page:1,pages:1,pageSize:20}:{order};
      await route.fulfill({status:200,contentType:'application/json',body:JSON.stringify(body)});
    });
    await page.goto(origin+'/admin/');await page.locator('.order-card').first().waitFor();await page.locator('.order-card').first().click();await page.locator('.copy-shipping').waitFor();
    await page.evaluate(()=>scrollTo(0,0));
    const layout=await page.evaluate(()=>{
      const box=selector=>{const b=document.querySelector(selector).getBoundingClientRect();return{x:b.x,y:b.y,width:b.width,height:b.height,right:b.right,bottom:b.bottom};};
      return{state:box('#status-filter'),search:box('#order-search'),clear:box('#clear-filters'),refresh:box('#refresh'),counter:box('#orders-message'),size:box('.page-size-label'),list:box('#orders-list'),nav:box('.orders-pagination'),column:box('.orders-column'),detail:box('#order-detail'),colors:['#clear-filters','#refresh'].map(s=>getComputedStyle(document.querySelector(s)).backgroundColor),fonts:['#clear-filters','#refresh'].map(s=>getComputedStyle(document.querySelector(s)).fontSize),radii:['#clear-filters','#refresh'].map(s=>getComputedStyle(document.querySelector(s)).borderRadius),overflow:document.documentElement.scrollWidth>innerWidth};
    });
    assert.equal(layout.overflow,false);assert.equal(layout.clear.height,width<900?44:40);assert.equal(layout.refresh.height,width<900?44:40);
    if(width<900){assert.ok(Math.abs(layout.state.width-layout.search.width)<1);assert.ok(Math.abs(layout.clear.width-layout.refresh.width)<1);}else{assert.ok(layout.detail.x>=layout.column.right);assert.ok(Math.abs(layout.state.y-layout.search.y)<3);}
    assert.ok(Math.abs((layout.counter.y+layout.counter.height/2)-(layout.size.y+layout.size.height/2))<1);assert.ok(layout.nav.y>=layout.list.bottom);
    assert.deepEqual(layout.colors,['rgb(255, 255, 255)','rgb(216, 168, 78)']);assert.deepEqual(layout.fonts,['15px','15px']);assert.deepEqual(layout.radii,['12px','12px']);
    assert.equal(await page.locator('.filter-actions svg').count(),2);
    await page.screenshot({path:resolve(output,`panel-${width}.png`),fullPage:true});
    for(const name of ['from','to']){
      const input=page.locator(`#date-${name}`),toggle=page.locator(`#date-${name} + button`);const ib=await input.boundingBox(),tb=await toggle.boundingBox();assert.ok(tb.x>=ib.x&&tb.x+tb.width<=ib.x+ib.width&&tb.y>=ib.y&&tb.y+tb.height<=ib.y+ib.height);
      await input.click({position:{x:12,y:15}});await page.locator(`#calendar-${name}`).waitFor({state:'visible'});const popup=await page.locator(`#calendar-${name}`).boundingBox();assert.ok(popup.x>=0&&popup.x+popup.width<=width);
      await page.evaluate(()=>scrollTo(0,0));await page.screenshot({path:resolve(output,`calendario-${name}-${width}.png`),fullPage:true});await page.keyboard.press('Escape');
    }
    assert.deepEqual(errors,[]);console.log(JSON.stringify({width,buttonHeight:layout.clear.height,visualChecks:'passed',apiWrites:0}));await context.close();
  }
}finally{await browser.close();await new Promise(r=>server.close(r));}
