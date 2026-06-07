let token = localStorage.getItem("quiz-token") || "";
let user = null;
let quizzes = [];
let currentQuizId = null;
let currentGame = null;
let currentPlayerId = localStorage.getItem("quiz-player-id") || "";
let gamePoll = null;

const views = document.querySelectorAll(".view");
const tabs = document.querySelectorAll(".tab");
const toast = document.querySelector("#toast");

const signupForm = document.querySelector("#signupForm");
const loginForm = document.querySelector("#loginForm");
const logoutBtn = document.querySelector("#logoutBtn");
const newQuizBtn = document.querySelector("#newQuizBtn");
const saveQuizBtn = document.querySelector("#saveQuizBtn");
const hostQuizBtn = document.querySelector("#hostQuizBtn");
const questionForm = document.querySelector("#questionForm");
const joinForm = document.querySelector("#joinForm");
const quizList = document.querySelector("#quizList");
const questionList = document.querySelector("#questionList");
const quizTitle = document.querySelector("#quizTitle");
const welcomeTitle = document.querySelector("#welcomeTitle");

async function api(path, options = {}) {
  const response = await fetch(path, {
    ...options,
    headers: {
      "Content-Type": "application/json",
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
      ...(options.headers || {})
    }
  });

  const payload = await response.json().catch(() => ({}));
  if (!response.ok) {
    throw new Error(payload.error || "Erreur serveur.");
  }
  return payload;
}

function showToast(message) {
  toast.textContent = message;
  toast.classList.add("show");
  window.setTimeout(() => toast.classList.remove("show"), 2600);
}

function setView(viewId) {
  views.forEach((view) => view.classList.toggle("active", view.id === viewId));
  tabs.forEach((tab) => tab.classList.toggle("active", tab.dataset.view === viewId));
}

function requireAccount() {
  if (!user) {
    showToast("Connecte-toi ou cree un compte pour utiliser le studio.");
    setView("authView");
    return false;
  }
  return true;
}

async function refreshSession() {
  if (!token) {
    render();
    return;
  }

  try {
    const session = await api("/api/me");
    user = session.user;
    await loadQuizzes();
    setView("dashboardView");
  } catch {
    token = "";
    localStorage.removeItem("quiz-token");
  }
  render();
}

async function loadQuizzes() {
  const data = await api("/api/quizzes");
  quizzes = data.quizzes;
  if (!currentQuizId || !quizzes.some((quiz) => quiz.id === currentQuizId)) {
    currentQuizId = quizzes[0]?.id || null;
  }
}

function getCurrentQuiz() {
  return quizzes.find((quiz) => quiz.id === currentQuizId);
}

function render() {
  logoutBtn.hidden = !user;
  welcomeTitle.textContent = user ? `Bonjour ${user.name}` : "Mes quiz";
  renderQuizList();
  renderEditor();
}

function renderQuizList() {
  quizList.innerHTML = "";

  if (!quizzes.length) {
    quizList.innerHTML = "<p>Aucun quiz pour le moment.</p>";
    return;
  }

  quizzes.forEach((quiz) => {
    const button = document.createElement("button");
    button.className = `quiz-item ${quiz.id === currentQuizId ? "active" : ""}`;
    button.type = "button";
    button.textContent = `${quiz.title} (${quiz.questions.length})`;
    button.addEventListener("click", () => {
      currentQuizId = quiz.id;
      render();
    });
    quizList.appendChild(button);
  });
}

function renderEditor() {
  const quiz = getCurrentQuiz();
  quizTitle.value = quiz?.title || "";
  questionList.innerHTML = "";

  if (!quiz) {
    questionList.innerHTML = "<p>Connecte-toi puis cree un quiz.</p>";
    return;
  }

  quiz.questions.forEach((question, index) => {
    const card = document.createElement("article");
    card.className = "question-card";
    card.innerHTML = `
      <strong>${index + 1}. ${escapeHtml(question.text)}</strong>
      <span>Bonne reponse : ${escapeHtml(question.answers[question.correct])}</span>
    `;
    questionList.appendChild(card);
  });
}

function escapeHtml(value) {
  return String(value)
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#039;");
}

tabs.forEach((tab) => {
  tab.addEventListener("click", () => {
    if (tab.dataset.view === "dashboardView" && !requireAccount()) return;
    setView(tab.dataset.view);
  });
});

signupForm.addEventListener("submit", async (event) => {
  event.preventDefault();
  const form = new FormData(signupForm);

  try {
    const data = await api("/api/signup", {
      method: "POST",
      body: JSON.stringify({
        name: form.get("name").trim(),
        email: form.get("email").toLowerCase().trim(),
        password: form.get("password")
      })
    });
    token = data.token;
    user = data.user;
    localStorage.setItem("quiz-token", token);
    signupForm.reset();
    await loadQuizzes();
    render();
    setView("dashboardView");
    showToast("Compte cree. Bienvenue !");
  } catch (error) {
    showToast(error.message);
  }
});

loginForm.addEventListener("submit", async (event) => {
  event.preventDefault();
  const form = new FormData(loginForm);

  try {
    const data = await api("/api/login", {
      method: "POST",
      body: JSON.stringify({
        email: form.get("email").toLowerCase().trim(),
        password: form.get("password")
      })
    });
    token = data.token;
    user = data.user;
    localStorage.setItem("quiz-token", token);
    loginForm.reset();
    await loadQuizzes();
    render();
    setView("dashboardView");
    showToast("Connexion reussie.");
  } catch (error) {
    showToast(error.message);
  }
});

logoutBtn.addEventListener("click", () => {
  token = "";
  user = null;
  quizzes = [];
  currentQuizId = null;
  localStorage.removeItem("quiz-token");
  stopPolling();
  render();
  setView("authView");
  showToast("Deconnecte.");
});

newQuizBtn.addEventListener("click", async () => {
  if (!requireAccount()) return;

  try {
    const data = await api("/api/quizzes", {
      method: "POST",
      body: JSON.stringify({ title: "Nouveau quiz" })
    });
    await loadQuizzes();
    currentQuizId = data.quiz.id;
    render();
  } catch (error) {
    showToast(error.message);
  }
});

saveQuizBtn.addEventListener("click", async () => {
  if (!requireAccount()) return;
  const quiz = await getEditableQuiz();
  if (!quiz) return;

  try {
    await api(`/api/quizzes/${quiz.id}`, {
      method: "PUT",
      body: JSON.stringify({ title: quizTitle.value.trim() || "Quiz sans titre" })
    });
    await loadQuizzes();
    render();
    showToast("Quiz enregistre.");
  } catch (error) {
    showToast(error.message);
  }
});

questionForm.addEventListener("submit", async (event) => {
  event.preventDefault();
  if (!requireAccount()) return;
  const quiz = await getEditableQuiz();
  if (!quiz) return;

  const form = new FormData(questionForm);

  try {
    await api(`/api/quizzes/${quiz.id}/questions`, {
      method: "POST",
      body: JSON.stringify({
        text: form.get("text").trim(),
        answers: ["a", "b", "c", "d"].map((key) => form.get(key).trim()),
        correct: Number(form.get("correct"))
      })
    });
    questionForm.reset();
    await loadQuizzes();
    render();
    showToast("Question ajoutee.");
  } catch (error) {
    showToast(error.message);
  }
});

async function getEditableQuiz() {
  const quiz = getCurrentQuiz();
  if (!quiz) return null;
  if (quiz.ownerId !== "demo") return quiz;

  const data = await api("/api/quizzes", {
    method: "POST",
    body: JSON.stringify({
      title: `${quiz.title} copie`,
      questions: quiz.questions
    })
  });
  await loadQuizzes();
  currentQuizId = data.quiz.id;
  render();
  return data.quiz;
}

hostQuizBtn.addEventListener("click", async () => {
  if (!requireAccount()) return;
  const quiz = getCurrentQuiz();
  if (!quiz || !quiz.questions.length) {
    showToast("Ajoute au moins une question avant de lancer.");
    return;
  }

  try {
    const data = await api("/api/games", {
      method: "POST",
      body: JSON.stringify({ quizId: quiz.id })
    });
    document.querySelector("#previewCode").textContent = data.game.code;
    showToast(`Partie lancee. Code : ${data.game.code}`);
    setView("joinView");
  } catch (error) {
    showToast(error.message);
  }
});

joinForm.addEventListener("submit", async (event) => {
  event.preventDefault();
  const form = new FormData(joinForm);

  try {
    const data = await api(`/api/games/${form.get("code").trim()}/join`, {
      method: "POST",
      body: JSON.stringify({ nickname: form.get("nickname").trim() })
    });
    currentGame = data.game;
    currentPlayerId = data.playerId;
    localStorage.setItem("quiz-player-id", currentPlayerId);
    setView("gameView");
    renderGame(data.game);
    startPolling(data.game.code);
  } catch (error) {
    showToast(error.message);
  }
});

function startPolling(code) {
  stopPolling();
  gamePoll = window.setInterval(async () => {
    try {
      const data = await api(`/api/games/${code}?playerId=${encodeURIComponent(currentPlayerId)}`);
      currentGame = data.game;
      renderGame(data.game);
    } catch {
      stopPolling();
    }
  }, 1600);
}

function stopPolling() {
  window.clearInterval(gamePoll);
  gamePoll = null;
}

function renderGame(game) {
  document.querySelector("#gameCode").textContent = `Code ${game.code}`;
  document.querySelector("#score").textContent = `${game.playerScore} pts`;
  document.querySelector("#timer").textContent = game.finished ? "Fin" : `${game.questionNumber}/${game.totalQuestions}`;
  document.querySelector("#feedback").textContent = game.feedback || "";

  const questionTitle = document.querySelector("#gameQuestion");
  const answerBox = document.querySelector("#gameAnswers");
  answerBox.innerHTML = "";

  if (game.finished) {
    questionTitle.textContent = "Partie terminee !";
    document.querySelector("#feedback").textContent = "Bravo, le classement final est pret.";
    renderLeaderboard(game.leaderboard);
    stopPolling();
    return;
  }

  questionTitle.textContent = game.question.text;
  game.question.answers.forEach((answer, index) => {
    const button = document.createElement("button");
    button.type = "button";
    button.textContent = answer;
    button.addEventListener("click", () => answerQuestion(index));
    answerBox.appendChild(button);
  });
  renderLeaderboard(game.leaderboard);
}

async function answerQuestion(answerIndex) {
  if (!currentGame) return;

  try {
    const data = await api(`/api/games/${currentGame.code}/answer`, {
      method: "POST",
      body: JSON.stringify({ playerId: currentPlayerId, answerIndex })
    });
    currentGame = data.game;
    renderGame(data.game);
  } catch (error) {
    showToast(error.message);
  }
}

function renderLeaderboard(players) {
  const list = document.querySelector("#leaderboardList");
  list.innerHTML = "";
  players.forEach((player) => {
    const item = document.createElement("li");
    item.textContent = `${player.nickname} - ${player.score} pts`;
    list.appendChild(item);
  });
}

refreshSession();
