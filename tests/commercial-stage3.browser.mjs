// Stage 3 UI only, isolated browser with intercepted fictional API responses.
import assert from "node:assert/strict";
import { createServer } from "node:http";
import { readFile, mkdir } from "node:fs/promises";
import { resolve, extname, sep } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { salesReport, customerGroups } from "../lib/commercial-metrics.mjs";
import { ordersWorkbook, remissionPdf, remissionPrintHtml } from "../lib/commercial-documents.mjs";
const {chromium}=await import(pathToFileURL(process.env.NUTORIA_PLAYWRIGHT_MODULE).href),root=fileURLToPath(new URL("../",import.meta.url)),output=process.env.NUTORIA_STAGE3_OUTPUT;
if(!output)throw Error("External output required");await mkdir(output,{recursive:true});
const now=new Date(),created=now.toISOString();
const orders=Array.from({length:26},(_,i)=>({id:`00000000-0000-4000-8000-${String(i+1).padStart(12,"0")}`,reference:`DEMO-VISUAL-${i+1}`,customer_name:`Cliente ficticio ${i+1}`,document_number:`DEMO${i+1}`,customer_email:`cliente${i+1}@example.invalid`,customer_phone:`300${String(i+1).padStart(7,"0")}`,shipping_address:"Dirección ficticia para revisar textos largos sin recortes",shipping_address_detail:"Complemento de ejemplo",shipping_region:"Antioquia",shipping_city:"Envigado",payment_status:"approved",fulfillment_status:"ready_to_prepare",order_status:"confirmed",subtotal_in_cents:2000000,shipping_in_cents:1600000,total_in_cents:3600000,created_at:created,paid_at:created,items:[{product_name:"Producto ficticio",presentation:"250 g",quantity:1,unit_price_in_cents:2000000,line_total_in_cents:2000000}],history:[],notifications:[],remission:{number:1,issued_at:created}}));
const items=orders.flatMap((o,i)=>o.items.map(row=>({...row,id:i+1,order_id:o.id,product_id:"DEMO"}))),groups=customerGroups(orders,items);
orders[25].reference='DEMO-NUTORIA-1789791635154-f0183864';
const xlsx=await ordersWorkbook({orders,items}),pdf=await remissionPdf(orders[0]);
const server=createServer(async(req,res)=>{try{const path=decodeURIComponent(new URL(req.url,"http://localhost").pathname),file=resolve(root,'.'+(path.endsWith('/')?path+'index.html':path));if(!file.startsWith(root.endsWith(sep)?root:root+sep))throw Error();const bytes=await readFile(file);res.setHeader('Content-Type',({'.html':'text/html','.css':'text/css','.mjs':'text/javascript','.png':'image/png','.woff2':'font/woff2'})[extname(file)]||'application/octet-stream');res.end(bytes);}catch{res.writeHead(404);res.end();}});
await new Promise(r=>server.listen(0,'127.0.0.1',r));const origin=`http://127.0.0.1:${server.address().port}`;
const browser=await chromium.launch({headless:true,executablePath:process.env.NUTORIA_CHROME_PATH});
try{
  for(const width of [360,390,1280]){
    const context=await browser.newContext({viewport:{width,height:1000},acceptDownloads:true}),page=await context.newPage(),errors=[],calls=[];
    page.on('pageerror',error=>errors.push(error.message));
    await context.route('**/*',async route=>{
      const request=route.request(),url=new URL(request.url());if(url.origin!==origin)return route.abort();if(!url.pathname.startsWith('/api/'))return route.continue();
      calls.push({url,method:request.method()});let body;
      if(url.pathname==='/api/admin/session')body={authenticated:true,configured:true};
      else if(url.pathname==='/api/admin/orders')body={orders:orders.slice(0,20),total:orders.length,pages:2,page:1,pageSize:20};
      else if(url.pathname==='/api/admin/order')body={order:orders.find(o=>o.id===url.searchParams.get('id'))};
      else if(url.pathname==='/api/admin/commercial'){
        const report=url.searchParams.get('report');
        if(report==='sales')body=salesReport(orders,items,{from:url.searchParams.get('from'),to:url.searchParams.get('to')});
        if(report==='clients'){const q=(url.searchParams.get('q')||'').toLowerCase(),found=groups.filter(c=>c.name.toLowerCase().includes(q)),p=Number(url.searchParams.get('page'));body={customers:found.slice((p-1)*20,p*20),total:found.length,page:p,pages:Math.max(1,Math.ceil(found.length/20))};}
        if(report==='client')body={customer:groups.find(g=>g.id===url.searchParams.get('id'))};
        if(report==='export')return route.fulfill({status:200,contentType:'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',body:xlsx});
        if(report==='remission'){assert.equal(request.method(),'POST');return route.fulfill({status:200,contentType:request.postDataJSON().prepare?'application/json':'application/pdf',body:request.postDataJSON().prepare?JSON.stringify({ready:true}):pdf});}
        if(report==='print')return route.fulfill({status:200,contentType:'text/html',body:remissionPrintHtml(orders[0])});
      }
      assert.ok(body,'Unexpected route '+url);return route.fulfill({status:200,contentType:'application/json',body:JSON.stringify(body)});
    });
    await page.goto(origin+'/admin/');await page.locator('.order-card').first().waitFor();assert.equal(await page.locator('[data-admin-view]').count(),3);
    await page.locator('[data-admin-view="sales"]').click();await page.locator('.sales-chart').waitFor();assert.equal(await page.locator('#sales-content .metric').count(),5);
    assert.deepEqual(await page.locator('#sales-content .metric > span').allTextContents(),['Venta de productos','Cobros por envío','Pedidos pagados','Total de ventas','Compra promedio']);
    assert.equal(await page.locator('#sales-content .commercial-help').first().getAttribute('open'),null);
    const fixtureDay=new Intl.DateTimeFormat('en-CA',{timeZone:'America/Bogota',year:'numeric',month:'2-digit',day:'2-digit'}).format(now);
    const summary=salesReport(orders,items,{from:fixtureDay,to:fixtureDay}).summary;
    assert.equal(summary.products,orders.reduce((n,o)=>n+o.subtotal_in_cents,0));assert.equal(summary.activeApproved,orders.reduce((n,o)=>n+o.total_in_cents,0));
    await page.screenshot({path:resolve(output,`ventas-${width}.png`),fullPage:true});
    await page.locator('#sales-period').selectOption('previous');await page.locator('.sales-empty').waitFor();assert.equal(await page.locator('.sales-chart').count(),0);assert.match(await page.locator('.sales-empty').innerText(),/No hay ventas/);
    await page.locator('#sales-period').selectOption('week');await page.waitForFunction(()=>document.querySelector('#sales-message').textContent.includes('America/Bogota'));
    await page.locator('#sales-from').click();await page.locator('#sales-calendar-from').waitFor({state:'visible'});const box=await page.locator('#sales-calendar-from').boundingBox();assert.ok(box.x>=0&&box.x+box.width<=width);await page.keyboard.press('Escape');
    await page.locator('[data-admin-view="clients"]').click();await page.locator('.client-card').first().waitFor();await page.screenshot({path:resolve(output,`clientes-${width}.png`),fullPage:true});
    await page.locator('#client-search').fill('Cliente ficticio 26');await page.waitForFunction(()=>document.querySelector('#clients-message').textContent==='1 cliente');assert.match(await page.locator('.client-card').innerText(),/1 compra pagada/);await page.locator('.client-card').click();
    const historyLink=width<600?page.locator('.client-history-mobile button').first():page.locator('.order-history-link').first();await historyLink.waitFor();assert.equal(await page.getByText('Total comprado',{exact:true}).count(),1);
    if(width<600){assert.equal(await page.locator('.client-history-desktop').isVisible(),false);assert.equal(await page.locator('.client-history-card').count(),1);assert.match(await page.locator('.client-history-card').innerText(),/Pago: Aprobado/);}
    assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth>innerWidth),false);
    await page.screenshot({path:resolve(output,`historial-${width}.png`),fullPage:true});
    await historyLink.click();await page.locator('.document-actions').waitFor();
    assert.equal(await page.locator('.document-actions svg').count(),2);assert.equal(await page.locator('#remission-message').isVisible(),false);
    const actionBox=await page.locator('.document-actions').boundingBox(),titleBox=await page.getByRole('heading',{name:'Productos',exact:true}).boundingBox();assert.ok(titleBox.y-actionBox.y-actionBox.height<=20);
    assert.ok((await page.locator('.document-actions button').first().boundingBox()).height<=40);await page.screenshot({path:resolve(output,`pedido-${width}.png`),fullPage:true});
    const exportDownload=page.waitForEvent('download');await page.locator('#export-orders').click();assert.equal((await exportDownload).suggestedFilename(),'Nutoria-pedidos.xlsx');
    const pdfDownload=page.waitForEvent('download');await page.getByRole('button',{name:'Descargar remisión PDF'}).click();assert.equal((await pdfDownload).suggestedFilename(),'Nutoria-remision.pdf');
    const popupPromise=page.waitForEvent('popup');await page.getByRole('button',{name:'Imprimir remisión',exact:true}).click();const popup=await popupPromise;await popup.waitForURL(/report=print/);await popup.locator('h1').waitFor();assert.equal(await popup.locator('h1').innerText(),'REMISIÓN');await popup.close();
    const overflow=await page.evaluate(()=>document.documentElement.scrollWidth>innerWidth);assert.equal(overflow,false);
    await page.locator('[data-admin-view="sales"]').click();await page.locator('.sales-chart').waitFor();assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth>innerWidth),false);
    assert.deepEqual(errors,[]);assert.ok(calls.filter(c=>c.method!=='GET').every(c=>c.url.searchParams.get('report')==='remission'));
    console.log(JSON.stringify({width,stage3Ui:'passed',api:'fictional intercepted only',databaseWrites:0}));await context.close();
  }
}finally{await browser.close();await new Promise(r=>server.close(r));}
