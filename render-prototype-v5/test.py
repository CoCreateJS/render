from playwright.sync_api import sync_playwright
from pathlib import Path
import json
with sync_playwright() as p:
 b=p.chromium.launch(executable_path='/usr/bin/chromium',args=['--no-sandbox'])
 page=b.new_page()
 page.set_content('<div id="source" render-query="#t"></div><article id="t" render="object" render-as="item"><h2 title="$item.name">$item.name / $item.price</h2><p>$item[$item.selected]</p><section render="item.children" render-as="child"><b>$child.name</b></section></article>')
 js=Path(__file__).with_name('mocks.js').read_text()+'\n'+ '\n'.join(l for l in Path(__file__).with_name('render.js').read_text().splitlines() if not l.startswith('import ')).replace('export function','function')
 result=page.evaluate('''async () => {'''+js+'''
 const tests=[]; const check=(name,fn)=>{try{tests.push({name,pass:!!fn()})}catch(e){tests.push({name,pass:false,error:String(e)})}};
 const source=document.querySelector('#source'), t=document.querySelector('#t');
 render({source,data:{object:[{_id:'a',name:'Alpha',price:2,selected:'name',children:[{name:'Nested'}]},{_id:'b',name:'Beta',price:3,selected:'price'}]}});
 const a=t.clones.get('a');
 check('array cloning',()=>t.clones.size===2);
 check('ownership',()=>source.template===t&&a.template===t);
 check('sibling placeholders',()=>a.querySelector('h2').textContent==='Alpha / 2');
 check('attribute placeholder',()=>a.querySelector('h2').title==='Alpha');
 check('nested placeholder',()=>a.querySelector('p').textContent==='Alpha');
 check('nested list',()=>a.querySelector('section').clones.values().next().value.textContent==='Nested');
 check('selective update',()=>update(a,'item.price',9)===1&&a.querySelector('h2').textContent==='Alpha / 9');
 check('dynamic dependency',()=>{update(a,'item.selected','price');return a.querySelector('p').textContent==='9'&&update(a,'item.price',10)===2&&a.querySelector('p').textContent==='10'});
 check('pagination append',()=>{renderTemplate(t,{object:[{_id:'c',name:'Gamma',price:4,selected:'name'}]},{startingIndex:2,append:true});return t.clones.size===3&&t.clones.get('c').rendered.index===2});
 check('delete',()=>{remove(a);return !a.isConnected&&t.clones.size===2});
 check('object rendering',()=>{renderTemplate(t,{object:{_id:'d',name:'Delta',price:5,selected:'name'}});return t.clones.size===1&&t.clones.get('d').querySelector('h2').textContent==='Delta / 5'});
 const root=document.createElement('div');root.setAttribute('render','object');root.setAttribute('render-as','doc');root.innerHTML='<section render="doc.settings" render-as="field"><label>$field.key:$field.type</label><input name="$field.key" value="$field.value"><i>$doc.name</i><aside render="field.value" render-as="entry"><b>$entry.key=$entry.value</b></aside></section>';document.body.append(root);
 const settings={theme:'dark',enabled:true,limits:{max:10},tags:['a','b'],empty:null};
 renderTemplate(root,{object:{name:'Frankie',settings}});
 const fields=root.clones.values().next().value.querySelector('section').clones;
 check('nested object entries',()=>fields.size===5&&fields.get('theme').querySelector('label').textContent==='theme:string');
 check('editable key and value attributes',()=>fields.get('theme').querySelector('input').name==='theme'&&fields.get('theme').querySelector('input').value==='dark');
 check('parent context retained',()=>fields.get('theme').querySelector('i').textContent==='Frankie');
 check('recursive object entries',()=>fields.get('limits').querySelector('aside').clones.get('max').querySelector('b').textContent==='max=10');
 check('mixed array and object types',()=>fields.get('tags').rendered.data.field.type==='array'&&fields.get('limits').rendered.data.field.type==='object'&&fields.get('tags').querySelector('aside').clones.size===2);
 check('legacy scalar type and null',()=>fields.get('enabled').rendered.data.field.type==='string'&&fields.get('empty').rendered.data.field.value===null);
 check('field dependency update',()=>{update(fields.get('theme'),'field.value','light');return fields.get('theme').querySelector('input').value==='light'});
 const src=document.createElement('div');src.setAttribute('render-query','#fields');src.setAttribute('render-type','object');const ft=document.createElement('div');ft.id='fields';ft.setAttribute('render','object');ft.setAttribute('render-as','row.field');ft.setAttribute('render-exclude','secret');ft.setAttribute('render-include','^(name|secret)$');ft.textContent='$row.field.key=$row.field.value';document.body.append(src,ft);
 check('source object mode, dotted alias and filters',()=>{render({source:src,data:{object:[{name:'Alpha',secret:'x',other:1}]}});return ft.clones.size===1&&ft.clones.get('name').textContent==='name=Alpha'});
 const host=document.createElement('div');host.setAttribute('render','[{"name":"A"}]');host.innerHTML='<template><b>$object.name/$data.0.name</b></template>';document.body.append(host);
 check('inline JSON implicit native template',()=>{initialize(host);return host.template.clones.get('0').textContent==='A/A'});
 const ext=document.createElement('template');ext.id='external';ext.setAttribute('render','object');ext.setAttribute('render-as','contact');ext.innerHTML='<b>$contact.name/$contacts.filter.count</b>';document.body.append(ext);
 const src2=document.createElement('div');src2.setAttribute('render-query','#external');src2.setAttribute('render-as','contacts');document.body.append(src2);
 check('query-only initialization',()=>{initialize(src2);return src2.template===ext});
 check('source alias and external template',()=>{render({source:src2,data:{object:[{name:'B'}],filter:{count:1}}});return ext.clones.get('0').textContent==='B/1'});
 const src3=src2.cloneNode();document.body.append(src3);
 check('shared external template isolation',()=>{render({source:src3,data:{object:[{name:'C'}],filter:{count:2}}});return src3.template.clones.get('0').textContent==='C/2'&&ext.clones.get('0').textContent==='B/1'});
 const outer=document.createElement('div');outer.setAttribute('render','[{"name":"Parent"}]');outer.setAttribute('render-as','outer');outer.innerHTML='<template render-as="person"><article><div render="[&quot;Child&quot;]" render-as="inner"><template render-as="child"><b>$person.name/$child/$outer.0.name/$inner.0</b></template></div></article></template>';document.body.append(outer);
 check('nested source aliases',()=>{initialize(outer);const nested=outer.template.clones.get('0').querySelector('div');return nested.template.clones.get('0').textContent==='Parent/Child/Parent/Child'});
 const zone=document.createElement('div');document.body.append(zone);const observer=observe(zone);const watched=document.createElement('div');watched.setAttribute('render','[{"name":"D"}]');watched.innerHTML='<template><b>$object.name</b></template>';zone.append(watched);await new Promise(r=>setTimeout(r,0));
 check('observer insertion',()=>watched.template.clones.get('0').textContent==='D');watched.setAttribute('render','[{"name":"E"}]');await new Promise(r=>setTimeout(r,0));check('observer attribute change',()=>watched.template.clones.get('0').textContent==='E');observer.disconnect();
 const values=document.createElement('template');values.setAttribute('render','object');values.innerHTML='<article><div value-type="html">$object.html</div><div value-type="text">$object.html</div><div value-type="text">$object.name <b>$object.name</b></div><textarea>$object.name</textarea></article>';document.body.append(values);renderTemplate(values,{object:[{html:'<em>Hi</em>',name:'A'}]});const vc=values.clones.get('0');
 check('HTML delegates to setValue',()=>vc.children[0].querySelector('em')?.textContent==='Hi'&&vc.children[0].mockSetValueCalls===1);
 check('text delegates to setValue',()=>vc.children[1].textContent==='<em>Hi</em>'&&!vc.children[1].querySelector('em'));
 check('mixed content preserves descendants',()=>{const b=vc.children[2].querySelector('b');update(vc,'object.name','B');return b===vc.children[2].querySelector('b')&&b.textContent==='B'&&vc.children[3].value==='B'});
 check('element binding survives HTML replacement',()=>{update(vc,'object.html','<strong>New</strong>');return vc.children[0].querySelector('strong')?.textContent==='New'&&vc.children[0].mockSetValueCalls===2});
 const bench=document.createElement('div');bench.setAttribute('render','object');bench.innerHTML='<span>$object.name</span>';document.body.append(bench);const start=performance.now();renderTemplate(bench,{object:Array.from({length:1000},(_,i)=>({_id:i,name:'Item '+i}))});const ms=performance.now()-start;
 return {tests,benchmark:{records:1000,renderMs:ms}};
 }''')
 print(json.dumps(result,indent=2)); b.close()
