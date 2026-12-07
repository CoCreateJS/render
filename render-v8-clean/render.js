import { RenderData } from './render-data.js';
import { evaluateAsync } from '@cocreate/evaluate';
import { getValueFromObject } from '@cocreate/utils';
import Observer from '@cocreate/observer';
import '@cocreate/element-prototype';

const selector = "template[render-key], [template][render-key]";
const definition = t => {
    if(t.tagName==='TEMPLATE') return t.content.cloneNode(true);
    const node=t.cloneNode(true);
    for(const name of ['template','render','render-key','render-as','render-type','render-direction','id','hidden']) node.removeAttribute(name);
    const fragment=t.ownerDocument.createDocumentFragment();fragment.append(node);return fragment;
};
const path = (scope,key) => key === '$data' ? scope.data : getValueFromObject(scope,key.replace(/^\$/,''));
const scopeOf = data => ({...(data && !Array.isArray(data) && typeof data==='object' ? data : {}),data});
const identityOf = item => item && typeof item==='object' ? item._id ?? item : item;
const direction = t => t.getAttribute('render-direction')==='reverse' ? ['previousSibling','before'] : ['nextSibling','after'];
function discover(template,alias,step) {
    const nodes=[];
    for(let n=template[step];n;n=n[step]) {
        if(n.matches?.(selector)) break;
        if(n.nodeType===3&&!n.data.trim()&&!n.rendered) continue;
        const state=n.rendered;
        if(state?.template===template) {if(!nodes.includes(state.root)) nodes.push(state.root);}
        else if(state && !state.template && state.alias===alias) {if(!nodes.includes(state.root)) nodes.push(state.root);}
        else break;
    }
    return nodes;
}
export function disconnect(node) {
    const state=node.rendered;
    if(!state?.template) return;
    delete state.template;
    state.version++;
}
function collect(node,state) {
    if(node.nodeType===3 && node.data.includes('$')) state.bindings.push({node,original:node.data});
    if(node.nodeType!==1) return;
    if(node.matches(selector)) {state.nested.push(node);return;}
    for(const attr of node.attributes) if(attr.value.includes('$')) state.bindings.push({node:attr,original:attr.value});
    if(node.matches('[value-type],[set-value-type],textarea') && node.childNodes.length===1 && node.firstChild.nodeType===3 && node.firstChild.data.includes('$')) {
        state.bindings.push({node,original:node.firstChild.data,element:true});return;
    }
    for(const child of node.childNodes) collect(child,state);
}
async function reconcile(template,scope,valid=()=>true) {
    if(!valid()) return;
    const key=template.getAttribute('render-key');
    if(!key) return;
    const alias=template.getAttribute('render-as') || (key==='$data'?'item':key.replace(/^\$/,''));
    const value=path(scope,key), fragment=definition(template), shape=[...fragment.childNodes].map(n=>n.outerHTML??n.textContent).join('');
    const fields=template.getAttribute('render-type')==='object' && value && !Array.isArray(value) && typeof value==='object';
    const items=fields?Object.keys(value).map(key=>({key,value:value[key],type:Array.isArray(value[key])?'array':value[key]!==null&&typeof value[key]==='object'?'object':'string'})):Array.isArray(value)?Array.from(value):value==null?[]:[value];
    const [step,insert]=direction(template), old=discover(template,alias,step), unused=new Set(old);
    const buckets=new Map();
    for(const node of old) {const id=node.rendered.identity; if(!buckets.has(id)) buckets.set(id,[]); buckets.get(id).push(node);}
    let previous=template;
    for(let i=0;i<items.length;i++) {
        if(!valid()) return;
        const item=items[i], identity=fields?item.key:identityOf(item);
        const candidates=buckets.get(identity)||[];
        let node=candidates.find(n=>unused.has(n)&&n.rendered.shape===shape&&n.rendered.alias===alias&&(!n.rendered.template||n.rendered.template===template));
        if(node) unused.delete(node);
        else {
            const copy=fragment.cloneNode(true);
            const nodes=[...copy.childNodes].filter(n=>n.nodeType!==3||n.data.trim());
            if(!nodes.length) continue;
            node=nodes[0];
            const state={identity,shape,alias,root:node,nodes,bindings:[],nested:[],version:0};
            state.disconnect=()=>disconnect(node);
            for(const part of nodes) {
                part.rendered=state;
                if(part.nodeType===1) part.setAttribute('rendered-key',alias);
                collect(part,state);
            }
        }
        const state=node.rendered;
        state.template=template;
        const version=++state.version;
        const current=()=>valid()&&state.template===template&&state.version===version;
        const context={...scope,index:i};
        const parts=alias.split('.');let target=context;
        for(const part of parts.slice(0,-1)) target=target[part]={...target[part]};
        target[parts.at(-1)]=item;
        state.data=item;state.scope=context;
        for(const binding of state.bindings) {
            const dependencies=new Set();
            const result=await evaluateAsync({executeAST:binding.original,payload:context,node:binding.node,dependencies,unresolved:'remove'});
            if(!current()) break;
            binding.keys=dependencies;
            if(!Object.is(binding.last,result)||!binding.applied) {
                if(binding.element) binding.node.setValue(result,true);
				else if(binding.node.nodeType===2) binding.node.value=result??'';
                else if(binding.node.textContent!==String(result??'')) binding.node.textContent=result??'';
                binding.last=result;binding.applied=true;
            }
        }
        if(!current()) continue;
        const ordered=step==='previousSibling'?[...state.nodes].reverse():state.nodes;
        for(const part of ordered) {
            if(previous[step]!==part) previous[insert](part);
            previous=part;
        }
        for(const nested of state.nested) {
            if(!current()) break;
            if(nested.render?.data!==undefined) continue;
            await reconcile(nested,context,current);
        }
    }
    if(valid()) for(const node of unused) if(node.rendered.template===template) {disconnect(node);for(const part of node.rendered.nodes) part.remove();}
}
export function initialize(template) {
    if(template.render) return template.render;
    if(template.tagName!=='TEMPLATE') template.hidden=true;
    let pending=Promise.resolve(),dirty=false,active,generation=0;
    function schedule() {
        if(!dirty) {dirty=true;pending=pending.catch(()=>{}).then(async()=>{dirty=false;const version=generation;await reconcile(template,scopeOf(active),()=>version===generation);});}
        return pending;
    }
    template.render=data=>{const version=++generation;active=RenderData(data,()=>{if(version===generation)schedule();});return schedule();};
    Object.defineProperties(template.render,{data:{get:()=>active},ready:{get:()=>pending}});
    if(template.hasAttribute('render')) template.render(JSON.parse(template.getAttribute('render')));
    return template.render;
}
export function deliver(source) {
    const query=source.getAttribute('render-query');if(!query)return;
    const data=source.getValue();
    return Promise.all([...source.ownerDocument.querySelectorAll(query)].filter(t=>t.matches(selector)).map(t=>initialize(t)(data)));
}
export function observe(root=document) {
    const scan=node=>{
        const nodes=[...(node.matches?.(selector+', [render-query]')?[node]:[]),...node.querySelectorAll?.(selector+', [render-query]')||[]];
        for(const el of nodes) if(el.matches(selector)) {if(!el.closest('[rendered-key]'))initialize(el);} else deliver(el);
    };
    scan(root);
    return Observer.init({name:'render',types:['addedNodes'],selector:selector+', [render-query]',callback:({target})=>scan(target)});
}
