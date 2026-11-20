/* Mboineki LMS Smart Checklist Studio — core utilities (v1). */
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
    for(let si=0;si<(definition.sections||[]).length;si++){
      const section=definition.sections[si];
      if(!normalizeText(section.title)) errors.push("Section "+(si+1)+" needs a title.");
      for(let li=0;li<(section.levels||[]).length;li++){
        const level=section.levels[li];
        if(!normalizeText(level.title)) errors.push("Section "+(si+1)+", level "+(li+1)+" needs a title.");
        for(let gi=0;gi<(level.groups||[]).length;gi++){
          const group=level.groups[gi];
          if(!normalizeText(group.title)) errors.push("Level "+(li+1)+", group "+(gi+1)+" needs a title.");
          for(let ii=0;ii<(group.indicators||[]).length;ii++){
            const item=group.indicators[ii];
            if(!normalizeText(item.text)) errors.push("Section "+(si+1)+", indicator "+(ii+1)+" is blank.");
            if(item.id && ids.has(item.id)) errors.push("Indicator IDs must be unique.");
            if(item.id) ids.add(item.id);
          }
        }
      }
      for(let ii=0;ii<(section.indicators||[]).length;ii++){
        const item=section.indicators[ii];
        if(!normalizeText(item.text)) errors.push("Section "+(si+1)+", item "+(ii+1)+" is blank.");
        if(item.id && ids.has(item.id)) errors.push("Indicator IDs must be unique.");
        if(item.id) ids.add(item.id);
      }
    }
    return errors;
  }
  function tally(def,answers){
    let total=0,checked=0,na=0,gs=0;
    const countItem=item=>{
      total++;
      const raw=answers?.[item.id];
      const value=typeof raw==="string"?raw.trim().toUpperCase():raw;
      if(value===true||value==="SC"||value==="YES")checked++;
      else if(value==="NA"||value==="N/A")na++;
      else if(value==="GS"||value==="NO"||value===false||value===undefined||value===null)gs++;
    };
    for(const section of (def.sections||[])){
      for(const level of (section.levels||[])){
        for(const group of (level.groups||[])){
          for(const item of (group.indicators||[]))countItem(item);
        }
      }
      for(const item of (section.indicators||[]))countItem(item);
    }
    return {total,checked,na,gs,remaining:gs,percent:total?Math.round((checked+na)/total*100):0};
  }
  function toCsv(rows){
    const cell=v=>'"'+String(v??"").replace(/"/g,'""')+'"';
    return (rows||[]).map(row=>row.map(cell).join(",")).join("\r\n");
  }
  window.MboinekiChecklistCore={esc,normalizeText,validate,tally,toCsv};
})();