import { World } from './sim/world.js';
import { View } from './render/view.js';
const c = document.getElementById('gl'); c.style.cssText = 'position:fixed;inset:0;width:100%;height:100%'; document.body.style.margin = 0;
const v = new View(c); const w = new World(+(new URLSearchParams(location.hash.slice(1)).get('s') || 7)); v.setWorld(w); v.resize(innerWidth, innerHeight, 1); v.auto = false; v.reveal = true; window.V = v; window.W = w;
window.go = (id, o, d, yaw, p) => { const P = v.sysPos(id, {}); v.rig.jump(P.x + o[0], P.y + o[1], P.z + o[2], d, yaw, p); };
window.frame = (n = 1, dt = 0.05) => { for (let i = 0; i < n; i++) { w.step(); w.step(); v.render(dt, dt * 4, 1, null); } };
window.sim = n => { for (let i = 0; i < n; i++) w.step(); };

window.track=(u,d,yaw,p)=>{v.rig.follow=null;const P=v.unitPos(u,{});const a=Math.atan2(-u.x,-u.z);v.rig.jump(P.x,P.y,P.z,d,a+yaw,p);v.rig.follow=()=>v.unitPos(u,{});};window.fix=()=>{v.rig.min=0.1};
window.battle = (min, max = 9000) => { let b = 0; for (let i = 0; i < max; i++) { w.step(); if (i % 10 == 0) { b = w.systems.map(s => [s.units.filter(u => u.mil && !u.st).length, s]).filter(x => x[1].battle && new Set(x[1].units.filter(u => u.mil && !u.st).map(u => u.fac)).size > 1).sort((a, b) => b[0] - a[0])[0]; if (b && b[0] >= min) { const s = b[1]; const fs = s.units.filter(u => u.mil && !u.st); let m = null, bd = 0; for (const u of fs) { const n = fs.filter(q => Math.hypot(q.x - u.x, q.z - u.z) < 5).length + u.len; const e = fs.some(q => q.fac !== u.fac && Math.hypot(q.x - u.x, q.z - u.z) < 3); if (e && n > bd) { bd = n; m = u; } } if (m) { window.B = s; window.BU = m; return s.name + ' ' + b[0] + ' t=' + w.time.toFixed(0) + ' near' + bd; } } } } return 'none'; };
