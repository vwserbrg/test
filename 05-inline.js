(function(){
  const windowIds=['techModal','storageModal','statsModal','authModal','profileModal','shopModal','lbModal','buffModal','buffMenuModal','confirmModal','adminModal','challengeModal','settingsModal','achievementsModal','inventoryModal'];
  function visible(el){
    const cs=getComputedStyle(el);
    return cs.display!=='none' && cs.visibility!=='hidden' && parseFloat(cs.opacity||'1')>0;
  }
  function animateWindow(el){
    if(!el || el.__uiAnimating) return;
    el.__uiAnimating=true;
    el.classList.remove('ui-window-animated');
    void el.offsetWidth;
    el.classList.add('ui-window-animated');
    clearTimeout(el.__uiAnimTimer);
    el.__uiAnimTimer=setTimeout(()=>{
      el.classList.remove('ui-window-animated');
      el.__uiAnimating=false;
    },800);
  }
  const observer=new MutationObserver(muts=>{
    for(const m of muts){
      const el=m.target;
      if(!el || !windowIds.includes(el.id)) continue;
      // Do not react to our own animation class changes; doing so caused
      // the modal to restart its opening animation indefinitely.
      if(m.type==='attributes' && m.attributeName==='class') continue;
      if(m.type==='attributes' && m.attributeName==='style'){
        if(!visible(el)){ el.__uiWasVisible=false; continue; }
        if(!el.__uiWasVisible){
          el.__uiWasVisible=true;
          animateWindow(el);
        }
      }
    }
  });
  windowIds.forEach(id=>{
    const el=document.getElementById(id);
    if(!el) return;
    el.__uiWasVisible=visible(el);
    observer.observe(el,{attributes:true,attributeFilter:['style']});
  });
  // Public helper for code that opens a window without changing style first.
  window.animateGameWindow=animateWindow;
})();


if(!window.starsShopDelegated){
  window.starsShopDelegated = true;
  document.addEventListener('click', function(e){
    const btn = e.target.closest('.stars-buy-btn');
    if(!btn) return;
    e.preventDefault();
    showCosmeticToast('Покупка ⭐ пока в демо-режиме: ' + btn.dataset.stars + ' ⭐ за ' + btn.dataset.price + ' ₽');
  });
}

// Small ? help buttons for daily/weekly leaderboard rewards.

// Reward help uses direct handlers installed when the leaderboard renders.
