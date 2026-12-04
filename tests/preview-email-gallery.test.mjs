import test from "node:test";
import assert from "node:assert/strict";
import vm from "node:vm";
import { previewEmailGallery, previewEmailOrder, previewEmailTypes } from "../lib/preview-email-gallery.mjs";
import { customerOrderEmail } from "../lib/customer-email-template.mjs";
import handler, { galleryPreviewHost } from "../api/preview/order-emails.js";

test("galería contiene las cuatro plantillas reales con el mismo pedido ficticio y guía de 11 dígitos",()=>{
  const html=previewEmailGallery();
  const match=html.match(/const emails=(.*);\nconst frame=/);
  const emails=JSON.parse(match[1]);assert.equal(emails.length,4);
  assert.match(previewEmailOrder.shipment_tracking_number,/^\d{11}$/);
  for(const [index,[type,label]] of previewEmailTypes.entries()){
    assert.equal(emails[index].label,label);
    assert.deepEqual({subject:emails[index].subject,html:emails[index].html,text:emails[index].text},customerOrderEmail(previewEmailOrder,type));
    assert.match(emails[index].html,/NUTORIA-EJEMPLO-SIN-VALIDEZ/);
  }
  assert.ok(emails[2].html.includes('https://rastreo.coordinadora.com/?guia=00000000001'));
  assert.match(html,/data-width="390"/);assert.match(html,/data-width="760"/);
  assert.match(html,/sandbox="allow-same-origin"/);assert.match(html,/pointer-events:none/);
  assert.match(html,/role="tablist"/);assert.match(html,/role="tabpanel"/);
  assert.doesNotMatch(match[1],/<\/script>/i);
  new vm.Script(html.match(/<script>([\s\S]*)<\/script>/)[1]);
});

test("endpoint solo Preview, GET, sin DB ni llamadas externas",()=>{
  const original=process.env.VERCEL_ENV,originalFetch=globalThis.fetch;
  globalThis.fetch=()=>{throw Error('No se permiten solicitudes externas en esta prueba');};
  function request(env,method,host){if(env===undefined)delete process.env.VERCEL_ENV;else process.env.VERCEL_ENV=env;const res={headers:{},status(code){this.code=code;return this;},setHeader(k,v){this.headers[k]=v;},end(body){this.body=body;return this;}};handler({method,headers:{host}},res);return res;}
  try{
    assert.equal(request('production','GET').code,404);
    assert.equal(request('development','GET').code,404);
    assert.equal(request('production','GET',galleryPreviewHost).code,404);
    assert.equal(request(undefined,'GET',galleryPreviewHost).code,200);
    for(const host of ['nutoria.com.co','nutoria-ecommerce.vercel.app','nutoria-ecommerce-nutorianatural.vercel.app','nutoria-ecommerce-rdind3tly-nutorianatural.vercel.app','example.test']) assert.equal(request(undefined,'GET',host).code,404);
    assert.equal(request('preview','POST').code,405);
    const preview=request('preview','GET');assert.equal(preview.code,200);
    assert.equal(preview.headers['Cache-Control'],'no-store');assert.match(preview.headers['X-Robots-Tag'],/noindex/);
    assert.match(preview.body,/Pedido en preparación/);
  }finally{globalThis.fetch=originalFetch;if(original===undefined)delete process.env.VERCEL_ENV;else process.env.VERCEL_ENV=original;}
});

test("galería usa recursos nuevos del Preview sin depender de publicarlos en Production",()=>{
  const html=previewEmailGallery(`https://${galleryPreviewHost}`);
  const emails=JSON.parse(html.match(/const emails=(.*);\nconst frame=/)[1]);
  for(const email of emails){
    assert.ok(email.html.includes(`https://${galleryPreviewHost}/assets/images/email-logo-nutoria.png`));
    assert.ok(email.html.includes(`https://${galleryPreviewHost}/assets/fonts/lora-600-latin.woff2`));
  }
  assert.ok(emails[2].html.includes(`https://${galleryPreviewHost}/assets/images/email-tracking-icon.png`));
});
