const $=id=>document.getElementById(id);
let selectedFile=null, quiz=[];
$("photo").addEventListener("change",e=>{
 selectedFile=e.target.files[0]||null;
 $("readBtn").disabled=!selectedFile;
 if(selectedFile){$("preview").src=URL.createObjectURL(selectedFile);$("preview").hidden=false;$("status").textContent="사진이 준비됐어요. 퀴즈를 만들어 보세요.";}
});
$("readBtn").addEventListener("click",async()=>{
 if(!selectedFile)return;
 if(!window.Tesseract){$("status").textContent="OCR 모듈을 불러오지 못했어요. 인터넷 연결을 확인해 주세요.";return;}
 $("readBtn").disabled=true;$("progress").hidden=false;$("progress").value=0;
 $("status").textContent="사진 속 글자를 읽고 있어요. 처음에는 한국어 데이터 다운로드로 시간이 걸릴 수 있어요.";
 try{
  const image = await createOCRImage(selectedFile);

const worker = await Tesseract.createWorker("kor+eng", 1, {
  logger: m => {
    if (m.status === "recognizing text") {
      $("progress").value = Math.round((m.progress || 0) * 100);
    }
  }
});

const { data } = await worker.recognize(image);
await worker.terminate();
  $("recognized").value=(data.text||"").trim();
  $("textPanel").hidden=false;
  $("status").textContent=$("recognized").value?"글자를 읽었어요! 필요하면 고친 뒤 퀴즈를 만들어 주세요.":"글자를 찾지 못했어요. 더 선명한 사진을 사용해 주세요.";
 }catch(err){$("status").textContent="글자 인식에 실패했어요. 인터넷 연결을 확인하거나 사진을 다시 선택해 주세요.";}
 $("readBtn").disabled=false;$("progress").hidden=true;
});
$("makeBtn").addEventListener("click",()=>buildQuiz($("recognized").value));
function cleanText(s){return s.replace(/\r/g,"").replace(/[ \t]+/g," ").replace(/\n{2,}/g,"\n").trim();}
function sentencesOf(text){
 return cleanText(text).split(/(?<=[.!?。！？])\s+|\n+/).map(s=>s.trim()).filter(s=>s.length>=12);
}
function extractTerms(s){
 const found=s.match(/[가-힣]{2,}|[A-Za-z]{3,}|\d+(?:\.\d+)?(?:%|년|월|일|개|명)?/g)||[];
 const stop=new Set(["그리고","그러나","하지만","때문에","이것은","저것은","대한","통해","따라서","있다","한다","되는","에서","으로","에게","부터","까지","또는","대한민국"]);
 return [...new Set(found.filter(w=>!stop.has(w)&&w.length>=2))].sort((a,b)=>b.length-a.length);
}
function shuffle(a){return [...a].sort(()=>Math.random()-.5)}
function buildQuiz(raw){
 const text=cleanText(raw), sentences=sentencesOf(text);
 if(sentences.length<2){$("status").textContent="문제를 만들 글이 부족해요. 문장이 2개 이상 포함된 사진을 사용해 주세요.";return;}
 const pool=sentences.map(s=>({s,terms:extractTerms(s)})).filter(x=>x.terms.length);
 if(!pool.length){$("status").textContent="문제로 만들 핵심 단어를 찾지 못했어요. 인식된 글자를 확인해 주세요.";return;}
 const total=Number($("count").value),kind=$("kind").value;
 const allTerms=[...new Set(pool.flatMap(x=>x.terms))];
 quiz=[];
 for(let i=0;i<total;i++){
  const item=pool[i%pool.length],term=item.terms[i%item.terms.length];
  const mode=kind==="mixed"?["blank","choice","truefalse"][i%3]:kind;
  if(mode==="blank"){
   const q=item.s.replace(term,"＿＿＿");
   quiz.push({type:mode,q,answer:term,explain:`원문: ${item.s}`});
  }else if(mode==="truefalse"){
   const isTrue=i%2===0;let shown=item.s;
   if(!isTrue){const other=allTerms.find(t=>t!==term&&t.length===term.length)||allTerms.find(t=>t!==term);if(other)shown=item.s.replace(term,other);}
   quiz.push({type:mode,q:shown,answer:isTrue?"참":"거짓",explain:`원문: ${item.s}`});
  }else{
   const distractors=shuffle(allTerms.filter(t=>t!==term)).slice(0,3);
   const options=shuffle([term,...distractors]);
   quiz.push({type:mode,q:`다음 문장에서 핵심 단어로 알맞은 것은?\n“${item.s}”`,answer:term,options,explain:`원문에서 뽑은 핵심 단어는 '${term}'입니다.`});
  }
 }
 renderQuiz();
}
function renderQuiz(){
 $("quizPanel").hidden=false;$("result").textContent="";$("score").textContent=`총 ${quiz.length}문제`;
 $("questions").innerHTML="";
 quiz.forEach((q,i)=>{
  const el=document.createElement("article");el.className="question";
  const p=document.createElement("p");p.textContent=`${i+1}. ${q.q}`;el.append(p);
  const opts=q.type==="choice"?q.options:q.type==="truefalse"?["참","거짓"]:[q.answer,"모르겠어요"];
  opts.forEach((op,j)=>{const lab=document.createElement("label");lab.className="option";const inp=document.createElement("input");inp.type="radio";inp.name=`q${i}`;inp.value=op;const span=document.createElement("span");span.textContent=op;lab.append(inp,span);el.append(lab);});
  const ex=document.createElement("div");ex.className="explain";ex.hidden=true;ex.id=`ex${i}`;ex.textContent=`정답: ${q.answer} · ${q.explain}`;el.append(ex);$("questions").append(el);
 });
 $("quizPanel").scrollIntoView({behavior:"smooth",block:"start"});
}
$("gradeBtn").addEventListener("click",()=>{
 let score=0;
 quiz.forEach((q,i)=>{const picked=document.querySelector(`input[name="q${i}"]:checked`);const ok=!!picked&&picked.value===q.answer;if(ok)score++;const ex=$(`ex${i}`);ex.hidden=false;ex.className=`explain ${ok?"correct":"wrong"}`;});
 $("score").textContent=`${score} / ${quiz.length}점`; $("result").textContent=`총 ${quiz.length}문제 중 ${score}문제를 맞혔어요!`;
});
if("serviceWorker" in navigator)window.addEventListener("load",()=>navigator.serviceWorker.register("./sw.js").catch(()=>{}));
async function createOCRImage(file) {
  const img = new Image();
  img.src = URL.createObjectURL(file);

  await new Promise((resolve, reject) => {
    img.onload = resolve;
    img.onerror = reject;
  });

  const canvas = document.createElement("canvas");

  const scale = Math.min(2, 2400 / Math.max(img.width, img.height));

  canvas.width = Math.round(img.width * scale);
  canvas.height = Math.round(img.height * scale);

  const ctx = canvas.getContext("2d", { willReadFrequently: true });

  ctx.filter = "grayscale(1) contrast(1.5) brightness(1.08)";
  ctx.drawImage(img, 0, 0, canvas.width, canvas.height);

  URL.revokeObjectURL(img.src);

  return canvas;
}
