
(function(){
'use strict';
let BW=1600;const BH=900,SECTION_WIDTH=1600,MAX_BOARD_WIDTH=16000,BUCKET='classroom-assets',MAX_FILE=100*1024*1024;
let canvas,ctx,toolbar,stage,channel,mapInstance=null,mapMarker=null;
let operations=[],redo=[],activeTool='pen',colour='#172033',width=4,bg='plain',draft=null,drawing=false;
let resources=[],activeResource=null;

const canTeach=()=>isAdmin()||hasPermission('whiteboard');
const room=()=>state.liveRoomId||'global-classroom';
const el=id=>document.getElementById(id);
const tell=(m,t)=>toast(m,t||'ok');
const setStatus=m=>{const n=el('classroomBoardStatus');if(n)n.textContent=m;};
const escapeName=s=>String(s||'Classroom resource').replace(/[<>]/g,'').slice(0,180);

function loadScript(src){
 return new Promise((resolve,reject)=>{
  const found=Array.from(document.scripts).find(x=>x.src===src);
  if(found){if(found.dataset.loaded==='1')return resolve();found.addEventListener('load',resolve,{once:true});found.addEventListener('error',reject,{once:true});return;}
  const s=document.createElement('script');s.src=src;s.onload=()=>{s.dataset.loaded='1';resolve();};s.onerror=reject;document.head.appendChild(s);
 });
}
async function broadcast(event,payload){
 if(!channel)return;
 try{await channel.send({type:'broadcast',event,payload});}
 catch(error){console.error('Classroom broadcast failed:',error);}
}
function position(e){
 const r=canvas.getBoundingClientRect();
 return {x:(e.clientX-r.left)/r.width*BW,y:(e.clientY-r.top)/r.height*BH};
}
function drawBackground(){
 ctx.fillStyle='#fff';ctx.fillRect(0,0,BW,BH);
 if(bg==='plain'){
  ctx.save();ctx.strokeStyle='#e5eaf0';ctx.lineWidth=3;
  for(let x=SECTION_WIDTH;x<BW;x+=SECTION_WIDTH){ctx.beginPath();ctx.moveTo(x,0);ctx.lineTo(x,BH);ctx.stroke();}
  ctx.restore();return;
 }
 ctx.save();ctx.strokeStyle=bg==='darkgrid'?'#334155':'#dbe4ee';ctx.fillStyle=ctx.strokeStyle;ctx.lineWidth=1;
 if(bg==='dots'){
  for(let x=20;x<BW;x+=32)for(let y=20;y<BH;y+=32){ctx.beginPath();ctx.arc(x,y,1.5,0,Math.PI*2);ctx.fill();}
 }else{
  const step=bg==='graph'?40:50;
  for(let x=0;x<=BW;x+=step){ctx.beginPath();ctx.moveTo(x,0);ctx.lineTo(x,BH);ctx.stroke();}
  for(let y=0;y<=BH;y+=step){ctx.beginPath();ctx.moveTo(0,y);ctx.lineTo(BW,y);ctx.stroke();}
  if(bg==='graph'){ctx.strokeStyle='#94a3b8';ctx.lineWidth=2;ctx.beginPath();ctx.moveTo(BW/2,0);ctx.lineTo(BW/2,BH);ctx.moveTo(0,BH/2);ctx.lineTo(BW,BH/2);ctx.stroke();}
 }
 ctx.restore();
}
function drawGraph(op){
 if(!window.math)return;
 const l=op.left||160,t=op.top||100,w=op.graphWidth||1100,h=op.graphHeight||650;
 const xmin=op.xMin??-10,xmax=op.xMax??10,ymin=op.yMin??-8,ymax=op.yMax??8;
 const X=x=>l+(x-xmin)/(xmax-xmin)*w,Y=y=>t+(ymax-y)/(ymax-ymin)*h;
 ctx.save();ctx.globalCompositeOperation='source-over';ctx.globalAlpha=1;
 ctx.fillStyle='#fff';ctx.fillRect(l,t,w,h);ctx.strokeStyle='#d1d5db';ctx.lineWidth=1;
 for(let x=Math.ceil(xmin);x<=xmax;x++){ctx.beginPath();ctx.moveTo(X(x),t);ctx.lineTo(X(x),t+h);ctx.stroke();}
 for(let y=Math.ceil(ymin);y<=ymax;y++){ctx.beginPath();ctx.moveTo(l,Y(y));ctx.lineTo(l+w,Y(y));ctx.stroke();}
 ctx.strokeStyle='#334155';ctx.lineWidth=2;ctx.beginPath();ctx.moveTo(X(0),t);ctx.lineTo(X(0),t+h);ctx.moveTo(l,Y(0));ctx.lineTo(l+w,Y(0));ctx.stroke();
 ctx.fillStyle='#334155';ctx.font='18px Arial';ctx.fillText('x',l+w-18,Y(0)-8);ctx.fillText('y',X(0)+8,t+18);
 ctx.strokeStyle=op.colour||'#2563eb';ctx.lineWidth=op.width||4;ctx.beginPath();let started=false;
 for(let px=0;px<=w;px+=2){
  const x=xmin+px/w*(xmax-xmin);let y;
  try{y=window.math.evaluate(op.expression,{x});}catch(e){y=NaN;}
  if(typeof y!=='number'||!Number.isFinite(y)||y<ymin-100||y>ymax+100){started=false;continue;}
  if(!started){ctx.moveTo(X(x),Y(y));started=true;}else ctx.lineTo(X(x),Y(y));
 }
 ctx.stroke();ctx.restore();
}
function drawOperation(op){
 if(!op)return;
 ctx.save();ctx.lineCap='round';ctx.lineJoin='round';ctx.strokeStyle=op.colour||'#172033';ctx.fillStyle=op.colour||'#172033';ctx.lineWidth=op.width||4;
 if(op.mode==='eraser')ctx.globalCompositeOperation='destination-out';
 if(op.mode==='highlighter')ctx.globalAlpha=.28;
 if(op.type==='path'){
  if(!op.points||!op.points.length){ctx.restore();return;}
  ctx.beginPath();ctx.moveTo(op.points[0].x,op.points[0].y);
  for(let i=1;i<op.points.length;i++)ctx.lineTo(op.points[i].x,op.points[i].y);
  if(op.points.length===1)ctx.lineTo(op.points[0].x+.1,op.points[0].y+.1);
  ctx.stroke();
 }else if(op.type==='line'||op.type==='arrow'){
  const a=op.start,b=op.end;ctx.beginPath();ctx.moveTo(a.x,a.y);ctx.lineTo(b.x,b.y);ctx.stroke();
  if(op.type==='arrow'){const angle=Math.atan2(b.y-a.y,b.x-a.x),head=20;ctx.beginPath();ctx.moveTo(b.x,b.y);ctx.lineTo(b.x-head*Math.cos(angle-.5),b.y-head*Math.sin(angle-.5));ctx.moveTo(b.x,b.y);ctx.lineTo(b.x-head*Math.cos(angle+.5),b.y-head*Math.sin(angle+.5));ctx.stroke();}
 }else if(op.type==='rect'){ctx.strokeRect(op.start.x,op.start.y,op.end.x-op.start.x,op.end.y-op.start.y);}
 else if(op.type==='ellipse'){const x=(op.start.x+op.end.x)/2,y=(op.start.y+op.end.y)/2;ctx.beginPath();ctx.ellipse(x,y,Math.abs(op.end.x-op.start.x)/2,Math.abs(op.end.y-op.start.y)/2,0,0,Math.PI*2);ctx.stroke();}
 else if(op.type==='text'){ctx.globalCompositeOperation='source-over';ctx.globalAlpha=1;ctx.font=(op.fontSize||34)+'px Arial';ctx.textBaseline='top';String(op.text||'').split('\n').forEach((line,i)=>ctx.fillText(line,op.start.x,op.start.y+i*(op.fontSize||34)*1.25));}
 else if(op.type==='graph')drawGraph(op);
 ctx.restore();
}
function render(){if(!ctx)return;drawBackground();operations.forEach(drawOperation);if(draft)drawOperation(draft);}
function sendSnapshot(){broadcast('classroom-board',{type:'snapshot',operations:operations,boardWidth:BW});}
function syncCanvasDisplaySize(){
 if(!canvas)return;const wrap=canvas.parentElement;if(!wrap)return;
 let baseWidth=wrap.clientWidth||1600;const card=canvas.closest('.classroom-board-card');
 if(card&&(document.fullscreenElement===card||card.classList.contains('classroom-expanded'))&&wrap.clientHeight>0)baseWidth=Math.min(baseWidth,wrap.clientHeight*16/9);
 baseWidth=Math.max(320,baseWidth);
 canvas.style.width=(baseWidth*(BW/SECTION_WIDTH))+'px';canvas.style.height=(baseWidth*9/16)+'px';
}
function setBoardWidth(nextWidth,announce=false,scrollToEnd=false){
 const next=Math.max(SECTION_WIDTH,Math.min(MAX_BOARD_WIDTH,Math.ceil(Number(nextWidth)/SECTION_WIDTH)*SECTION_WIDTH));
 if(next===BW){if(scrollToEnd&&canvas?.parentElement)canvas.parentElement.scrollLeft=canvas.parentElement.scrollWidth;return;}
 BW=next;if(canvas){canvas.width=BW;ctx=canvas.getContext('2d');syncCanvasDisplaySize();render();}
 if(announce)broadcast('classroom-board',{type:'resize',boardWidth:BW});
 if(scrollToEnd&&canvas?.parentElement)canvas.parentElement.scrollLeft=canvas.parentElement.scrollWidth;
 setStatus('Shared board: '+(BW/SECTION_WIDTH)+' side-by-side sections');
}
function commit(op){operations.push(op);redo=[];drawOperation(op);broadcast('classroom-board',{type:'operation',operation:op});}
function setTool(t){activeTool=t;toolbar.querySelectorAll('[data-tool]').forEach(b=>b.classList.toggle('tool-active',b.dataset.tool===t));canvas.style.cursor=t==='text'?'text':t==='eraser'?'cell':'crosshair';}
function button(label,action,extra){return '<button type="button" class="btn '+(extra||'')+'" data-action="'+action+'">'+label+'</button>';}
function buildToolbar(){
 toolbar=el('classroomToolbar');if(!toolbar)return;
 if(!canTeach()){toolbar.innerHTML='<span class="muted small">You are viewing the tutor’s shared whiteboard. The tutor controls drawing and annotations.</span>';const a=el('boardAccessLabel');if(a)a.textContent='View only';return;}
 toolbar.innerHTML=
 '<div>'+button('✏️ Pen','tool-pen','tool-active')+button('🖍️ Highlighter','tool-highlighter')+button('▱ Eraser','tool-eraser')+button('↗ Line','tool-line')+button('▭ Rectangle','tool-rect')+button('◯ Ellipse','tool-ellipse')+button('➤ Arrow','tool-arrow')+button('T Text','tool-text')+'</div>'+
 '<span class="tool-separator"></span><label class="small">Colour <input id="classroomColour" type="color" value="#172033"></label>'+
 '<label class="small">Size <input id="classroomWidth" type="range" min="1" max="32" value="4"></label>'+
 '<select id="classroomBackground" aria-label="Board background"><option value="plain">Plain</option><option value="grid">Grid</option><option value="graph">Graph paper</option><option value="dots">Dots</option></select>'+
 '<span class="tool-separator"></span>'+button('↶ Undo','undo')+button('↷ Redo','redo')+button('Clear','clear','danger')+button('📈 Plot graph','graph','purple')+
 '<span class="tool-separator"></span>'+button('🗺️ Map','map')+button('📎 Import files','import','success')+button('＋ Extend right','extend')+button('⬇ Save board','save')+
 '<input id="classroomFileInput" type="file" hidden multiple accept=".pdf,.ppt,.pptx,.xls,.xlsx,.csv,.doc,.docx,.txt,image/*,audio/*,video/*">';
 toolbar.addEventListener('click',toolbarClick);
 toolbar.addEventListener('input',e=>{if(e.target.id==='classroomColour')colour=e.target.value;if(e.target.id==='classroomWidth')width=Number(e.target.value)||4;});
 toolbar.addEventListener('change',e=>{if(e.target.id==='classroomBackground'){bg=e.target.value;render();}if(e.target.id==='classroomFileInput')handleFiles(e.target.files);});
}
async function toolbarClick(e){
 const b=e.target.closest('button');if(!b)return;const a=b.dataset.action;
 if(a&&a.indexOf('tool-')===0){setTool(a.slice(5));return;}
 if(a==='undo'&&operations.length){redo.push(operations.pop());render();sendSnapshot();}
 if(a==='redo'&&redo.length){operations.push(redo.pop());render();sendSnapshot();}
 if(a==='clear'&&confirm('Clear the shared whiteboard for everyone?')){operations=[];redo=[];render();sendSnapshot();}
 if(a==='graph')await addGraph();
 if(a==='map')toggleMap();
 if(a==='extend'){
  if(BW>=MAX_BOARD_WIDTH){tell('The board has reached this browser canvas maximum.','err');return;}
  setBoardWidth(BW+SECTION_WIDTH,true,true);
 }
 if(a==='import')el('classroomFileInput')?.click();
 if(a==='save'){const link=document.createElement('a');link.download='mboineki-classroom-whiteboard.png';link.href=canvas.toDataURL('image/png');link.click();}
}
async function addGraph(){
 try{
  if(!window.math)await loadScript('https://cdn.jsdelivr.net/npm/mathjs@14.8.1/lib/browser/math.js');
  const expression=prompt('Enter an equation in x, e.g. sin(x), x^2, 2*x+1 or sqrt(x):','sin(x)');
  if(!expression)return;
  window.math.evaluate(expression,{x:1});
  commit({type:'graph',expression:expression,colour:colour,width:width,left:160,top:100,graphWidth:1100,graphHeight:650,xMin:-10,xMax:10,yMin:-8,yMax:8});
 }catch(error){console.error(error);tell('Could not plot that expression. Check the equation and try again.','err');}
}
function pointerDown(e){
 if(!canTeach())return;e.preventDefault();canvas.setPointerCapture?.(e.pointerId);drawing=true;const p=position(e);
 if(activeTool==='text'){const text=prompt('Enter text for the board:');if(text)commit({type:'text',start:p,text:text,colour:colour,width:width,fontSize:Math.max(24,width*8)});drawing=false;return;}
 if(activeTool==='pen'||activeTool==='highlighter'||activeTool==='eraser')draft={type:'path',mode:activeTool==='pen'?'pen':activeTool,points:[p],colour:colour,width:activeTool==='eraser'?width*3:width};
 else draft={type:activeTool,start:p,end:p,colour:colour,width:width};
 render();
}
function pointerMove(e){if(!drawing||!draft)return;const p=position(e);if(draft.points)draft.points.push(p);else draft.end=p;render();}
function pointerUp(){if(!drawing)return;drawing=false;if(draft){commit(draft);draft=null;render();}}
function receiveBoard(message){
 const p=message?.payload;if(!p)return;
 if(p.type==='resize'&&p.boardWidth){setBoardWidth(p.boardWidth,false,false);}
 if(p.type==='operation'&&p.operation){operations.push(p.operation);redo=[];render();}
 if(p.type==='snapshot'&&Array.isArray(p.operations)){if(p.boardWidth)setBoardWidth(p.boardWidth,false,false);operations=p.operations;redo=[];render();}
}
function initRealtime(){
 channel=state.mediaChannel;if(!channel)return;
 channel.on('broadcast',{event:'classroom-board'},receiveBoard);
 channel.on('presence',{event:'join'},payload=>{
  if(!canTeach())return;
  if((payload?.newPresences||[]).length)setTimeout(()=>{sendSnapshot();sendResourceSnapshot();},350);
 });
 channel.on('broadcast',{event:'classroom-resource'},message=>receiveResource(message?.payload));
 channel.on('broadcast',{event:'classroom-map-view'},message=>receiveMapView(message?.payload));
 channel.on('broadcast',{event:'classroom-resource-snapshot'},message=>{
  const list=message?.payload?.resources;if(Array.isArray(list))list.forEach(receiveResource);
 });
}
function initMboinekiClassroomBoard(){
 canvas=el('whiteboardCanvas');if(!canvas)return;ctx=canvas.getContext('2d');stage=el('classroomResourceStage');if(!ctx)return;
 buildToolbar();syncCanvasDisplaySize();render();canvas.onpointerdown=pointerDown;canvas.onpointermove=pointerMove;canvas.onpointerup=pointerUp;canvas.onpointercancel=pointerUp;canvas.onlostpointercapture=pointerUp;
 window.addEventListener('resize',syncCanvasDisplaySize);initBoardExpansion();initRealtime();initMapControls();
 if(!canTeach())setStatus('Viewing the tutor’s shared board');else setStatus('You can draw and share with everyone in this live room');
}
function initBoardExpansion(){
 const card=canvas.closest('.classroom-board-card'),button=el('classroomExpandBtn');if(!card||!button)return;
 const sync=()=>{
  const expanded=document.fullscreenElement===card||card.classList.contains('classroom-expanded');
  button.textContent=expanded?'⤢ Exit full screen':'⛶ Expand board';
  button.setAttribute('aria-pressed',String(expanded));
  button.setAttribute('aria-label',expanded?'Exit full-screen whiteboard':'Expand whiteboard to full screen');
  setTimeout(()=>{syncCanvasDisplaySize();if(mapInstance)mapInstance.invalidateSize();},120);
 };
 button.addEventListener('click',async()=>{
  try{
   if(document.fullscreenElement===card){await document.exitFullscreen();}
   else if(document.fullscreenElement){await document.exitFullscreen();if(card.requestFullscreen)await card.requestFullscreen();else card.classList.add('classroom-expanded');}
   else if(card.requestFullscreen){await card.requestFullscreen();}
   else card.classList.toggle('classroom-expanded');
  }catch(error){console.warn('Fullscreen API unavailable; using expanded layout:',error);card.classList.toggle('classroom-expanded');}
  sync();
 });
 document.addEventListener('fullscreenchange',sync);
 sync();
}
function initMapControls(){
 const panel=el('classroomMapPanel');
 el('classroomMapCloseBtn')?.addEventListener('click',()=>panel?.classList.add('hidden'));
 el('classroomMapSearchBtn')?.addEventListener('click',searchMap);
 el('classroomMapSearch')?.addEventListener('keydown',e=>{if(e.key==='Enter')searchMap();});
}
async function toggleMap(){
 const panel=el('classroomMapPanel');if(!panel)return;panel.classList.toggle('hidden');if(panel.classList.contains('hidden'))return;
 try{
  if(!window.L)await loadScript('https://unpkg.com/leaflet@1.9.4/dist/leaflet.js');
  if(!mapInstance){mapInstance=L.map('classroomMap').setView([0.3476,32.5825],7);L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png',{maxZoom:19,attribution:'&copy; OpenStreetMap contributors'}).addTo(mapInstance);mapMarker=L.marker([0.3476,32.5825]).addTo(mapInstance).bindPopup('Kampala, Uganda');}
  setTimeout(()=>mapInstance.invalidateSize(),100);
 }catch(error){console.error(error);tell('The map could not be loaded. Check your internet connection.','err');}
}
async function searchMap(){
 const query=el('classroomMapSearch')?.value.trim();if(!query)return;
 try{
  if(!mapInstance)await toggleMap();
  const response=await fetch('https://nominatim.openstreetmap.org/search?format=jsonv2&limit=1&q='+encodeURIComponent(query),{headers:{Accept:'application/json'}});
  if(!response.ok)throw Error('Map search failed');const result=await response.json();
  if(!result.length){tell('No matching place was found.','err');return;}
  const p=result[0],lat=Number(p.lat),lon=Number(p.lon);mapInstance.setView([lat,lon],13);mapMarker.setLatLng([lat,lon]).bindPopup(escapeName(p.display_name)).openPopup();
  broadcast('classroom-map-view',{lat:lat,lon:lon,label:escapeName(p.display_name)});
 }catch(error){console.error(error);tell('Could not search the map. Please try again.','err');}
}
function makeResourceView(payload){
 const wrap=document.createElement('div'),head=document.createElement('div'),title=document.createElement('strong'),actions=document.createElement('div'),download=document.createElement('a'),close=document.createElement('button'),view=document.createElement('div');
 wrap.className='classroom-resource';head.className='classroom-resource-head';actions.className='row wrap';view.className='classroom-resource-view';
 title.textContent=escapeName(payload.name);download.className='btn';download.textContent='Download original';download.href=payload.url;download.target='_blank';download.rel='noopener';download.download=payload.name;
 close.className='btn';close.type='button';close.textContent='Close';close.onclick=()=>{stage.innerHTML='<div class="classroom-empty-stage">Select a resource or import another file to present it.</div>';activeResource=null;};
 actions.append(download,close);head.append(title,actions);wrap.append(head,view);stage.replaceChildren(wrap);return view;
}
function addResourceChip(payload){
 let list=stage.querySelector('.classroom-resource-list');if(!list){list=document.createElement('div');list.className='classroom-resource-list';stage.append(list);}
 const chip=document.createElement('button');chip.type='button';chip.className='classroom-resource-chip';chip.textContent=escapeName(payload.name);chip.onclick=()=>presentResource(payload);list.append(chip);
}
async function presentResource(payload){
 if(!payload?.url||!stage)return;activeResource=payload;const view=makeResourceView(payload),mime=payload.mime||'',name=payload.name||'';
 try{
  if(mime==='application/pdf'||/\.pdf$/i.test(name))await renderPdf(payload.url,view);
  else if(mime.startsWith('image/')){const img=document.createElement('img');img.src=payload.url;img.alt=name;view.append(img);}
  else if(mime.startsWith('video/')){const video=document.createElement('video');video.src=payload.url;video.controls=true;video.playsInline=true;view.append(video);}
  else if(mime.startsWith('audio/')){const audio=document.createElement('audio');audio.src=payload.url;audio.controls=true;view.append(audio);}
  else if(/\.(xlsx|xls|csv)$/i.test(name))await renderSpreadsheet(payload.url,view);
  else if(/\.pptx?$/i.test(name)){const frame=document.createElement('iframe');frame.src='https://view.officeapps.live.com/op/embed.aspx?src='+encodeURIComponent(payload.url);frame.title=name;view.append(frame);}
  else if(/\.docx$/i.test(name))await renderDocument(payload.url,view);
  else if(/\.doc$/i.test(name)){const frame=document.createElement('iframe');frame.src='https://view.officeapps.live.com/op/embed.aspx?src='+encodeURIComponent(payload.url);frame.title=name;view.append(frame);}
  else if(/\.txt$/i.test(name)){const response=await fetch(payload.url),pre=document.createElement('pre');pre.style.whiteSpace='pre-wrap';pre.style.textAlign='left';pre.textContent=await response.text();view.append(pre);}
  else{const p=document.createElement('p');p.textContent='This file is available to download and open in a compatible application.';view.append(p);}
  if(!resources.some(r=>r.path===payload.path))resources.push(payload);addResourceChip(payload);
 }catch(error){console.error('Resource preview failed:',error);const p=document.createElement('p');p.textContent='The upload succeeded, but the preview could not be displayed. Download the original file to view it.';view.append(p);}
}
async function renderPdf(url,view){
 await loadScript('https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174/pdf.min.js');
 pdfjsLib.GlobalWorkerOptions.workerSrc='https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174/pdf.worker.min.js';
 const pdf=await pdfjsLib.getDocument({url:url}).promise,controls=document.createElement('div'),label=document.createElement('span'),prev=document.createElement('button'),next=document.createElement('button'),pageCanvas=document.createElement('canvas');
 let current=1;controls.className='row wrap';prev.className='btn';next.className='btn';prev.type='button';next.type='button';prev.textContent='Previous page';next.textContent='Next page';label.className='muted';pageCanvas.className='classroom-pdf-page';
 controls.append(prev,label,next);view.append(controls,pageCanvas);
 const renderPage=async n=>{current=Math.max(1,Math.min(pdf.numPages,n));const page=await pdf.getPage(current),viewport=page.getViewport({scale:1.2});pageCanvas.width=viewport.width;pageCanvas.height=viewport.height;label.textContent='Page '+current+' of '+pdf.numPages;prev.disabled=current===1;next.disabled=current===pdf.numPages;await page.render({canvasContext:pageCanvas.getContext('2d'),viewport:viewport}).promise;};
 prev.onclick=()=>renderPage(current-1);next.onclick=()=>renderPage(current+1);await renderPage(1);
}
async function renderSpreadsheet(url,view){
 await loadScript('https://cdn.jsdelivr.net/npm/xlsx@0.18.5/dist/xlsx.full.min.js');
 const response=await fetch(url),book=XLSX.read(await response.arrayBuffer(),{type:'array'}),tabs=document.createElement('div'),tableWrap=document.createElement('div');tabs.className='row wrap';view.append(tabs,tableWrap);
 const show=name=>{tableWrap.replaceChildren();const rows=XLSX.utils.sheet_to_json(book.Sheets[name],{header:1,defval:'',blankrows:false}).slice(0,200),table=document.createElement('table');rows.forEach((row,ri)=>{const tr=document.createElement('tr');row.slice(0,24).forEach(value=>{const cell=document.createElement(ri===0?'th':'td');cell.textContent=String(value??'');tr.append(cell);});table.append(tr);});tableWrap.append(table);};
 book.SheetNames.forEach((name,i)=>{const b=document.createElement('button');b.className='btn';b.type='button';b.textContent=name;b.onclick=()=>show(name);tabs.append(b);if(i===0)show(name);});
}
async function renderDocument(url,view){
 await loadScript('https://cdnjs.cloudflare.com/ajax/libs/mammoth/1.8.0/mammoth.browser.min.js');
 const response=await fetch(url),result=await mammoth.convertToHtml({arrayBuffer:await response.arrayBuffer()}),article=document.createElement('article');article.style.textAlign='left';article.style.background='white';article.style.color='#111';article.style.padding='18px';
 const parsed=new DOMParser().parseFromString(result.value,'text/html'),allowed=new Set(['P','H1','H2','H3','H4','UL','OL','LI','STRONG','EM','B','I','U','TABLE','THEAD','TBODY','TR','TD','TH','BR','A','BLOCKQUOTE']);
 const copyNode=(node,parent)=>{if(node.nodeType===Node.TEXT_NODE){parent.appendChild(document.createTextNode(node.nodeValue||''));return;}if(node.nodeType!==Node.ELEMENT_NODE)return;const tag=node.tagName.toUpperCase(),target=allowed.has(tag)?document.createElement(tag):parent;if(target!==parent)parent.appendChild(target);if(tag==='A'&&target!==parent){const href=node.getAttribute('href')||'';if(href.startsWith('https://')||href.startsWith('http://')){target.href=href;target.rel='noopener noreferrer';target.target='_blank';}}Array.from(node.childNodes).forEach(child=>copyNode(child,target));};
 Array.from(parsed.body.childNodes).forEach(node=>copyNode(node,article));view.append(article);
}
async function handleFiles(fileList){
 const files=Array.from(fileList||[]);if(!files.length)return;
 if(!canTeach()){tell('Only the tutor or administrator can import lesson materials.','err');return;}
 if(!state.mediaChannel){tell('Connect to the live classroom before importing files.','err');return;}
 for(const file of files){
  if(file.size>MAX_FILE){tell(file.name+' is larger than the 100 MB limit.','err');continue;}
  try{
   setStatus('Uploading '+file.name+'…');
   const safe=file.name.replace(/[^a-zA-Z0-9._-]/g,'_'),path=room()+'/'+state.authUser.id+'/'+Date.now()+'-'+safe;
   const upload=await sb.storage.from(BUCKET).upload(path,file,{cacheControl:'3600',upsert:false,contentType:file.type||'application/octet-stream'});
   if(upload.error)throw upload.error;
   const signed=await sb.storage.from(BUCKET).createSignedUrl(path,21600);if(signed.error)throw signed.error;
   const payload={name:file.name,mime:file.type||'application/octet-stream',path:path,url:signed.data.signedUrl,size:file.size,uploadedBy:state.profile?.name||state.authUser.email};
   resources.push(payload);await broadcast('classroom-resource',payload);await presentResource(payload);setStatus('Shared: '+file.name);
  }catch(error){console.error('Classroom upload failed:',error);tell('Could not upload '+file.name+'. Apply the classroom storage SQL migration and try again.','err');}
 }
}
function receiveResource(payload){
 if(!payload?.url||!payload?.name)return;
 if(!resources.some(r=>r.path===payload.path))resources.push(payload);
 presentResource(payload);
}
async function receiveMapView(payload){
 if(!payload||!Number.isFinite(Number(payload.lat))||!Number.isFinite(Number(payload.lon)))return;
 try{
  const panel=el('classroomMapPanel');if(panel)panel.classList.remove('hidden');
  if(!window.L)await loadScript('https://unpkg.com/leaflet@1.9.4/dist/leaflet.js');
  if(!mapInstance){mapInstance=L.map('classroomMap').setView([0.3476,32.5825],7);L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png',{maxZoom:19,attribution:'&copy; OpenStreetMap contributors'}).addTo(mapInstance);mapMarker=L.marker([0.3476,32.5825]).addTo(mapInstance);}
  mapInstance.setView([Number(payload.lat),Number(payload.lon)],13);mapMarker.setLatLng([Number(payload.lat),Number(payload.lon)]).bindPopup(escapeName(payload.label||'Shared map location')).openPopup();setTimeout(()=>mapInstance.invalidateSize(),100);
 }catch(error){console.warn('Shared map view could not be displayed:',error);}
}
function sendResourceSnapshot(){if(resources.length)broadcast('classroom-resource-snapshot',{resources:resources.slice(-30)});}
window.initMboinekiClassroomBoard=initMboinekiClassroomBoard;
})();
