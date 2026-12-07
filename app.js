
const $ = id => document.getElementById(id);

let selectedFile = null;
let quiz = [];
let worker = null;

// 사진 선택
$("photo").addEventListener("change", e => {
  selectedFile = e.target.files[0] || null;
  $("readBtn").disabled = !selectedFile;

  if (selectedFile) {
    $("preview").src = URL.createObjectURL(selectedFile);
    $("preview").hidden = false;
    $("status").textContent = "사진이 준비됐어요.";
  }
});

// OCR 엔진 준비
async function getOCRWorker() {
  if (worker) return worker;

  worker = await Tesseract.createWorker(
    "kor+eng",
    1,
    {
      logger: m => {
        if (m.status === "recognizing text") {
          $("progress").value =
            Math.round((m.progress || 0) * 100);
        }
      }
    }
  );

  await worker.setParameters({
    preserve_interword_spaces: "1"
  });

  return worker;
}

// 사진 읽기
async function readKoreanText(file) {
  const w = await getOCRWorker();

  const { data } = await w.recognize(file);

  return (data.text || "").trim();
}

// 사진 읽기 버튼
$("readBtn").addEventListener("click", async () => {
  if (!selectedFile) return;

  if (!window.Tesseract) {
    $("status").textContent =
      "OCR 모듈을 불러오지 못했어요. 인터넷을 확인해 주세요.";
    return;
  }

  $("readBtn").disabled = true;
  $("progress").hidden = false;
  $("progress").value = 0;
  $("status").textContent = "한국어 글자를 읽고 있어요.";

  try {
    const text = await readKoreanText(selectedFile);

    $("recognized").value = cleanText(text);
    $("textPanel").hidden = false;

    $("status").textContent = text
      ? "읽기 완료! 글자를 확인하고 퀴즈를 만들어 주세요."
      : "글자를 찾지 못했어요. 사진을 다시 선택해 주세요.";

  } catch (err) {
    console.error(err);

    $("status").textContent =
      "인식에 실패했어요. 인터넷 연결을 확인해 주세요.";

  } finally {
    $("readBtn").disabled = false;
    $("progress").hidden = true;
  }
});

// 글자 정리
function cleanText(s) {
  return String(s || "")
    .replace(/\r/g, "\n")
    .replace(/[|¦]/g, " ")
    .replace(/[ \t]+/g, " ")
    .replace(/ *\n */g, "\n")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}

// 문장 추출
function sentencesOf(text) {
  return cleanText(text)
    .split(/(?<=[.!?。！？])\s*|\n+/)
    .map(s => s.trim())
    .filter(s => s.length >= 10);
}

// 핵심 단어 추출
function extractTerms(s) {
  const found = s.match(
    /[가-힣]{2,}|[A-Za-z]{3,}|\d+(?:\.\d+)?(?:%|년|월|일|개|명)?/g
  ) || [];

  const stop = new Set([
    "그리고", "그러나", "하지만", "때문에",
    "이것은", "저것은", "대한", "통해",
    "따라서", "있다", "한다", "되는",
    "에서", "으로", "에게", "부터",
    "까지", "또는", "대한민국"
  ]);

  return [...new Set(
    found.filter(w =>
      !stop.has(w) &&
      w.length >= 2 &&
      !/^[0-9]+$/.test(w)
    )
  )].sort((a, b) => b.length - a.length);
}

function shuffle(a) {
  return [...a].sort(() => Math.random() - 0.5);
}

// 퀴즈 만들기
function buildQuiz(raw) {
  const text = cleanText(raw);
  const sentences = sentencesOf(text);

  if (sentences.length < 2) {
    $("status").textContent =
      "문제가 될 문장이 부족해요. 인식된 글자를 확인해 주세요.";
    return;
  }

  const pool = sentences
    .map(s => ({ s, terms: extractTerms(s) }))
    .filter(x => x.terms.length > 0);

  if (!pool.length) {
    $("status").textContent =
      "핵심 단어를 찾지 못했어요.";
    return;
  }

  const total = Number($("count").value);
  const kind = $("kind").value;

  const allTerms = [
    ...new Set(pool.flatMap(x => x.terms))
  ];

  quiz = [];

  for (let i = 0; i < total; i++) {
    const item = pool[i % pool.length];
    const term = item.terms[i % item.terms.length];

    const mode = kind === "mixed"
      ? ["blank", "choice", "truefalse"][i % 3]
      : kind;

    if (mode === "blank") {
      quiz.push({
        type: mode,
        q: item.s.replace(term, "＿＿＿"),
        answer: term,
        explain: `원문: ${item.s}`
      });

    } else if (mode === "truefalse") {
      const isTrue = i % 2 === 0;
      let shown = item.s;

      if (!isTrue) {
        const other = allTerms.find(
          t => t !== term && t.length === term.length
        ) || allTerms.find(t => t !== term);

        if (other) shown = item.s.replace(term, other);
      }

      quiz.push({
        type: mode,
        q: shown,
        answer: isTrue ? "참" : "거짓",
        explain: `원문: ${item.s}`
      });

    } else {
      const distractors = shuffle(
        allTerms.filter(t => t !== term)
      ).slice(0, 3);

      const options = shuffle([term, ...distractors]);

      quiz.push({
        type: mode,
        q: `다음 문장에서 핵심 단어로 알맞은 것은?\n“${item.s}”`,
        answer: term,
        options,
        explain: `핵심 단어는 '${term}'입니다.`
      });
    }
  }

  renderQuiz();
}

// 퀴즈 표시
function renderQuiz() {
  $("quizPanel").hidden = false;
  $("result").textContent = "";
  $("score").textContent = `총 ${quiz.length}문제`;
  $("questions").innerHTML = "";

  quiz.forEach((q, i) => {
    const el = document.createElement("article");
    el.className = "question";

    const p = document.createElement("p");
    p.textContent = `${i + 1}. ${q.q}`;
    el.append(p);

    const opts = q.type === "choice"
      ? q.options
      : q.type === "truefalse"
        ? ["참", "거짓"]
        : [q.answer, "모르겠어요"];

    opts.forEach(op => {
      const lab = document.createElement("label");
      lab.className = "option";

      const inp = document.createElement("input");
      inp.type = "radio";
      inp.name = `q${i}`;
      inp.value = op;

      const span = document.createElement("span");
      span.textContent = op;

      lab.append(inp, span);
      el.append(lab);
    });

    const ex = document.createElement("div");
    ex.className = "explain";
    ex.hidden = true;
    ex.id = `ex${i}`;
    ex.textContent = `정답: ${q.answer} · ${q.explain}`;

    el.append(ex);
    $("questions").append(el);
  });

  $("quizPanel").scrollIntoView({
    behavior: "smooth",
    block: "start"
  });
}

// 퀴즈 만들기 버튼
$("makeBtn").addEventListener("click", () => {
  buildQuiz($("recognized").value);
});

// 채점하기
$("gradeBtn").addEventListener("click", () => {
  let score = 0;

  quiz.forEach((q, i) => {
    const picked = document.querySelector(
      `input[name="q${i}"]:checked`
    );

    const ok = !!picked && picked.value === q.answer;

    if (ok) score++;

    const ex = $(`ex${i}`);
    ex.hidden = false;
    ex.className = `explain ${ok ? "correct" : "wrong"}`;
  });

  $("score").textContent = `${score} / ${quiz.length}점`;

  $("result").textContent =
    `총 ${quiz.length}문제 중 ${score}문제를 맞혔어요!`;
});

// 오프라인 파일 등록
if ("serviceWorker" in navigator) {
  window.addEventListener("load", () => {
    navigator.serviceWorker
      .register("./sw.js")
      .catch(() => {});
  });
}
