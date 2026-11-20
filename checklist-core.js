/* Mboineki LMS Smart Checklist Studio — core utilities (v1).
   Safe, reusable helpers. No direct DOM or database dependencies. */
(() => {
  "use strict";
  const esc = value => String(value ?? "").replace(/[&<>"']/g, c => ({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
  const normalizeText = value => String(value || "").replace(/\u00a0/g," ").replace(/[\t ]+/g," ").trim();
  function validate(definition){
    const errors=[];
    if(!definition || typeof definition!=="object") return ["Checklist definition is missing."];
    if(!normalizeText(definition.title)) errors.push("Checklist title is required.");
    if(!Array.isArray(definition.sections) || !definition.sections.length) errors.push("Add at least one section.");
    const ids=new Set();
    (definition.sections||[]).forEach((section,si)=>{
      if(!normalizeText(section.title)) errors.push(`Section ${si+1} needs a title.`);
      (section.levels||[]).forEach((level,li)=>{
        if(!normalizeText(level.title)) errors.push(`Section ${si+1}, level ${li+1} needs a title.`);
        (level.groups||[]).forEach((group,gi)=>{
          if(!normalizeText(group.title)) errors.push(`Level ${li+1}, group ${gi+1} needs a title.`);
          (group.indicators||[]).forEach((item,ii)=>{
            if(!normalizeText(item.text)) errors.push(`Section ${si+1}, indicator ${ii+1} is blank.`);
            if(item.id && ids.has(item.id)) errors.push("Indicator IDs must be unique.");
            if(item.id) ids.add(item.id);
          });
        });
      });
      (section.indicators||[]).forEach((item,ii)=>{
        if(!normalizeText(item.text)) errors.push(`Section ${si+1}, item ${ii+1} is blank.`);
      });
    });
    return errors;
  }
  function tally(def,answers){
    let total=0,checked=0,na=0;
    (def.sections||[]).forEach(s=>(s.levels||[]).forEach(l=>(l.groups||[]).forEach(g=>(g.indicators||[]).forEach(i=>{
      total++; const v=answers?.[i.id]; if(v===true)checked++; if(v==="na")na++;
    })))));
    (def.sections||[]).forEach(s=>(s.indicators||[]).forEach(i=>{total++;if(answers?.[i.id]===true)checked++;if(answers?.[i.id]==="na")na++;}));
    return {total,checked,na,remaining:total-checked-na,percent:total?Math.round((checked+na)/total*100):0};
  }
  function toCsv(rows){
    const cell=v=>'"'+String(v??"").replace(/"/g,'""')+'"';
    return (rows||[]).map(row=>row.map(cell).join(",")).join("\r\n");
  }
  window.MboinekiChecklistCore={esc,normalizeText,validate,tally,toCsv};
})();