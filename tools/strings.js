const fs=require('fs'),path=require('path'),acorn=require('/opt/node-tools/node_modules/acorn');
const dir=process.argv[2],out=new Set();
const SKIP=/^(i18n|words|faces|stickers|fx|fb|tags|findmap|ui-es|autotr)\.js$/;
const add=(t,ui)=>{t=String(t).replace(/\s+/g,' ').trim();
 if(t.length<2||t.length>260||!/[A-Za-z]{2}/.test(t))return;
 if(/[<>{}=\\`;]|^[#./?&@$_-]|https?:|^\w+\/|\/\w+\/|^[a-z]+([-_:.][a-z0-9]+)+$|^[a-z]+[A-Z]|px\b|var\(|rgba|^M\d|\.(js|png|jpg|css|mp3)\b|\|/.test(t))return;
 if(!ui){ if(!/^[A-ZÀ-Ö]/.test(t)&&!/^[a-z’']+( [a-z’',.()0-9%]+){1,}[.!?…]?$/.test(t))return;
   if(/^[A-Z0-9_]+$/.test(t))return; if(/^([a-z][\w-]* )+[a-z][\w-]*$/.test(t)&&/\b(ico|btn|row|card|sub|solid|ghost)\b/.test(t))return;}
 out.add(t);};
for(const f of fs.readdirSync(path.join(dir,'js'))){ if(!f.endsWith('.js')||SKIP.test(f))continue;
 const src=fs.readFileSync(path.join(dir,'js',f),'utf8');
 const ast=acorn.parse(src,{ecmaVersion:'latest',sourceType:'module'});
 (function walk(n,p){ if(!n||typeof n.type!=='string')return;
  const callee=p&&p.type==='CallExpression'?(p.callee.name||p.callee.property?.name):'';
  const ui=['w','s','toast','confirm','field','action','alert','prompt'].includes(callee)&&p.arguments[0]===n;
  if(n.type==='Literal'&&typeof n.value==='string'){
    const key=p?.type==='Property'?(p.key.name||p.key.value):'';
    if(p?.type==='ImportDeclaration'||(p?.type==='Property'&&p.key===n))return;
    if(['class','href','type','id','src','d','fill','stroke','autocomplete','inputmode','accept','method'].includes(key))return;
    if(['R','querySelector','querySelectorAll','closest','createElement','h','ic','ico','addEventListener','dateTime','Error'].includes(callee)&&p.arguments[0]===n)return;
    add(n.value,ui||['placeholder','aria-label','title','label'].includes(key));
  }
  if(n.type==='TemplateElement'){const t=n.value.cooked||'';if(/[A-Za-z]{2,} |^ [a-z]/.test(t))add(t,false);}
  for(const k in n){const v=n[k]; if(Array.isArray(v))v.forEach(c=>walk(c,n)); else if(v&&typeof v.type==='string')walk(v,n);}
 })(ast,null);}
const html=fs.readFileSync(path.join(dir,'index.html'),'utf8');
for(const m of html.matchAll(/>([^<>]{2,120})</g))add(m[1],false);
console.log([...out].join('\n'));
