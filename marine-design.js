/* Lady Lola 5.3.0: fishing navigation, no new data or storage. */
(function(){
'use strict';
function init(){
 const root=document.getElementById('ll51Fishing');if(!root||root.dataset.ll53Ready)return;root.dataset.ll53Ready='1';
 const tabs=[...root.querySelectorAll('.ll53-fish-tabs button')];
 const panels=[...root.querySelectorAll('.ll53-fish-panel')];
 function open(key){
  if(!['forecast','tides','diary'].includes(key))return;
  for(const p of panels)p.hidden=p.id!=='ll53-fish-'+key;
  for(const b of tabs)b.setAttribute('aria-pressed',String(b.dataset.fishTab===key));
  window.dispatchEvent(new CustomEvent('ll53:fish-tab',{detail:key}));
  window.dispatchEvent(new Event('resize'));
 }
 root.addEventListener('click',e=>{const b=e.target.closest('button[data-fish-tab]');if(!b||!root.contains(b))return;open(b.dataset.fishTab);if(!b.closest('.ll53-fish-tabs'))root.querySelector('.ll53-fish-tabs').scrollIntoView({block:'start'});});
 open('forecast');
}
if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',init);else init();
})();
