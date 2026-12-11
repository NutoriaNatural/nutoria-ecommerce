import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createProductEditorNavigation } from '../admin/product-editor-navigation.mjs';

function fixture(width) {
  const frames=[], scrolls=[], handlers={};
  const media={matches:width<900,addEventListener(type,fn){handlers[type]=fn;}};
  const element=()=>({hidden:false,addEventListener(type,fn){this[type]=fn;},focus(options){this.focusOptions=options;},scrollIntoView(options){this.scrollOptions=options;}});
  const listPanel=element(),editorPanel=element(),backButton=element(),heading=element();
  let state={search:'Almendra',category:'Frutos secos y más',status:'available',page:3},restored,allowed=true,discarded=0;
  const browser={scrollY:960,scrollX:0,matchMedia:()=>media,requestAnimationFrame:fn=>frames.push(fn),scrollTo:options=>scrolls.push(options)};
  const nav=createProductEditorNavigation({listPanel,editorPanel,backButton,heading,browser,readListState:()=>state,restoreListState:s=>{restored=s;state={search:s.search,category:s.category,status:s.status,page:s.page};},mayLeave:()=>allowed,discardEditor:()=>{discarded++;}});
  return{nav,listPanel,editorPanel,backButton,heading,browser,scrolls,frames,media,handlers,flush(){while(frames.length)frames.shift()();},get state(){return state;},get restored(){return restored;},get discarded(){return discarded;},set allowed(value){allowed=value;}};
}
for(const width of [360,390,1280]) {
  test(`navegación del editor a ${width}px preserva filtros, página y posición sin modificar productos`,()=>{
    const f=fixture(width),mobile=width<900;
    assert.equal(f.listPanel.hidden,false);assert.equal(f.editorPanel.hidden,mobile);assert.equal(f.backButton.hidden,true);
    f.nav.enter();f.flush();assert.equal(f.listPanel.hidden,mobile);assert.equal(f.editorPanel.hidden,false);assert.equal(f.backButton.hidden,!mobile);
    if(mobile){assert.deepEqual(f.heading.focusOptions,{preventScroll:true});assert.deepEqual(f.editorPanel.scrollOptions,{block:'start',behavior:'auto'});}
    else assert.equal(f.editorPanel.scrollOptions,undefined);
    f.browser.scrollY=2400;
    assert.equal(f.nav.back(),true);f.flush();
    assert.deepEqual(f.state,{search:'Almendra',category:'Frutos secos y más',status:'available',page:3});
    assert.equal(f.scrolls.at(-1).top,960);assert.equal(f.discarded,1);
    assert.equal(f.listPanel.hidden,false);assert.equal(f.editorPanel.hidden,mobile);
  });
}
test('cancelar la advertencia conserva el editor y las modificaciones pendientes',()=>{
  const f=fixture(360);f.nav.enter();f.flush();f.allowed=false;
  assert.equal(f.nav.back(),false);f.flush();assert.equal(f.discarded,0);assert.equal(f.editorPanel.hidden,false);assert.equal(f.listPanel.hidden,true);assert.equal(f.restored,undefined);
  f.allowed=true;assert.equal(f.nav.back(),true);assert.equal(f.discarded,1);
});
test('Editar y Nuevo usan la misma navegación; volver cancela desplazamientos pendientes',()=>{
  const f=fixture(390);f.nav.enter();f.browser.scrollY=50;f.nav.enter();f.nav.back();f.flush();
  assert.equal(f.heading.focusOptions,undefined);assert.equal(f.scrolls.at(-1).top,960);
  const source=readFileSync(new URL('../admin/products.mjs',import.meta.url),'utf8');
  assert.match(source,/async function openProduct[\s\S]*?editorNavigation\.enter\(\)/);
  assert.match(source,/function newProduct[\s\S]*?editorNavigation\.enter\(\)/);
  assert.match(source,/editorRequest\+\+; draft = original = null; dirty = false/);
});
test('cambiar de tamaño mantiene dos columnas en PC y una sola vista en móvil',()=>{
  const f=fixture(1280);f.nav.enter();f.flush();f.media.matches=true;f.handlers.change();f.flush();assert.equal(f.listPanel.hidden,true);assert.equal(f.editorPanel.hidden,false);
  f.media.matches=false;f.handlers.change();f.flush();assert.equal(f.listPanel.hidden,false);assert.equal(f.editorPanel.hidden,false);assert.equal(f.backButton.hidden,true);
});
test('Nombre y Categoría quedan arriba de sus campos solo en móvil; diseño PC intacto',()=>{
  const css=readFileSync(new URL('../admin/products.css',import.meta.url),'utf8'),html=readFileSync(new URL('../admin/index.html',import.meta.url),'utf8');
  assert.match(css,/\.products-layout\s*\{[^}]*grid-template-columns:minmax\(0,1fr\) minmax\(0,1\.08fr\)/);
  const mobile=css.split('@media(max-width:899px)')[1];assert.match(mobile,/\.editor-row > label\s*\{[^}]*display:grid;[^}]*grid-template-columns:minmax\(0,1fr\);[^}]*width:100%/);
  assert.match(html,/id="back-to-products"[^>]*>← Volver a productos/);
});
