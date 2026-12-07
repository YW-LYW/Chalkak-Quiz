
const $ = id => document.getElementById(id);

let selectedFile = null;
let quiz = [];
let worker = null;

// ------------------------------
// 사진 선택
// ------------------------------

$("photo").addEventListener("change", e => {
  selectedFile = e.target.files[0] || null;
  $("readBtn").disabled = !selectedFile;

  if (selectedFile) {
    $("preview").src = URL.createObjectURL(selectedFile);
    $("preview").hidden = false;
    $("status").textContent = "사진이 준비됐어요.";
    $("textPanel").hidden = true;
    $("quizPanel").hidden = true;
  }
});

// ------------------------------
// OCR 엔진 준비
// ------------------------------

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
    preserve_interword_spaces: "1",
    tessedit_pageseg_mode: "6"
  });

  return worker;
}

// ------------------------------
// 사진 읽기
// ------------------------------

async function readKoreanText(file) {
  const w = await getOCRWorker();
  const { data } = await w.recognize(file);

  return data.text || "";
}

// ------------------------------
// OCR 실행 버튼
// ------------------------------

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
  $("status").textContent = "사진 속 글자를 분석하고 있어요.";

  try {
    const text = await readKoreanText(selectedFile);
    const cleaned = cleanText(text);

    $("recognized").value = cleaned;
    $("textPanel").hidden = false;

    $("status").textContent = cleaned
      ? "읽기 완료! 인식된 글자를 확인해 주세요."
      : "글자를 찾지 못했어요. 사진을 다시 선택해 주세요.";

  } catch (err) {
    console.error(err);

    $("status").textContent =
      "인식에 실패했어요. 인터넷 연결을 확인해 주세요.";

    if (worker) {
      try {
        await worker.terminate();
      } catch (e) {}
      worker = null;
    }

  } finally {
    $("readBtn").disabled = false;
    $("progress").hidden = true;
  }
});

// ------------------------------
// 글자 정리
// ------------------------------

function cleanText(s) {
  return String(s || "")
    .replace(/\r/g, "\n")
    .split("\n")
    .map(line => {
      let v = line.trim();

      // 장식 기호만 있는 줄 제거
      if (/^[\s★☆＊*·•●○◆◇■□▶▷※#=_\-~|¦]+$/u.test(v)) {
        return "";
      }

      // 줄 앞뒤의 장식용 기호 제거
      v = v.replace(
        /^[★☆＊*·•●○◆◇■□▶▷※]+\s*/,
        ""
      );

      v = v.replace(
        /\s*[★☆＊*·•●○◆◇■□▶▷※]+$/,
        ""
      );

      // 의미 없는 세로 구분선 정리
      v = v.replace(/[¦]/g, " ");

      return v.trim();
    })
    .join("\n")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}

// ------------------------------
// 표 행 분석
// ------------------------------

function isTableRow(line) {
  const s = line.trim();

  if (!s) return false;

  // 탭 또는 세로선으로 나뉜 행
  if (s.includes("\t") || s.includes("|")) {
    return s.split(/[\t|]/).filter(x => x.trim()).length >= 2;
  }

  // 여러 칸의 공백으로 나뉜 행
  const cells = s.split(/\s{2,}/).filter(x => x.trim());

  return cells.length >= 2;
}

function formatTableRow(line) {
  let cells;

  if (line.includes("\t") || line.includes("|")) {
    cells = line.split(/[\t|]/);
  } else {
    cells = line.split(/\s{2,}/);
  }

  cells = cells
    .map(x => x.trim())
    .filter(Boolean);

  if (cells.length < 2) return line.trim();

  // 표의 각 칸을 구분해서 보존
  return cells.join(" | ");
}

// ------------------------------
// 문장 및 표 추출
// ------------------------------

function sentencesOf(text) {
  const lines = cleanText(text)
    .split("\n")
    .map(line => line.trim())
    .filter(Boolean);

  const result = [];

  lines.forEach(line => {
    if (isTableRow(line)) {
      const row = formatTableRow(line);

      if (row.length >= 5) {
        result.push(row);
      }

      return;
    }

    const parts = line
      .split(/(?<=[.!?。！？])\s+/)
      .map(s => s.trim())
      .filter(s => s.length >= 8);

    result.push(...parts);
  });

  return result;
}

// ------------------------------
// 핵심 단어 추출
// ------------------------------

function extractTerms(s) {
  const found = s.match(
    /[가-힣]{2,}|[A-Za-z][A-Za-z0-9]*|\d+(?:\.\d+)?(?:%|℃|년|월|일|개|명|cm|mm|km|kg|g|m|L)?/gi
  ) || [];

  const stop = new Set([
    "그리고", "그러나", "하지만", "때문에",
    "이것은", "저것은", "대한", "통해",
    "따라서", "있다", "한다", "되는",
    "에서", "으로", "에게", "부터",
    "까지", "또는", "대한민국",
    "표", "행"
  ]);

  return [...new Set(
    found.filter(w => {
      const word = w.trim();

      if (stop.has(word)) return false;
      if (word.length < 2) return false;

      // 숫자도 핵심 단어로 인정
      return /[가-힣A-Za-z0-9]/.test(word);
    })
  )].sort((a, b) => b.length - a.length);
}

// ------------------------------
// 배열 섞기
// ------------------------------

function shuffle(a) {
  const arr = [...a];

  for (let i = arr.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [arr[i], arr[j]] = [arr[j], arr[i]];
  }

  return arr;
}

// ------------------------------
// 퀴즈 만들기
// ------------------------------

function buildQuiz(raw) {
  const text = cleanText(raw);
  const sentences = sentencesOf(text);

  const pool = sentences
    .map(s => ({
      s,
      terms: extractTerms(s)
    }))
    .filter(x => x.terms.length > 0);

  if (!pool.length) {
    $("status").textContent =
      "퀴즈를 만들 단어를 찾지 못했어요. 인식된 글자를 확인해 주세요.";
    return;
  }

  const total = Number($("count").value);
  const kind = $("kind").value;

  const allTerms = [
    ...new Set(pool.flatMap(x => x.terms))
  ];

  quiz = [];

  const used = new Set();

  for (let i = 0; i < total; i++) {
    const item = pool[i % pool.length];

    const availableTerms = item.terms.filter(
      term => !used.has(`${i % pool.length}-${term}`)
    );

    const term = availableTerms.length
      ? availableTerms[i % availableTerms.length]
      : item.terms[i % item.terms.length];

    used.add(`${i % pool.length}-${term}`);

    let mode = kind === "mixed"
      ? ["blank", "choice", "truefalse"][i % 3]
      : kind;

    // 빈칸 문제
    if (mode === "blank") {
      quiz.push({
        type: mode,
        q: item.s.replace(term, "＿＿＿"),
        answer: term,
        explain: `원문: ${item.s}`
      });

    // 참·거짓 문제
    } else if (mode === "truefalse") {
      const alternatives = allTerms.filter(
        t => t !== term
      );

      const other = alternatives.length
        ? shuffle(alternatives)[0]
        : null;

      const isTrue = !other || i % 2 === 0;

      const shown = isTrue
        ? item.s
        : item.s.replace(term, other);

      quiz.push({
        type: mode,
        q: shown,
        answer: isTrue ? "참" : "거짓",
        explain: `원문: ${item.s}`
      });

    // 객관식 문제
    } else {
      const distractors = shuffle(
        allTerms.filter(t => t !== term)
      ).slice(0, 3);

      const options = shuffle([term, ...distractors]);

      quiz.push({
        type: mode,
        q: `다음 내용에서 핵심 단어로 알맞은 것은?\n“${item.s}”`,
        answer: term,
        options,
        explain: `핵심 단어는 '${term}'입니다.`
      });
    }
  }

  renderQuiz();
}

// ------------------------------
// 퀴즈 표시
// ------------------------------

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

// ------------------------------
// 퀴즈 만들기 버튼
// ------------------------------

$("makeBtn").addEventListener("click", () => {
  buildQuiz($("recognized").value);
});

// ------------------------------
// 채점하기
// ------------------------------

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

// ------------------------------
// 오프라인 파일 등록
// ------------------------------

if ("serviceWorker" in navigator) {
  window.addEventListener("load", () => {
    navigator.serviceWorker
      .register("./sw.js")
      .catch(() => {});
  });
}
