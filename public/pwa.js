if ('serviceWorker' in navigator) navigator.serviceWorker.register('/sw.js');
let ask;
addEventListener('beforeinstallprompt', e => { e.preventDefault(); ask = e; document.getElementById('install').hidden = false; });
document.getElementById('install').onclick = async e => { e.target.hidden = true; await ask?.prompt(); };
if (/iphone|ipad/i.test(navigator.userAgent) && !navigator.standalone) document.getElementById('ios').hidden = false;
