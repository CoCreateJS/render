// Test-only proposed Evaluate contract; not production implementation.
function getValueFromObject(data,path){return path.replace(/\[(\d+)\]/g,'.$1').split('.').reduce((v,k)=>v?.[k],data)}
function evaluateSync({executeAST,payload,dependencies,unresolved}){
 return executeAST.replace(/\$[\w]+(?:\.[\w]+|\[\$[\w]+(?:\.[\w]+)*\])*/g,expression=>{
  let path=expression.slice(1).replace(/\[(\$[^\]]+)\]/g,(_,ref)=>{dependencies.add(ref.slice(1));return '.'+getValueFromObject(payload,ref.slice(1))});
  dependencies.add(path);const value=getValueFromObject(payload,path);
  return value===undefined?(unresolved==='remove'?'':expression):value===null?'':typeof value==='object'?JSON.stringify(value):String(value);
 });
}
const Observer={init({types,selector,attributeFilter,callback}){const observer=new MutationObserver(records=>{for(const r of records){if(r.type==='attributes')callback({target:r.target});else for(const n of r.addedNodes)if(n.nodeType===1){if(n.matches(selector))callback({target:n});else for(const el of n.querySelectorAll(selector))callback({target:el});}}});observer.observe(document,{subtree:true,childList:types.includes('addedNodes'),attributes:types.includes('attributes'),...(attributeFilter?{attributeFilter}:{})});return observer;}};

// Test-only subset of Element Prototype's value application contract.
HTMLElement.prototype.setValue=function(value,skip){
 this.mockSetValueCalls=(this.mockSetValueCalls||0)+1;
 const type=this.getAttribute('set-value-type')||this.getAttribute('value-type');
 if(this.matches('textarea,[component]')) this.value=value;
 else if(['text','string','textContent','innerText'].includes(type)) this.textContent=value;
 else this.innerHTML=value;
};
