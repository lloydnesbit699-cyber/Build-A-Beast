  // ---------- Build-A-Beast Map Editor plugin (light) ----------
  (function(){
    var mapBtn=document.createElement('button'); mapBtn.type='button'; mapBtn.textContent='Map';
    mapBtn.style.cssText='position:fixed;left:calc(12px + env(safe-area-inset-left));bottom:calc(12px + env(safe-area-inset-bottom));z-index:70;min-height:44px;padding:7px 15px;border-radius:999px;background:rgba(16,17,22,.78);border:1px solid rgba(255,255,255,.16);color:#f2f0e9;font:700 12.5px system-ui,sans-serif;cursor:pointer;backdrop-filter:blur(8px)';
    var panel=document.createElement('section'); panel.setAttribute('aria-label','Map editor');
    panel.style.cssText='position:fixed;left:10px;bottom:calc(64px + env(safe-area-inset-bottom));width:min(360px,calc(100vw - 20px));z-index:71;display:none;background:none;border:none;color:#f2f0e9;padding:4px';
    panel.innerHTML='<h2 style="font-size:12px;margin:0 auto 8px;width:fit-content;padding:5px 16px;border-radius:999px;background:rgba(242,179,61,.13);color:#f2b33d;text-transform:uppercase;letter-spacing:.06em">Map</h2><div style="display:flex;flex-wrap:wrap;gap:7px"></div><p style="color:#b9bdc9;font-size:11.5px;margin:9px 0 0">Terrain, water, trees, and rocks only — no creatures.</p>';
    document.body.appendChild(mapBtn); document.body.appendChild(panel);
    var row=panel.querySelector('div');
    function mk(label, fn){ var b=document.createElement('button'); b.type='button'; b.textContent=label; b.style.cssText='border:1px solid rgba(255,255,255,.16);background:rgba(255,255,255,.08);color:#f2f0e9;border-radius:999px;padding:8px 11px;font:700 12px system-ui,sans-serif;cursor:pointer'; b.addEventListener('click', fn); row.appendChild(b); return b; }
    mapBtn.addEventListener('click', function(){ panel.style.display = panel.style.display==='block' ? 'none' : 'block'; });
    function terrain(){ for(var i=0;i<items.length;i++) if(items[i].userData && items[i].userData.kind==='terrain') return items[i]; return null; }
    function paint(t){ var pos=t.geometry.attributes.position; var colors=[]; var c=new THREE.Color(); for(var i=0;i<pos.count;i++){ var y=pos.getY(i); if(y<0.08) c.set(0xc2b280); else if(y<0.75) c.set(0x4f9d4d); else if(y<1.6) c.set(0x7a7f87); else c.set(0xf2f2f2); colors.push(c.r,c.g,c.b); } t.geometry.setAttribute('color', new THREE.Float32BufferAttribute(colors,3)); t.geometry.computeVertexNormals(); }
    function addTerrain(){ var t=terrain(); if(t){ select(t); return t; } var geo=new THREE.PlaneGeometry(24,24,48,48); geo.rotateX(-Math.PI/2); var mat=new THREE.MeshStandardMaterial({vertexColors:true, roughness:0.9, metalness:0}); var mesh=new THREE.Mesh(geo,mat); mesh.castShadow=true; mesh.receiveShadow=true; mesh.userData={id:idSeq++, kind:'terrain', name:'Terrain', colorHex:'#4f9d4d', baseRot:[0,0,0]}; paint(mesh); register(mesh); pushHistory(addCommand(mesh)); select(mesh); refreshChrome(); return mesh; }
    function sculpt(fn){ var t=addTerrain(); var pos=t.geometry.attributes.position; for(var i=0;i<pos.count;i++){ var x=pos.getX(i), z=pos.getZ(i), y=pos.getY(i); pos.setY(i, fn(x,z,y)); } pos.needsUpdate=true; paint(t); select(t); }
    function bump(cx,cz,r,amt){ return function(x,z,y){ var d=Math.sqrt((x-cx)*(x-cx)+(z-cz)*(z-cz)); return y + amt*Math.max(0,1-d/r); }; }
    function addWater(x,z,r,name){ var geo=new THREE.CircleGeometry(r,40); geo.rotateX(-Math.PI/2); var mat=new THREE.MeshStandardMaterial({color:0x2f80ed, transparent:true, opacity:0.72, roughness:0.15, metalness:0}); var mesh=new THREE.Mesh(geo,mat); mesh.position.set(x,0.06,z); mesh.userData={id:idSeq++, kind:'water', name:name||'Lake', colorHex:'#2f80ed', baseRot:[0,0,0]}; register(mesh); pushHistory(addCommand(mesh)); select(mesh); refreshChrome(); return mesh; }
    function groundY(x,z){ var t=terrain(); if(!t) return 0; var pos=t.geometry.attributes.position; var best=1e9, by=0; for(var i=0;i<pos.count;i++){ var dx=pos.getX(i)-x, dz=pos.getZ(i)-z, d=dx*dx+dz*dz; if(d<best){best=d; by=pos.getY(i);} } return by; }
    function addTree(x,z){ var g=new THREE.Group(); var trunk=new THREE.Mesh(new THREE.CylinderGeometry(0.09,0.13,0.8,8), makeMaterial('#7a4a21')); trunk.position.y=0.4; var top=new THREE.Mesh(new THREE.ConeGeometry(0.55,1.25,10), makeMaterial('#2e7d32')); top.position.y=1.35; trunk.castShadow=top.castShadow=true; g.add(trunk); g.add(top); g.position.set(x,groundY(x,z),z); g.userData={id:idSeq++, kind:'tree', name:'Tree', colorHex:'#2e7d32', baseRot:[0,0,0]}; register(g); pushHistory(addCommand(g)); select(g); refreshChrome(); return g; }
    function addRock(x,z){ var mesh=new THREE.Mesh(new THREE.DodecahedronGeometry(0.38,0), makeMaterial('#7a7f87')); mesh.position.set(x,groundY(x,z)+0.22,z); mesh.rotation.set(Math.random(),Math.random(),Math.random()); mesh.castShadow=true; mesh.receiveShadow=true; mesh.userData={id:idSeq++, kind:'rock', name:'Rock', colorHex:'#7a7f87', baseRot:[mesh.rotation.x,mesh.rotation.y,mesh.rotation.z]}; register(mesh); pushHistory(addCommand(mesh)); select(mesh); refreshChrome(); return mesh; }
    function scatter(kind,n){ addTerrain(); for(var i=0;i<n;i++){ var x=(Math.random()*20-10), z=(Math.random()*20-10); if(kind==='tree') addTree(x,z); else addRock(x,z); } }
    function livingWorld(){ addTerrain(); sculpt(function(x,z,y){ var hills=Math.max(0,1-Math.sqrt((x+6)*(x+6)+(z+5)*(z+5))/7)*2.2 + Math.max(0,1-Math.sqrt((x-7)*(x-7)+(z-6)*(z-6))/6)*1.7; var lake=-Math.max(0,1-Math.sqrt((x-3)*(x-3)+(z+3)*(z+3))/4)*0.55; var river=-Math.max(0,1-Math.abs(z-(Math.sin(x*0.45)*2.2))/1.1)*0.35; return hills+lake+river; }); addWater(3,-3,3.4,'Lake'); var river=new THREE.Mesh(new THREE.PlaneGeometry(22,1.6,1,1), new THREE.MeshStandardMaterial({color:0x2f80ed, transparent:true, opacity:0.72, roughness:0.15})); river.geometry.rotateX(-Math.PI/2); river.position.set(0,0.07,0); river.userData={id:idSeq++, kind:'water', name:'River', colorHex:'#2f80ed', baseRot:[0,0,0]}; register(river); pushHistory(addCommand(river)); scatter('tree',14); scatter('rock',10); }
    mk('Add Terrain', addTerrain);
    mk('Raise Mountain', function(){ sculpt(bump(0,0,6,0.8)); });
    mk('Lower', function(){ sculpt(bump(0,0,6,-0.5)); });
    mk('Smooth', function(){ sculpt(function(x,z,y){ return y*0.82; }); });
    mk('Make Lake', function(){ sculpt(bump(3,-3,4,-0.55)); addWater(3,-3,3.4,'Lake'); });
    mk('Make River', function(){ sculpt(function(x,z,y){ return y - Math.max(0,1-Math.abs(z-(Math.sin(x*0.45)*2.2))/1.1)*0.35; }); addWater(0,0,2.2,'River'); });
    mk('Add Tree', function(){ addTree(0,0); });
    mk('Add Rock', function(){ addRock(1,1); });
    mk('Scatter Trees', function(){ scatter('tree',12); });
    mk('Scatter Rocks', function(){ scatter('rock',10); });
    mk('Living World', livingWorld);

    var status=document.createElement('p'); status.style.cssText='color:#f2f0e9;font-size:12px;margin:9px auto 0;width:fit-content;padding:6px 14px;border-radius:999px;background:rgba(16,17,22,.85);text-align:center'; status.textContent='Map selection: all layers visible.'; panel.appendChild(status);
    function catOf(o){ if(!o||!o.userData) return 'other'; if(o.userData.kind==='terrain') return 'terrain'; if(o.userData.kind==='water') return 'water'; if(o.userData.kind==='tree'||o.userData.kind==='rock') return 'objects'; return 'other'; }
    function mapItems(){ return items.filter(function(o){ return ['terrain','water','objects'].indexOf(catOf(o))>-1; }); }
    function counts(){ var c={terrain:0,water:0,objects:0}; mapItems().forEach(function(o){ c[catOf(o)]++; }); return c; }
    function showCat(cat){ mapItems().forEach(function(o){ o.visible = (cat==='all' || catOf(o)===cat); }); var c=counts(); status.textContent='Showing '+(cat==='all'?'all map layers':cat)+' — terrain '+c.terrain+', objects '+c.objects+', water '+c.water+'.'; refreshChrome(); }
    var cycle={terrain:0,water:0,objects:0};
    function selectCat(cat){ var list=mapItems().filter(function(o){ return catOf(o)===cat; }); if(!list.length){ status.textContent='No '+cat+' placed yet.'; return; } var o=list[cycle[cat]%list.length]; cycle[cat]++; o.visible=true; select(o); status.textContent='Selected '+cat+': '+(o.userData.name||cat)+' ('+(cycle[cat])+' of '+list.length+').'; }
    mk('Show All', function(){ showCat('all'); });
    mk('Terrain Only', function(){ showCat('terrain'); });
    mk('Objects Only', function(){ showCat('objects'); });
    mk('Water Only', function(){ showCat('water'); });
    mk('Select Terrain', function(){ selectCat('terrain'); });
    mk('Select Object', function(){ selectCat('objects'); });
    mk('Select Water', function(){ selectCat('water'); });
  })();
