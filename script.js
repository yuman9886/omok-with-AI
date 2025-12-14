// 오목: 15x15, 5목 승리
// 사람 = 흑(BLACK), AI = 백(WHITE)
// 추가됨:
// 1) 난이도(Easy/Normal/Hard)
// 2) 사람 근처에 두기(휴리스틱)
// 3) 금수(33/44/장목) 옵션(흑에게 적용)

const SIZE = 15;
const EMPTY = 0;
const BLACK = 1;
const WHITE = 2;

const boardEl = document.getElementById("board");
const newGameBtn = document.getElementById("newGameBtn");
const undoBtn = document.getElementById("undoBtn");
const statusTextEl = document.getElementById("statusText");
const turnBadgeEl = document.getElementById("turnBadge");

const difficultyEl = document.getElementById("difficulty");
const forbiddenEl = document.getElementById("forbidden");

let board = [];
let current = BLACK;
let gameOver = false;
let moveStack = []; // [{r,c,player}]
let cells = [];     // DOM refs (flat)

let lastAIMoveIdx = null; // 마지막 AI 착수 하이라이트용


// -------------------- init / UI --------------------
function init() {
  board = Array.from({ length: SIZE }, () => Array(SIZE).fill(EMPTY));
  current = BLACK;
  gameOver = false;
  moveStack = [];
  cells = [];
  boardEl.innerHTML = "";

  for (let r = 0; r < SIZE; r++) {
    for (let c = 0; c < SIZE; c++) {
      const cell = document.createElement("div");
      cell.className = "cell";
      cell.setAttribute("role", "gridcell");
      cell.dataset.r = String(r);
      cell.dataset.c = String(c);
      cell.addEventListener("click", onCellClick);
      boardEl.appendChild(cell);
      cells.push(cell);
    }
  }

  clearWinMarks();
  updateTurnBadge();
  updateStatus(`빈 칸을 클릭해서 돌을 놓으세요. (당신은 흑 · 난이도: ${getDifficultyLabel()})`);
  setUndoEnabled();
}

function getDifficulty() {
  return difficultyEl?.value || "normal";
}
function getDifficultyLabel() {
  const d = getDifficulty();
  if (d === "easy") return "Easy";
  if (d === "hard") return "Hard";
  return "Normal";
}
function isForbiddenOn() {
  return !!forbiddenEl?.checked;
}

difficultyEl?.addEventListener("change", () => {
  if (!gameOver) updateStatus(`난이도 변경: ${getDifficultyLabel()} (다음 AI 수부터 적용)`);
});
forbiddenEl?.addEventListener("change", () => {
  if (!gameOver) updateStatus(`금수 규칙: ${isForbiddenOn() ? "ON" : "OFF"} (흑에게 적용)`);
});

// -------------------- game flow --------------------
function onCellClick(e) {
  if (gameOver) return;
  if (current !== BLACK) return; // 사람은 흑만

  const cell = e.currentTarget;
  const r = Number(cell.dataset.r);
  const c = Number(cell.dataset.c);
  if (board[r][c] !== EMPTY) return;

  // ✅ 금수(흑): 33/44/장목이면 착수 불가
  if (isForbiddenOn()) {
    const reason = checkForbiddenMove(r, c, BLACK);
    if (reason) {
      updateStatus(`금수로 둘 수 없어요: ${reason} (다른 칸을 선택)`);
      return;
    }
  }

  // 1) 사람(흑) 두기
  placeStone(r, c, BLACK);

  // 2) 승리 체크
  const winLine = getWinLine(r, c, BLACK);
  if (winLine) {
    endGame("흑 승리! 🎉 (새 게임을 눌러 다시 시작)", winLine);
    return;
  }

  // 3) 무승부 체크
  if (isBoardFull()) {
    endGame("무승부! (판이 가득 찼어요)");
    return;
  }

  // 4) AI 차례
  current = WHITE;
  updateTurnBadge();
  updateStatus(`AI가 생각 중입니다... (난이도: ${getDifficultyLabel()})`);

  setTimeout(() => {
    if (gameOver) return;
    aiMoveByDifficulty();
    setUndoEnabled();
  }, 220);
}

function clearLastAIMoveHighlight() {
  if (lastAIMoveIdx === null) return;
  const cell = cells[lastAIMoveIdx];
  if (cell) cell.classList.remove("lastMove");
  lastAIMoveIdx = null;
}

function markLastAIMove(r, c) {
  clearLastAIMoveHighlight();
  const idx = r * SIZE + c;
  cells[idx]?.classList.add("lastMove");
  lastAIMoveIdx = idx;
}


function aiMoveByDifficulty() {
  const d = getDifficulty();

  if (d === "easy") {
    // Easy: 완전 랜덤
    const m = pickRandomEmpty();
    if (!m) return endGame("무승부! (판이 가득 찼어요)");
    return playAIMove(m.r, m.c);
  }

  // Normal/Hard 공통: 즉시 승리 → 즉시 막기
  const winMove = findWinningMove(WHITE);
  if (winMove) return playAIMove(winMove.r, winMove.c);

  const blockMove = findWinningMove(BLACK);
  if (blockMove) return playAIMove(blockMove.r, blockMove.c);

  if (d === "normal") {
    // Normal+: 근처 후보 점수화 → 상위 후보 중 랜덤 선택 (Hard보다 약간 약함)
  const m = pickTopScoredMove(12) || pickNearEmpty(2) || pickRandomEmpty();
  if (!m) return endGame("무승부! (판이 가득 찼어요)");
  return playAIMove(m.r, m.c);
}
function pickTopScoredMove(topK = 14) {
  const pool = collectNearEmpties(2);
  if (!pool.length) return null;

  const scored = pool.map(m => ({ ...m, s: scoreMove(m.r, m.c) }));
  scored.sort((a, b) => b.s - a.s);

  const k = Math.min(topK, scored.length);
  const pick = scored[Math.floor(Math.random() * k)];
  return { r: pick.r, c: pick.c };
}


  // Hard: 근처 후보들 점수화해서 가장 좋은 수 선택
  const m = pickBestScoredMove();
  if (!m) return endGame("무승부! (판이 가득 찼어요)");
  return playAIMove(m.r, m.c);
}

function playAIMove(r, c) {
  placeStone(r, c, WHITE);
  markLastAIMove(r, c);

  
  const winLine = getWinLine(r, c, WHITE);
  if (winLine) return endGame("AI(백) 승리 🤖", winLine);

  if (isBoardFull()) return endGame("무승부! (판이 가득 찼어요)");

  current = BLACK;
  updateTurnBadge();
  updateStatus("흑 차례입니다.");
}

// -------------------- AI helpers --------------------
function findWinningMove(player) {
  for (let r = 0; r < SIZE; r++) {
    for (let c = 0; c < SIZE; c++) {
      if (board[r][c] !== EMPTY) continue;
      board[r][c] = player;
      const win = getWinLine(r, c, player);
      board[r][c] = EMPTY;
      if (win) return { r, c };
    }
  }
  return null;
}

function pickRandomEmpty() {
  const empties = [];
  for (let r = 0; r < SIZE; r++) {
    for (let c = 0; c < SIZE; c++) {
      if (board[r][c] === EMPTY) empties.push({ r, c });
    }
  }
  if (empties.length === 0) return null;
  return empties[Math.floor(Math.random() * empties.length)];
}

// (2) 사람 근처에 두기: 반경 radius 내에 "돌이 하나라도 있는 칸" 주변 빈칸을 후보로
function pickNearEmpty(radius = 2) {
  const candidates = [];
  const hasStone = (r, c) => inBounds(r, c) && board[r][c] !== EMPTY;

  for (let r = 0; r < SIZE; r++) {
    for (let c = 0; c < SIZE; c++) {
      if (board[r][c] !== EMPTY) continue;

      let near = false;
      for (let dr = -radius; dr <= radius && !near; dr++) {
        for (let dc = -radius; dc <= radius && !near; dc++) {
          if (dr === 0 && dc === 0) continue;
          if (hasStone(r + dr, c + dc)) near = true;
        }
      }
      if (near) candidates.push({ r, c });
    }
  }

  if (candidates.length === 0) return null;
  return candidates[Math.floor(Math.random() * candidates.length)];
}

// Hard: 점수화(간단하지만 체감 좋음)
// - 근처일수록 가산
// - 내가 4/3 만들 수 있는 수 가산
// - 상대 4/3 만들 수 있는 수 차단 가산
function pickBestScoredMove() {
  // 후보는 "근처" + (fallback) 전체
  const near = collectNearEmpties(2);
  const pool = near.length ? near : collectAllEmpties();
  if (pool.length === 0) return null;

  let best = null;
  let bestScore = -Infinity;

  for (const m of pool) {
    const score = scoreMove(m.r, m.c);
    if (score > bestScore) {
      bestScore = score;
      best = m;
    }
  }
  return best;
}

function collectAllEmpties() {
  const arr = [];
  for (let r = 0; r < SIZE; r++) {
    for (let c = 0; c < SIZE; c++) if (board[r][c] === EMPTY) arr.push({ r, c });
  }
  return arr;
}

function collectNearEmpties(radius = 2) {
  const arr = [];
  const hasStone = (r, c) => inBounds(r, c) && board[r][c] !== EMPTY;

  for (let r = 0; r < SIZE; r++) {
    for (let c = 0; c < SIZE; c++) {
      if (board[r][c] !== EMPTY) continue;

      let near = false;
      for (let dr = -radius; dr <= radius && !near; dr++) {
        for (let dc = -radius; dc <= radius && !near; dc++) {
          if (dr === 0 && dc === 0) continue;
          if (hasStone(r + dr, c + dc)) near = true;
        }
      }
      if (near) arr.push({ r, c });
    }
  }
  return arr;
}

function scoreMove(r, c) {
  // 근처 가산(주변에 돌 많을수록)
  let proximity = 0;
  for (let dr = -2; dr <= 2; dr++) {
    for (let dc = -2; dc <= 2; dc++) {
      if (dr === 0 && dc === 0) continue;
      const rr = r + dr, cc = c + dc;
      if (inBounds(rr, cc) && board[rr][cc] !== EMPTY) proximity += 1;
    }
  }

  // 가상 착수로 패턴 가중치
  // 내 공격(WHITE)
  board[r][c] = WHITE;
  const myOpen4 = countOpenNAtMove(r, c, WHITE, 4);
  const myOpen3 = countOpenNAtMove(r, c, WHITE, 3);
  const myMaxRun = maxRunAtMove(r, c, WHITE);
  board[r][c] = EMPTY;

  // 상대 방어(BLACK): 상대가 여기 두면 강해지는 자리면(4/3) 점수 ↑
  board[r][c] = BLACK;
  const oppOpen4 = countOpenNAtMove(r, c, BLACK, 4);
  const oppOpen3 = countOpenNAtMove(r, c, BLACK, 3);
  const oppMaxRun = maxRunAtMove(r, c, BLACK);
  board[r][c] = EMPTY;

  // 점수 조합(간단한 휴리스틱)
  let score = 0;
  score += proximity * 2;

  // 공격 우선
  if (myMaxRun >= 5) score += 100000; // 사실 여기까지 오면 winMove에서 걸러지지만 안전장치
  score += myOpen4 * 800;
  score += myOpen3 * 120;
  score += myMaxRun * 15;

  // 방어도 중요
  score += oppOpen4 * 600;
  score += oppOpen3 * 80;
  score += oppMaxRun * 10;

  // 중앙 선호(초반 체감 개선)
  const center = (SIZE - 1) / 2;
  const dist = Math.abs(r - center) + Math.abs(c - center);
  score += Math.max(0, 20 - dist);

  return score;
}

// -------------------- Forbidden rules (3) --------------------
// 아주 실무형(간단) 구현:
// - 장목(6목 이상): 흑 금지
// - 33: "열린 3"이 2개 이상이면 흑 금지
// - 44: "열린 4"가 2개 이상이면 흑 금지
// ※ 정통 렌주 판정만큼 완벽하진 않지만 "옵션"으로 체감/학습용에 충분히 쓸만함
function checkForbiddenMove(r, c, player) {
  if (player !== BLACK) return null; // 금수는 흑만

  // 가상 착수
  board[r][c] = BLACK;

  const over = maxRunAtMove(r, c, BLACK) >= 6;
  const open3 = countOpenNAtMove(r, c, BLACK, 3);
  const open4 = countOpenNAtMove(r, c, BLACK, 4);

  // 원복
  board[r][c] = EMPTY;

  if (over) return "장목(6목 이상)";
  if (open4 >= 2) return "44";
  if (open3 >= 2) return "33";
  return null;
}

// 열린 N(3/4) 개수: 4방향에서 "빈칸 + N연속 + 빈칸" 패턴이 몇 번 생기는지 카운트
function countOpenNAtMove(r, c, player, n) {
  const dirs = [
    { dr: 0, dc: 1 },
    { dr: 1, dc: 0 },
    { dr: 1, dc: 1 },
    { dr: 1, dc: -1 },
  ];

  let count = 0;
  for (const { dr, dc } of dirs) {
    // 한 방향 라인을 넉넉히 뽑기 (move 중심으로 -5..+5)
    const line = [];
    for (let k = -5; k <= 5; k++) {
      const rr = r + dr * k;
      const cc = c + dc * k;
      if (!inBounds(rr, cc)) {
        line.push(9); // boundary marker
      } else {
        line.push(board[rr][cc]); // 0/1/2
      }
    }

    // boundary(9)는 "막힘"처럼 취급
    // 패턴: 0, player x n, 0
    for (let i = 0; i <= line.length - (n + 2); i++) {
      if (line[i] !== EMPTY) continue;
      let ok = true;
      for (let j = 1; j <= n; j++) {
        if (line[i + j] !== player) { ok = false; break; }
      }
      if (!ok) continue;
      if (line[i + n + 1] !== EMPTY) continue;
      count += 1;
    }
  }
  return count;
}

// move를 포함한 최대 연속 길이(가로/세로/대각) 중 최대값
function maxRunAtMove(r, c, player) {
  const dirs = [
    { dr: 0, dc: 1 },
    { dr: 1, dc: 0 },
    { dr: 1, dc: 1 },
    { dr: 1, dc: -1 },
  ];

  let best = 1;
  for (const { dr, dc } of dirs) {
    let len = 1;

    let rr = r + dr, cc = c + dc;
    while (inBounds(rr, cc) && board[rr][cc] === player) { len++; rr += dr; cc += dc; }

    rr = r - dr; cc = c - dc;
    while (inBounds(rr, cc) && board[rr][cc] === player) { len++; rr -= dr; cc -= dc; }

    if (len > best) best = len;
  }
  return best;
}

// -------------------- core board ops --------------------
function placeStone(r, c, player) {
  board[r][c] = player;
  moveStack.push({ r, c, player });

  const idx = r * SIZE + c;
  const cell = cells[idx];

  const stone = document.createElement("div");
  stone.className = `stone ${player === BLACK ? "black" : "white"}`;
  cell.appendChild(stone);
}

function undo() {
  if (moveStack.length === 0) return;

  clearWinMarks();
  gameOver = false;

  // 사람vsAI라서 한 턴 = 2수(사람+AI)로 되돌리기
  for (let i = 0; i < 2; i++) {
    if (moveStack.length === 0) break;
    removeLastMove();
  }
clearLastAIMoveHighlight();


  current = BLACK;
  updateTurnBadge();
  updateStatus("되돌렸어요. 흑 차례입니다.");
  setUndoEnabled();
}

function removeLastMove() {
  const last = moveStack.pop();
  board[last.r][last.c] = EMPTY;

  const idx = last.r * SIZE + last.c;
  const cell = cells[idx];
  cell.innerHTML = "";
}

function endGame(message, winLine = null) {
  gameOver = true;
  if (winLine) markWinLine(winLine);
  updateTurnBadge(true);
  updateStatus(message);
  setUndoEnabled();
}

function isBoardFull() {
  for (let r = 0; r < SIZE; r++) {
    for (let c = 0; c < SIZE; c++) if (board[r][c] === EMPTY) return false;
  }
  return true;
}

function updateStatus(msg) {
  statusTextEl.textContent = msg;
}

function updateTurnBadge(forceGameOver = false) {
  if (forceGameOver || gameOver) {
    turnBadgeEl.textContent = "게임 종료";
    return;
  }
  turnBadgeEl.textContent = (current === BLACK) ? "흑 차례" : "백 차례";
}

function setUndoEnabled() {
  undoBtn.disabled = (moveStack.length === 0);
}

function clearWinMarks() {
  for (const cell of cells) cell.classList.remove("winMark");
}

// -------------------- win detect --------------------
function getWinLine(r, c, player) {
  const dirs = [
    { dr: 0, dc: 1 },
    { dr: 1, dc: 0 },
    { dr: 1, dc: 1 },
    { dr: 1, dc: -1 },
  ];

  for (const { dr, dc } of dirs) {
    const line = [{ r, c }];

    let rr = r + dr, cc = c + dc;
    while (inBounds(rr, cc) && board[rr][cc] === player) {
      line.push({ r: rr, c: cc });
      rr += dr; cc += dc;
    }

    rr = r - dr; cc = c - dc;
    while (inBounds(rr, cc) && board[rr][cc] === player) {
      line.unshift({ r: rr, c: cc });
      rr -= dr; cc -= dc;
    }

    if (line.length >= 5) return pickFiveIncludingMove(line, { r, c });
  }
  return null;
}

function pickFiveIncludingMove(fullLine, move) {
  for (let start = 0; start <= fullLine.length - 5; start++) {
    const slice = fullLine.slice(start, start + 5);
    if (slice.some(p => p.r === move.r && p.c === move.c)) return slice;
  }
  return fullLine.slice(0, 5);
}

function markWinLine(winLine) {
  for (const p of winLine) {
    const idx = p.r * SIZE + p.c;
    cells[idx].classList.add("winMark");
  }
}

function inBounds(r, c) {
  return r >= 0 && r < SIZE && c >= 0 && c < SIZE;
}

// -------------------- events --------------------
newGameBtn.addEventListener("click", init);
undoBtn.addEventListener("click", undo);

lastAIMoveIdx = null;
clearLastAIMoveHighlight();


init();

