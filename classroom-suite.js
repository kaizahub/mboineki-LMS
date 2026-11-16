
(function(){
'use strict';
let BW=1600,BH=1200;const SECTION_WIDTH=1600,MAX_BOARD_WIDTH=16000,MAX_BOARD_HEIGHT=9000,MAX_BOARD_PIXELS=32000000,BUCKET='classroom-assets',MAX_FILE=100*1024*1024;
let canvas,ctx,toolbar,stage,channel,mapInstance=null,mapMarker=null,documentEditor=null,documentSyncTimer=null,graphPanel=null,pendingRemoteDocument=null,documentLastLocalEditAt=0;
let operations=[],redo=[],activeTool='none',colour='#172033',width=4,bg='plain',draft=null,drawing=false;
let resources=[],activeResource=null,remoteDrafts=new Map(),imageCache=new Map(),activeDraftId=null,lastBoardPoint={x:180,y:140},selectedOperationIndex=-1,clipboardOperation=null,participantsPanel=null;

const canTeach=()=>isAdmin()||isTutor()||hasPermission('whiteboard');
const canCollaborate=()=>!!(state.authUser?.id||state.profile?.id)&&!isDisabled();
const room=()=>`${state.profile?.school_id||state.activeSchoolId||'platform'}/${state.liveRoomId||'global-classroom'}`;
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
let channelReady=false;
const boardSessionId=crypto.randomUUID?.()||('board-'+Date.now()+'-'+Math.random().toString(36).slice(2));
async function broadcast(event,payload){
 if(!channel||!channelReady)return;
 try{await channel.send({type:'broadcast',event,payload});}
 catch(error){console.error('Classroom broadcast failed:',error);}
}
async function trackBoardPresence(){
 if(!channel||!channelReady)return;
 try{
  const result=await channel.track({
   sessionId:boardSessionId,
   userId:currentUserId(),
   name:state.profile?.name||state.authUser?.email||'Participant',
   role:currentRole(),
   location:state.classroomLocation||null
  });
  if(result&&result!=='ok')console.warn('Classroom board presence status:',result);
 }catch(error){console.warn('Could not update classroom board presence:',error);}
}
function position(e){
 const r=canvas.getBoundingClientRect();
 return {x:(e.clientX-r.left)/r.width*BW,y:(e.clientY-r.top)/r.height*BH};
}
function drawBackground(){
 ctx.clearRect(0,0,BW,BH);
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
 if(!(xmax>xmin&&ymax>ymin))return;
 const X=x=>l+(x-xmin)/(xmax-xmin)*w,Y=y=>t+(ymax-y)/(ymax-ymin)*h;
 ctx.save();ctx.globalCompositeOperation='source-over';ctx.globalAlpha=1;
 ctx.fillStyle='#fff';ctx.fillRect(l,t,w,h);ctx.strokeStyle='#e2e8f0';ctx.lineWidth=1;
 const xStep=Math.max(0.0001,Math.pow(10,Math.floor(Math.log10((xmax-xmin)/20))));
 const yStep=Math.max(0.0001,Math.pow(10,Math.floor(Math.log10((ymax-ymin)/16))));
 for(let x=Math.ceil(xmin/xStep)*xStep;x<=xmax;x+=xStep){ctx.beginPath();ctx.moveTo(X(x),t);ctx.lineTo(X(x),t+h);ctx.stroke();}
 for(let y=Math.ceil(ymin/yStep)*yStep;y<=ymax;y+=yStep){ctx.beginPath();ctx.moveTo(l,Y(y));ctx.lineTo(l+w,Y(y));ctx.stroke();}
 ctx.strokeStyle='#334155';ctx.lineWidth=2;ctx.beginPath();if(xmin<=0&&xmax>=0){ctx.moveTo(X(0),t);ctx.lineTo(X(0),t+h);}if(ymin<=0&&ymax>=0){ctx.moveTo(l,Y(0));ctx.lineTo(l+w,Y(0));}ctx.stroke();
 ctx.fillStyle='#334155';ctx.font='16px Arial';ctx.fillText('x',l+w-18,(ymin<=0&&ymax>=0?Y(0)-8:t+h-8));ctx.fillText('y',(xmin<=0&&xmax>=0?X(0)+8:l+8),t+18);
 const expressions=Array.isArray(op.expressions)&&op.expressions.length?op.expressions:[op.expression||'x'];
 const palette=['#2563eb','#dc2626','#059669','#9333ea','#ea580c','#0891b2','#be123c','#4f46e5','#65a30d','#c026d3','#0f766e','#b45309'];
 expressions.slice(0,12).forEach((expression,index)=>{
  ctx.strokeStyle=palette[index%palette.length];ctx.lineWidth=op.width||4;ctx.beginPath();let started=false;
  for(let px=0;px<=w;px+=2){
   const x=xmin+px/w*(xmax-xmin);let y;
   try{y=window.math.evaluate(expression,{x});}catch(e){y=NaN;}
   if(typeof y!=='number'||!Number.isFinite(y)||y<ymin-100||y>ymax+100){started=false;continue;}
   if(!started){ctx.moveTo(X(x),Y(y));started=true;}else ctx.lineTo(X(x),Y(y));
  }
  ctx.stroke();
 });
 ctx.restore();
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
 else if(op.type==='image'){
  let img=imageCache.get(op.src);
  if(!img){img=new Image();img.crossOrigin='anonymous';imageCache.set(op.src,img);img.onload=()=>render();img.onerror=()=>{imageCache.delete(op.src);};img.src=op.src;}
  if(img.complete&&img.naturalWidth){ctx.globalCompositeOperation='source-over';ctx.globalAlpha=1;ctx.drawImage(img,op.start.x,op.start.y,op.imageWidth||420,op.imageHeight||300);}
 }
 ctx.restore();
}
function render(){if(!ctx)return;drawBackground();operations.forEach(drawOperation);remoteDrafts.forEach(drawOperation);if(draft)drawOperation(draft);if(selectedOperationIndex>=0&&operations[selectedOperationIndex])drawSelection(operations[selectedOperationIndex]);}
function drawSelection(op){const b=operationBounds(op);if(!b)return;ctx.save();ctx.strokeStyle='#2563eb';ctx.lineWidth=3;ctx.setLineDash([10,7]);ctx.strokeRect(b.x-10,b.y-10,b.w+20,b.h+20);ctx.restore();}
function operationBounds(op){if(!op)return null;let pts=[];if(op.points)pts=op.points;else if(op.start&&op.end)pts=[op.start,op.end];else if(op.start)pts=[op.start];if(!pts.length)return null;const xs=pts.map(p=>p.x),ys=pts.map(p=>p.y);let x=Math.min(...xs),y=Math.min(...ys),w=Math.max(...xs)-x,h=Math.max(...ys)-y;if(op.type==='text')h=Math.max(h,(String(op.text||'').split('\\n').length)*(op.fontSize||34)*1.25);if(op.type==='image'){w=op.imageWidth||420;h=op.imageHeight||300;}return{x,y,w:Math.max(w,28),h:Math.max(h,28)};}
function findOperationAt(point){for(let i=operations.length-1;i>=0;i--){const b=operationBounds(operations[i]);if(b&&point.x>=b.x-18&&point.x<=b.x+b.w+18&&point.y>=b.y-18&&point.y<=b.y+b.h+18)return i;}return -1;}
function cloneOperation(op){const copy=JSON.parse(JSON.stringify(op));if(copy.points)copy.points=copy.points.map(p=>({x:p.x+40,y:p.y+40}));if(copy.start)copy.start={x:copy.start.x+40,y:copy.start.y+40};if(copy.end)copy.end={x:copy.end.x+40,y:copy.end.y+40};return copy;}
function uniqueOperation(op){if(!op.id)op.id=(crypto.randomUUID?.()||('op-'+Date.now()+'-'+Math.random().toString(36).slice(2)));op.userId=op.userId||currentUserId();op.createdAt=op.createdAt||new Date().toISOString();return op;}
function sendSnapshot(){broadcast('classroom-board',{type:'snapshot',operations:operations,boardWidth:BW,boardHeight:BH,background:bg});if(documentEditor)broadcast('classroom-board',{type:'document',html:sanitizeEditorHtml(documentEditor.innerHTML)});}
function syncCanvasDisplaySize(){
 if(!canvas)return;const wrap=canvas.parentElement;if(!wrap)return;
 let baseWidth=wrap.clientWidth||1600;const card=canvas.closest('.classroom-board-card');
 if(card&&(document.fullscreenElement===card||card.classList.contains('classroom-expanded'))&&wrap.clientHeight>0)baseWidth=Math.min(baseWidth,wrap.clientHeight*SECTION_WIDTH/BH);
 baseWidth=Math.max(320,baseWidth);const scale=baseWidth/SECTION_WIDTH;
 const renderedWidth=baseWidth*(BW/SECTION_WIDTH),renderedHeight=BH*scale;
 canvas.style.width=renderedWidth+'px';canvas.style.height=renderedHeight+'px';canvas.style.background='transparent';
 const unified=canvas.closest('.classroom-unified-board');if(unified){unified.style.height=renderedHeight+'px';unified.style.minHeight=renderedHeight+'px';const page=unified.querySelector('.classroom-document-page');if(page){page.style.width=renderedWidth+'px';page.style.minHeight=renderedHeight+'px';}wrap.style.height=renderedHeight+'px';}
}
function setBoardWidth(nextWidth,announce=false,scrollToEnd=false){
 const safeMaxWidth=Math.max(SECTION_WIDTH,Math.min(MAX_BOARD_WIDTH,Math.floor(MAX_BOARD_PIXELS/(BH*SECTION_WIDTH))*SECTION_WIDTH));const next=Math.max(SECTION_WIDTH,Math.min(safeMaxWidth,Math.ceil(Number(nextWidth)/SECTION_WIDTH)*SECTION_WIDTH));
 if(next===BW){if(scrollToEnd&&canvas?.closest('.classroom-unified-board'))canvas.closest('.classroom-unified-board').scrollLeft=canvas.closest('.classroom-unified-board').scrollWidth;return;}
 BW=next;if(canvas){canvas.width=BW;canvas.height=BH;ctx=canvas.getContext('2d');syncCanvasDisplaySize();render();}
 if(announce)broadcast('classroom-board',{type:'resize',boardWidth:BW,boardHeight:BH});
 if(scrollToEnd&&canvas?.parentElement)canvas.parentElement.scrollLeft=canvas.parentElement.scrollWidth;
 setStatus('Shared board: '+(BW/SECTION_WIDTH)+' columns wide');
}
function setBoardHeight(nextHeight,announce=false,scrollToEnd=false){
 const safeMaxHeight=Math.max(900,Math.min(MAX_BOARD_HEIGHT,Math.floor(MAX_BOARD_PIXELS/(BW*900))*900));const next=Math.max(900,Math.min(safeMaxHeight,Math.ceil(Number(nextHeight)/900)*900));
 if(next===BH){if(scrollToEnd&&canvas?.closest('.classroom-unified-board'))canvas.closest('.classroom-unified-board').scrollTop=canvas.closest('.classroom-unified-board').scrollHeight;return;}
 BH=next;if(canvas){canvas.width=BW;canvas.height=BH;ctx=canvas.getContext('2d');syncCanvasDisplaySize();render();}
 if(announce)broadcast('classroom-board',{type:'resize',boardWidth:BW,boardHeight:BH});
 if(scrollToEnd&&canvas?.parentElement)canvas.parentElement.scrollTop=canvas.parentElement.scrollHeight;
 setStatus('Shared board: '+(BH/900)+' rows high');
}
function commit(op){if(!canCollaborate())return;uniqueOperation(op);operations.push(op);redo=[];selectedOperationIndex=-1;drawOperation(op);broadcast('classroom-board',{type:'operation',operation:op});}
function setTool(t){activeTool=t;toolbar?.querySelectorAll('[data-action^="tool-"]').forEach(b=>{const selected=b.dataset.action==='tool-'+t;b.classList.toggle('tool-active',selected);b.setAttribute('aria-pressed',selected?'true':'false');});if(canvas){canvas.style.cursor=t==='eraser'?'cell':t==='select'?'copy':t==='none'?'default':'crosshair';canvas.style.pointerEvents=t==='text'||t==='none'?'none':'auto';if(canvas.parentElement)canvas.parentElement.style.pointerEvents=t==='text'||t==='none'?'none':'auto';}if(documentEditor){documentEditor.style.pointerEvents=t==='text'?'auto':'none';documentEditor.setAttribute('aria-readonly',t==='text'?'false':'true');}if(t==='text'&&documentEditor)documentEditor.focus({preventScroll:true});if(t==='none')setStatus('Drawing tools are off. Select a tool when you want to write or draw.');else setStatus('Active whiteboard tool: '+t+'. Select it again to switch it off.');}
function button(label,action,extra){return '<button type="button" class="btn '+(extra||'')+'" data-action="'+action+'">'+label+'</button>';}
function buildToolbar(){
 toolbar=el('classroomToolbar');if(!toolbar)return;
 if(!canCollaborate()){toolbar.innerHTML='<span class="muted small">Sign in with an active learner or tutor account to collaborate on this board.</span>';return;}
 const moderation=canTeach()?button('↶ Undo','undo')+button('↷ Redo','redo')+button('Clear','clear','danger'):'';
 const imports=canTeach()?button('📎 Import files','import','success')+'<input id="classroomFileInput" type="file" hidden multiple accept=".pdf,.ppt,.pptx,.xls,.xlsx,.csv,.doc,.docx,.txt,image/*,audio/*,video/*">':'';
 toolbar.innerHTML=
 '<div>'+button('✏️ Pen','tool-pen')+button('🖍️ Highlighter','tool-highlighter')+button('▱ Eraser','tool-eraser')+button('↗ Line','tool-line')+button('▭ Rectangle','tool-rect')+button('◯ Ellipse','tool-ellipse')+button('➤ Arrow','tool-arrow')+button('T Text','tool-text')+button('↖ Select / copy','tool-select')+'</div>'+
 '<span class="tool-separator"></span><label class="small">Colour <input id="classroomColour" type="color" value="#172033"></label>'+
 '<label class="small">Size <input id="classroomWidth" type="range" min="1" max="32" value="4"></label>'+
 '<select id="classroomBackground" aria-label="Board background"><option value="plain">Plain</option><option value="grid">Grid</option><option value="graph">Graph paper</option><option value="dots">Dots</option></select>'+
 '<span class="tool-separator"></span>'+moderation+button('📈 Graphing tools','graph','purple')+button('🗺️ Map','map')+imports+button('＋ Extend right','extend')+button('↕ Extend down','extend-down')+button('⬇ Save board','save')+
 '<span class="muted small">Everyone in this room can write, draw, select, copy and paste</span>';
 toolbar.addEventListener('click',toolbarClick);
 toolbar.addEventListener('input',e=>{if(e.target.id==='classroomColour')colour=e.target.value;if(e.target.id==='classroomWidth')width=Number(e.target.value)||4;});
 toolbar.addEventListener('change',e=>{if(e.target.id==='classroomBackground'){bg=e.target.value;render();broadcast('classroom-board',{type:'background',background:bg});}if(e.target.id==='classroomFileInput')handleFiles(e.target.files);});
}
async function toolbarClick(e){
 const b=e.target.closest('button');if(!b)return;const a=b.dataset.action;
 if(a&&a.indexOf('tool-')===0){const requested=a.slice(5);setTool(activeTool===requested?'none':requested);return;}
 if(['undo','redo','clear'].includes(a)&&!canTeach()){tell('Only the tutor or administrator can manage the shared board history.','err');return;}
 if(a==='undo'&&operations.length){redo.push(operations.pop());selectedOperationIndex=-1;render();sendSnapshot();}
 if(a==='redo'&&redo.length){operations.push(redo.pop());selectedOperationIndex=-1;render();sendSnapshot();}
 if(a==='clear'&&confirm('Clear the shared whiteboard for everyone?')){operations=[];redo=[];selectedOperationIndex=-1;render();sendSnapshot();}
 if(a==='graph')toggleGraphPanel();
 if(a==='map')toggleMap();
 if(a==='extend'){
  if(!canCollaborate())return;
  if(BW>=MAX_BOARD_WIDTH||BW+SECTION_WIDTH>Math.floor(MAX_BOARD_PIXELS/(BH*SECTION_WIDTH))*SECTION_WIDTH){tell('The board has reached its safe canvas-size limit.','err');return;}
  setBoardWidth(BW+SECTION_WIDTH,true,true);
 }
 if(a==='extend-down'){
  if(!canCollaborate())return;
  if(BH>=MAX_BOARD_HEIGHT||BH+900>Math.floor(MAX_BOARD_PIXELS/(BW*900))*900){tell('The board has reached its safe canvas-size limit.','err');return;}
  setBoardHeight(BH+900,true,true);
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
 if(!canCollaborate())return;e.preventDefault();canvas.focus({preventScroll:true});canvas.setPointerCapture?.(e.pointerId);const p=position(e);lastBoardPoint=p;
 if(activeTool==='select'){selectedOperationIndex=findOperationAt(p);clipboardOperation=selectedOperationIndex>=0?JSON.parse(JSON.stringify(operations[selectedOperationIndex])):null;render();return;}
 drawing=true;activeDraftId=crypto.randomUUID?.()||('draft-'+Date.now());
 if(activeTool==='text'){documentEditor?.focus({preventScroll:true});drawing=false;activeDraftId=null;return;}
 if(activeTool==='pen'||activeTool==='highlighter'||activeTool==='eraser')draft={type:'path',mode:activeTool==='pen'?'pen':activeTool,points:[p],colour:colour,width:activeTool==='eraser'?width*3:width,draftId:activeDraftId};
 else draft={type:activeTool,start:p,end:p,colour:colour,width:width,draftId:activeDraftId};
 render();
}
function pointerMove(e){if(!drawing||!draft)return;const p=position(e);lastBoardPoint=p;if(draft.points)draft.points.push(p);else draft.end=p;render();draft.previewCount=(draft.previewCount||0)+1;if(draft.previewCount%4===0){const preview={...draft};delete preview.previewCount;broadcast('classroom-board',{type:'draft',draftId:activeDraftId,operation:preview});}}
function pointerUp(){if(!drawing)return;drawing=false;if(draft){broadcast('classroom-board',{type:'draft-end',draftId:activeDraftId});delete draft.draftId;delete draft.previewCount;commit(draft);draft=null;render();}activeDraftId=null;}
function receiveBoard(message){
 const p=message?.payload;if(!p)return;
 if(p.type==='resize'&&p.boardWidth){setBoardWidth(p.boardWidth,false,false);}
 if(p.type==='resize'&&p.boardHeight){setBoardHeight(p.boardHeight,false,false);}
 if(p.type==='document'&&typeof p.html==='string'&&documentEditor){const safe=sanitizeEditorHtml(p.html);if(safe!==documentEditor.innerHTML){if(documentEditor.matches(':focus')){pendingRemoteDocument={html:safe,receivedAt:Date.now()};const status=el('classroomDocumentStatus');if(status)status.textContent='A participant has updated the page; your cursor is protected';}else{documentEditor.innerHTML=safe;pendingRemoteDocument=null;}}}
 if(p.type==='background'&&p.background){bg=p.background;const select=el('classroomBackground');if(select)select.value=bg;render();}
 if(p.type==='draft'&&p.draftId&&p.operation){remoteDrafts.set(p.draftId,p.operation);render();}
 if(p.type==='draft-end'&&p.draftId){remoteDrafts.delete(p.draftId);render();}
 if(p.type==='operation'&&p.operation){if(!operations.some(op=>op.id&&op.id===p.operation.id))operations.push(p.operation);if(p.operation.draftId)remoteDrafts.delete(p.operation.draftId);redo=[];render();}
 if(p.type==='snapshot'&&Array.isArray(p.operations)){if(p.boardWidth)setBoardWidth(p.boardWidth,false,false);if(p.boardHeight)setBoardHeight(p.boardHeight,false,false);if(p.background){bg=p.background;const select=el('classroomBackground');if(select)select.value=bg;}operations=p.operations;remoteDrafts.clear();redo=[];render();}
}
function initRealtime(){
 const previous=channel;
 channel=null;channelReady=false;
 if(previous){
  try{sb.removeChannel(previous).catch(error=>console.warn('Previous classroom board channel cleanup:',error));}
  catch(error){console.warn('Previous classroom board channel cleanup:',error);}
 }
 if(!canCollaborate())return;
 const topic='lms-classroom-board-'+room().replace(/[^a-zA-Z0-9_-]/g,'-');
 const next=sb.channel(topic,{
  config:{
   private:true,
   broadcast:{self:false,ack:true},
   presence:{key:boardSessionId}
  }
 });
 channel=next;

 // All event handlers MUST be registered before subscribe().
 next.on('broadcast',{event:'classroom-board'},receiveBoard);
 next.on('presence',{event:'sync'},()=>{
  renderParticipants();
  if(canTeach())setTimeout(sendSnapshot,350);
 });
 next.on('presence',{event:'join'},renderParticipants);
 next.on('presence',{event:'leave'},renderParticipants);
 next.on('presence',{event:'join'},payload=>{
  if(!canTeach())return;
  if((payload?.newPresences||[]).length)setTimeout(()=>{sendSnapshot();sendResourceSnapshot();},350);
 });
 next.on('broadcast',{event:'classroom-resource'},message=>receiveResource(message?.payload));
 next.on('broadcast',{event:'classroom-map-view'},message=>receiveMapView(message?.payload));
 next.on('broadcast',{event:'classroom-resource-snapshot'},message=>{
  const list=message?.payload?.resources;if(Array.isArray(list))list.forEach(receiveResource);
 });

 next.subscribe(async status=>{
  if(status==='SUBSCRIBED'){
   channelReady=true;
   await trackBoardPresence();
   renderParticipants();
   setStatus('Collaborative whiteboard connected.');
  }else if(status==='CHANNEL_ERROR'||status==='TIMED_OUT'){
   channelReady=false;
   setStatus('Whiteboard realtime connection failed ('+status+'). The main LMS connection may still be working; check the Supabase Realtime channel and permissions.');
   console.error('Classroom board Realtime status:',status);
  }else if(status==='CLOSED'){
   channelReady=false;
   setStatus('Whiteboard realtime channel closed.');
  }
 });
}

function sanitizeEditorHtml(html){
 const parsed=new DOMParser().parseFromString(String(html||''),'text/html');
 const allowed=new Set(['P','DIV','H1','H2','H3','H4','UL','OL','LI','STRONG','B','EM','I','U','S','STRIKE','BLOCKQUOTE','BR','SPAN','FONT','TABLE','THEAD','TBODY','TR','TH','TD','A','IMG','HR','SUB','SUP']);
 const safeStyle=(value)=>String(value||'').split(';').map(rule=>rule.trim()).filter(rule=>/^(color|background-color|font-family|font-size|text-align|font-weight|font-style|text-decoration)\s*:/i.test(rule)&&!/(url\s*\(|expression|javascript:)/i.test(rule)).join(';');
 const copy=(node,parent)=>{
  if(node.nodeType===Node.TEXT_NODE){parent.appendChild(document.createTextNode(node.nodeValue||''));return;}
  if(node.nodeType!==Node.ELEMENT_NODE)return;
  const tag=node.tagName.toUpperCase();if(!allowed.has(tag)){Array.from(node.childNodes).forEach(child=>copy(child,parent));return;}
  const target=document.createElement(tag.toLowerCase());
  if(tag==='A'){const href=node.getAttribute('href')||'';if(/^https?:\/\//i.test(href)){target.href=href;target.target='_blank';target.rel='noopener noreferrer';}}
  if(tag==='IMG'){const src=node.getAttribute('src')||'';if(!/^https?:\/\//i.test(src))return;target.src=src;target.alt=(node.getAttribute('alt')||'Inserted image').slice(0,200);target.style.maxWidth='100%';}
  const style=safeStyle(node.getAttribute('style'));if(style)target.setAttribute('style',style);
  if(tag==='FONT'){const face=node.getAttribute('face');if(face&&/^[a-z0-9 ,"'-]{1,80}$/i.test(face))target.style.fontFamily=face;const color=node.getAttribute('color');if(color&&/^#[0-9a-f]{3,8}$/i.test(color))target.style.color=color;}
  parent.appendChild(target);if(tag!=='IMG'&&tag!=='HR')Array.from(node.childNodes).forEach(child=>copy(child,target));
 };
 Array.from(parsed.body.childNodes).forEach(node=>copy(node,parsed.body));
 return parsed.body.innerHTML;
}
function buildDocumentEditor(){
  const card=canvas?.closest('.classroom-board-card');if(!card)return;
  if(documentEditor&&card.contains(documentEditor))return;
  documentEditor=null;pendingRemoteDocument=null;
  const section=document.createElement('section');section.className='classroom-document-workspace';
  const heading=document.createElement('div');heading.className='classroom-document-heading';
  heading.innerHTML='<div><strong>📝 Collaborative writing whiteboard</strong><small>Select Text to type and format, or choose Pen to write and draw on this same page. All changes are shared with the classroom.</small></div><span class="classroom-document-status" id="classroomDocumentStatus">Ready</span>';
  const tools=document.createElement('div');tools.className='classroom-document-toolbar';
  tools.innerHTML='<button type="button" data-command="bold"><b>B</b></button><button type="button" data-command="italic"><i>I</i></button><button type="button" data-command="underline"><u>U</u></button><button type="button" data-command="hiliteColor" data-value="#fff29a" title="Highlight selected text">🖍 Highlight</button><button type="button" data-command="removeFormat">Clear format</button><select data-command="fontName" aria-label="Font family"><option value="Arial">Arial</option><option value="Calibri">Calibri</option><option value="Georgia">Georgia</option><option value="Times New Roman">Times New Roman</option><option value="Verdana">Verdana</option><option value="Trebuchet MS">Trebuchet MS</option><option value="Courier New">Courier New</option></select><select data-command="fontSize" aria-label="Font size"><option value="2">10 pt</option><option value="3" selected>12 pt</option><option value="4">14 pt</option><option value="5">18 pt</option><option value="6">24 pt</option><option value="7">32 pt</option></select><input type="color" data-command="foreColor" value="#172033" title="Text colour"><button type="button" data-command="justifyLeft">Left</button><button type="button" data-command="justifyCenter">Centre</button><button type="button" data-command="justifyRight">Right</button><button type="button" data-command="insertUnorderedList">• Bullets</button><button type="button" data-command="insertOrderedList">1. Numbering</button><button type="button" data-command="undo">↶</button><button type="button" data-command="redo">↷</button><button type="button" data-action="doc-image">＋ Image</button><button type="button" data-action="doc-clear">Clear page</button><input id="classroomDocumentImageInput" type="file" accept="image/*" hidden>';
  documentEditor=document.createElement('div');documentEditor.className='classroom-document-page';documentEditor.contentEditable=canCollaborate()?'true':'false';documentEditor.setAttribute('role','textbox');documentEditor.setAttribute('aria-multiline','true');documentEditor.setAttribute('aria-label','Collaborative editable classroom whiteboard');documentEditor.spellcheck=true;
  documentEditor.innerHTML='<h2>Classroom notes</h2><p>Select the Text tool above to type and format your lesson notes. Select Pen, Highlighter, Eraser or a shape to annotate this same whiteboard.</p>';
  const unified=document.createElement('div');unified.className='classroom-unified-board';
  const canvasWrap=canvas.parentElement;
  unified.append(documentEditor,canvasWrap);
  section.append(heading,tools,unified);
  const toolbarNode=el('classroomToolbar');if(toolbarNode)toolbarNode.insertAdjacentElement('afterend',section);else card.prepend(section);
  const run=(command,value)=>{if(!documentEditor)return;documentEditor.focus();document.execCommand('styleWithCSS',false,true);document.execCommand(command,false,value??null);scheduleDocumentSync();};
  tools.addEventListener('click',e=>{
   const button=e.target.closest('button');if(!button)return;
   if(button.dataset.command){run(button.dataset.command,button.dataset.value);return;}
   if(button.dataset.action==='doc-image')el('classroomDocumentImageInput')?.click();
   if(button.dataset.action==='doc-clear'&&canTeach()&&confirm('Clear the shared writing page for everyone?')){documentEditor.innerHTML='<p></p>';scheduleDocumentSync();}
  });
  tools.addEventListener('change',e=>{const command=e.target.dataset.command;if(!command)return;run(command,e.target.value);});
  documentEditor.addEventListener('input',()=>{scheduleDocumentSync();syncCanvasDisplaySize();});
  documentEditor.addEventListener('blur',()=>{const pending=pendingRemoteDocument;pendingRemoteDocument=null;if(pending&&documentLastLocalEditAt<=pending.receivedAt){documentEditor.innerHTML=pending.html;const status=el('classroomDocumentStatus');if(status)status.textContent='Updated from classroom';return;}const clean=sanitizeEditorHtml(documentEditor.innerHTML);if(clean!==documentEditor.innerHTML)documentEditor.innerHTML=clean;scheduleDocumentSync();});
  documentEditor.addEventListener('paste',e=>{if(!e.clipboardData)return;const html=e.clipboardData.getData('text/html');if(html){e.preventDefault();const safe=sanitizeEditorHtml(html);document.execCommand('insertHTML',false,safe);scheduleDocumentSync();}});
  el('classroomDocumentImageInput')?.addEventListener('change',async e=>{const file=e.target.files?.[0];if(!file)return;if(!canCollaborate()){tell('You do not have permission to add images to this classroom page.','err');return;}if(file.size>8*1024*1024){tell('Page images must be 8 MB or smaller.','err');return;}try{const path=room()+'/'+currentUserId()+'/document-image-'+Date.now()+'-'+file.name.replace(/[^a-z0-9._-]/gi,'_');const up=await sb.storage.from(BUCKET).upload(path,file,{cacheControl:'3600',upsert:false,contentType:file.type});if(up.error)throw up.error;const signed=await sb.storage.from(BUCKET).createSignedUrl(path,21600);if(signed.error)throw signed.error;documentEditor.focus();document.execCommand('insertImage',false,signed.data.signedUrl);scheduleDocumentSync();}catch(error){console.error('Document image upload failed:',error);tell('Could not upload the page image. Check classroom storage permissions.','err');}finally{e.target.value='';}});
  setTool(activeTool);syncCanvasDisplaySize();
}
function scheduleDocumentSync(){
 if(!documentEditor||!canCollaborate())return;
 documentLastLocalEditAt=Date.now();
 const status=el('classroomDocumentStatus');if(status)status.textContent='Editing…';
 clearTimeout(documentSyncTimer);documentSyncTimer=setTimeout(()=>{const html=sanitizeEditorHtml(documentEditor.innerHTML);broadcast('classroom-board',{type:'document',html:html});if(status)status.textContent='Shared just now';},350);
}
function buildGraphPanel(){
 const card=canvas?.closest('.classroom-board-card');if(!card)return;if(graphPanel&&card.contains(graphPanel))return;graphPanel=null;
 graphPanel=document.createElement('div');graphPanel.className='classroom-graph-panel hidden';graphPanel.innerHTML='<div class="classroom-graph-head"><strong>📈 Function plotter</strong><button type="button" class="btn" data-graph-close>Close</button></div><p class="small muted">Plot multiple expressions on the same coordinate plane. Examples: x^2, sin(x), cos(x), 2*x+1, sqrt(x), log(x).</p><div class="classroom-graph-controls"><label>Expressions (one per line)<textarea id="classroomGraphExpressions" rows="4">x^2\nsin(x)\ncos(x)</textarea></label><label>x minimum<input id="classroomGraphXMin" type="number" value="-10"></label><label>x maximum<input id="classroomGraphXMax" type="number" value="10"></label><label>y minimum<input id="classroomGraphYMin" type="number" value="-8"></label><label>y maximum<input id="classroomGraphYMax" type="number" value="8"></label><button type="button" class="btn primary" data-graph-plot>Plot functions</button></div><small class="muted">The graph is inserted into the shared drawing board. Use graph-paper background and extend the board in either direction for larger investigations.</small>';
 const toolbarNode=el('classroomToolbar');if(toolbarNode)toolbarNode.insertAdjacentElement('afterend',graphPanel);graphPanel.addEventListener('click',async e=>{if(e.target.closest('[data-graph-close]'))graphPanel.classList.add('hidden');if(e.target.closest('[data-graph-plot]'))await plotGraphPanel();});
}
function toggleGraphPanel(){if(!graphPanel)return;graphPanel.classList.toggle('hidden');if(!graphPanel.classList.contains('hidden'))el('classroomGraphExpressions')?.focus();}
async function plotGraphPanel(){
 try{
  if(!window.math)await loadScript('https://cdn.jsdelivr.net/npm/mathjs@14.8.1/lib/browser/math.js');
  const expressions=String(el('classroomGraphExpressions')?.value||'').split(/\r?\n/).map(x=>x.trim()).filter(Boolean).slice(0,12);
  const xMin=Number(el('classroomGraphXMin')?.value),xMax=Number(el('classroomGraphXMax')?.value),yMin=Number(el('classroomGraphYMin')?.value),yMax=Number(el('classroomGraphYMax')?.value);
  if(!expressions.length)throw Error('Enter at least one expression.');
  if(![xMin,xMax,yMin,yMax].every(Number.isFinite)||xMin>=xMax||yMin>=yMax)throw Error('Set valid minimum and maximum graph bounds.');
  expressions.forEach(expression=>window.math.evaluate(expression,{x:1}));
  commit({type:'graph',expressions:expressions,expression:expressions[0],colour:colour,width:width,left:160,top:100,graphWidth:1100,graphHeight:650,xMin:xMin,xMax:xMax,yMin:yMin,yMax:yMax});
  graphPanel.classList.add('hidden');
 }catch(error){console.error('Graph plotting failed:',error);tell(error.message||'Could not plot these expressions. Check the equations and graph bounds.','err');}
}

function initMboinekiClassroomBoard(){
 canvas=el('whiteboardCanvas');if(!canvas)return;ctx=canvas.getContext('2d');stage=el('classroomResourceStage');if(!ctx)return;
 canvas.width=BW;canvas.height=BH;ctx=canvas.getContext('2d');buildToolbar();buildGraphPanel();buildDocumentEditor();buildParticipantsPanel();syncCanvasDisplaySize();render();setTool(activeTool);canvas.tabIndex=0;canvas.onpointerdown=pointerDown;canvas.onpointermove=pointerMove;canvas.onpointerup=pointerUp;canvas.onpointercancel=pointerUp;canvas.onlostpointercapture=pointerUp;
 canvas.addEventListener('paste',handleBoardPaste);canvas.addEventListener('copy',handleBoardCopy);canvas.addEventListener('keydown',handleBoardKeys);
 window.addEventListener('resize',syncCanvasDisplaySize);initBoardExpansion();initRealtime();initMapControls();renderParticipants();
 setStatus('Collaborative board ready: tutor and learners can work together');
}
function buildParticipantsPanel(){
 const wrap=canvas?.closest('.classroom-board-card');if(!wrap||participantsPanel)return;
 participantsPanel=document.createElement('div');participantsPanel.className='classroom-participants';participantsPanel.innerHTML='<div class="classroom-participants-head"><strong>In this classroom</strong><button type="button" class="btn" data-location-action="share">Share approximate location</button></div><div class="classroom-participant-list" aria-live="polite">Waiting for participants…</div><small class="muted">Location is optional. It is shared only after each person grants browser permission and is shown approximately for this live session.</small>';
 const map=el('classroomMapPanel');if(map)wrap.insertBefore(participantsPanel,map);else wrap.insertBefore(participantsPanel,canvas.parentElement);
 participantsPanel.querySelector('[data-location-action="share"]').addEventListener('click',toggleLocationShare);
}
async function toggleLocationShare(){
 if(!navigator.geolocation){tell('This browser does not support location sharing.','err');return;}
 if(state.classroomLocation){state.classroomLocation=null;await trackBoardPresence();await updateMediaPresence(!!state.screenStream);renderParticipants();return;}
 const button=participantsPanel?.querySelector('[data-location-action]');if(button)button.disabled=true;
 navigator.geolocation.getCurrentPosition(async pos=>{
  const lat=Math.round(pos.coords.latitude*100)/100,lon=Math.round(pos.coords.longitude*100)/100;
  state.classroomLocation={label:lat.toFixed(2)+'°, '+lon.toFixed(2)+'° (approx.)',timezone:Intl.DateTimeFormat().resolvedOptions().timeZone||'Unknown timezone'};
  await trackBoardPresence();await updateMediaPresence(!!state.screenStream);if(button){button.disabled=false;button.textContent='Stop sharing location';}renderParticipants();
 },error=>{if(button)button.disabled=false;tell(error.code===1?'Location permission was denied. You can enable it in browser settings.':'Could not read your location. Try again when location services are available.','err');},{enableHighAccuracy:false,timeout:12000,maximumAge:300000});
}
function renderParticipants(){
 if(!participantsPanel||!channel)return;const list=participantsPanel.querySelector('.classroom-participant-list');if(!list)return;
 const entries=Object.values(channel.presenceState?.()||{}).flat(),seen=new Set(),people=[];
 entries.forEach(p=>{const key=p.userId||p.sessionId||p.name;if(!key||seen.has(key))return;seen.add(key);people.push(p);});
 list.replaceChildren();const count=document.createElement('span');count.className='classroom-participant-count';count.textContent=people.length+' connected';list.append(count);
 people.slice(0,60).forEach(p=>{const item=document.createElement('span');item.className='classroom-participant';const name=document.createElement('strong');name.textContent=p.name||'Participant';const role=document.createElement('span');role.textContent=' · '+String(p.role||'learner').toLowerCase();item.append(name,role);if(p.location?.label){const loc=document.createElement('small');loc.textContent=' · '+p.location.label+(p.location.timezone?' · '+p.location.timezone:'');item.append(loc);}list.append(item);});
 if(people.length>60){const more=document.createElement('span');more.className='muted small';more.textContent=' + '+(people.length-60)+' more';list.append(more);}
 const btn=participantsPanel.querySelector('[data-location-action]');if(btn){btn.textContent=state.classroomLocation?'Stop sharing location':'Share approximate location';btn.disabled=false;}
}
function handleBoardCopy(e){if(selectedOperationIndex<0||!operations[selectedOperationIndex])return;clipboardOperation=JSON.parse(JSON.stringify(operations[selectedOperationIndex]));if(e.clipboardData){e.clipboardData.setData('text/plain',clipboardOperation.type==='text'?(clipboardOperation.text||''):'');e.preventDefault();}}
async function handleBoardPaste(e){
 if(!canCollaborate())return;const items=Array.from(e.clipboardData?.items||[]),imageItem=items.find(item=>item.type?.startsWith('image/'));
 if(imageItem){e.preventDefault();await pasteBoardImage(imageItem.getAsFile());return;}
 const text=e.clipboardData?.getData('text/plain');if(text){e.preventDefault();commit({type:'text',start:{x:lastBoardPoint.x,y:lastBoardPoint.y},text:text.slice(0,12000),colour:colour,width:width,fontSize:Math.max(24,width*8)});return;}
 if(clipboardOperation){e.preventDefault();const copy=cloneOperation(clipboardOperation);delete copy.id;commit(copy);selectedOperationIndex=operations.length-1;render();}
}
function handleBoardKeys(e){if((e.ctrlKey||e.metaKey)&&e.key.toLowerCase()==='c'&&selectedOperationIndex>=0){clipboardOperation=JSON.parse(JSON.stringify(operations[selectedOperationIndex]));}}
async function pasteBoardImage(file){
 if(!file||!file.type.startsWith('image/'))return;if(file.size>8*1024*1024){tell('Clipboard images must be 8 MB or smaller.','err');return;}
 try{const path=room()+'/'+currentUserId()+'/clipboard-'+Date.now()+'.'+(file.type.split('/')[1]||'png');const up=await sb.storage.from(BUCKET).upload(path,file,{cacheControl:'3600',upsert:false,contentType:file.type});if(up.error)throw up.error;const signed=await sb.storage.from(BUCKET).createSignedUrl(path,21600);if(signed.error)throw signed.error;const url=signed.data.signedUrl;const img=new Image();img.crossOrigin='anonymous';img.onload=()=>{const scale=Math.min(1,900/img.width,650/img.height);commit({type:'image',src:url,start:{x:lastBoardPoint.x,y:lastBoardPoint.y},imageWidth:Math.round(img.width*scale),imageHeight:Math.round(img.height*scale),colour:colour,width:width});};img.src=url;
 }catch(error){console.error('Clipboard image paste failed:',error);tell('Could not paste this image. Check classroom storage permissions.','err');}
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
 if(!channelReady){tell('The classroom whiteboard is not connected yet. Wait for the classroom connection, then try importing again.','err');return;}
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
window.reconnectMboinekiClassroomBoard=function(){operations=[];redo=[];remoteDrafts.clear();selectedOperationIndex=-1;clipboardOperation=null;resources=[];activeResource=null;setBoardWidth(SECTION_WIDTH,false,false);if(stage)stage.innerHTML='<div class="classroom-empty-stage">This room is ready. Import or present a lesson resource.</div>';initRealtime();renderParticipants();render();};
})();
