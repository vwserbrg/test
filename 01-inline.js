(function(){
  function install(){
    var modal=document.getElementById("settingsModal");
    var btn=document.getElementById("settingsBtn");
    var close=document.getElementById("settingsClose");
    if(!modal||!btn) return;
    function open(e){ if(e){e.preventDefault();e.stopPropagation();} modal.style.setProperty("display","flex","important"); modal.setAttribute("aria-hidden","false"); return false; }
    function shut(e){ if(e){e.preventDefault();e.stopPropagation();} modal.style.setProperty("display","none","important"); modal.setAttribute("aria-hidden","true"); return false; }
    btn.onclick=open;
    btn.onpointerup=open;
    btn.ontouchend=open;
    if(close){ close.onclick=shut; close.onpointerup=shut; close.ontouchend=shut; }
    modal.onclick=function(e){ if(e.target===modal) shut(e); };
    window.openGameSettings=open;
  }
  if(document.readyState==="loading") document.addEventListener("DOMContentLoaded",install,{once:true}); else install();
})();
