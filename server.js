const crypto = require("crypto");
const fs = require("fs");
const http = require("http");
const path = require("path");

const PORT = Number(process.env.PORT || 3000);
const ROOT = __dirname;
const DATA_DIR = path.join(ROOT, "data");
const DB_FILE = path.join(DATA_DIR, "db.json");
const SITE_URL = (process.env.SITE_URL || process.env.RENDER_EXTERNAL_URL || `http://localhost:${PORT}`).replace(/\/$/, "");

const starterQuestions = [
  {
    text: "Qui est le plus susceptible de chanter fort pendant une soiree ?",
    answers: ["Papa", "Maman", "Le cousin", "La meilleure amie"],
    correct: 2
  },
  {
    text: "Devine le film : magicien, ecole, balai volant.",
    answers: ["Narnia", "Harry Potter", "Merlin", "Matilda"],
    correct: 1
  },
  {
    text: "Combien de mois ont 28 jours ?",
    answers: ["1", "2", "6", "Tous"],
    correct: 3
  }
];

function createInitialDb() {
  return {
    users: [],
    quizzes: [
      {
        id: crypto.randomUUID(),
        ownerId: "demo",
        title: "Quiz famille pret a jouer",
        questions: starterQuestions
      }
    ],
    games: []
  };
}

function ensureDb() {
  if (!fs.existsSync(DATA_DIR)) fs.mkdirSync(DATA_DIR, { recursive: true });
  if (!fs.existsSync(DB_FILE)) {
    fs.writeFileSync(DB_FILE, JSON.stringify(createInitialDb(), null, 2));
  }
}

function readDb() {
  ensureDb();
  return JSON.parse(fs.readFileSync(DB_FILE, "utf8"));
}

function writeDb(db) {
  fs.writeFileSync(DB_FILE, JSON.stringify(db, null, 2));
}

function sendJson(res, status, payload) {
  res.writeHead(status, {
    "Content-Type": "application/json; charset=utf-8"
  });
  res.end(JSON.stringify(payload));
}

function sendError(res, status, error) {
  sendJson(res, status, { error });
}

function readBody(req) {
  return new Promise((resolve, reject) => {
    let body = "";
    req.on("data", (chunk) => {
      body += chunk;
      if (body.length > 1_000_000) {
        req.destroy();
        reject(new Error("Requete trop grande."));
      }
    });
    req.on("end", () => {
      try {
        resolve(body ? JSON.parse(body) : {});
      } catch {
        reject(new Error("JSON invalide."));
      }
    });
  });
}

function hashPassword(password, salt = crypto.randomBytes(16).toString("hex")) {
  const hash = crypto.pbkdf2Sync(password, salt, 120000, 32, "sha256").toString("hex");
  return { salt, hash };
}

function publicUser(user) {
  return { id: user.id, name: user.name, email: user.email };
}

function authUser(req, db) {
  const header = req.headers.authorization || "";
  const token = header.startsWith("Bearer ") ? header.slice(7) : "";
  if (!token) return null;
  return db.users.find((user) => user.token === token) || null;
}

function cleanQuiz(quiz) {
  return {
    id: quiz.id,
    ownerId: quiz.ownerId,
    title: quiz.title,
    questions: quiz.questions
  };
}

function getGamePayload(db, game, playerId, feedback = "") {
  const quiz = db.quizzes.find((item) => item.id === game.quizId);
  const player = game.players.find((item) => item.id === playerId);
  const index = player?.questionIndex || 0;
  const finished = !quiz || !player || index >= quiz.questions.length;
  const question = finished ? null : quiz.questions[index];

  return {
    code: game.code,
    finished,
    feedback,
    playerScore: player?.score || 0,
    questionNumber: Math.min(index + 1, quiz?.questions.length || 0),
    totalQuestions: quiz?.questions.length || 0,
    question: question
      ? {
          text: question.text,
          answers: question.answers
        }
      : null,
    leaderboard: [...game.players]
      .sort((a, b) => b.score - a.score)
      .map((item) => ({ nickname: item.nickname, score: item.score }))
  };
}

async function handleApi(req, res, pathname) {
  const db = readDb();
  const user = authUser(req, db);

  if (req.method === "POST" && pathname === "/api/signup") {
    const body = await readBody(req);
    const email = String(body.email || "").toLowerCase().trim();
    const name = String(body.name || "").trim();
    const password = String(body.password || "");

    if (!name || !email || password.length < 4) {
      return sendError(res, 400, "Nom, email et mot de passe sont obligatoires.");
    }
    if (db.users.some((item) => item.email === email)) {
      return sendError(res, 409, "Ce compte existe deja.");
    }

    const secured = hashPassword(password);
    const newUser = {
      id: crypto.randomUUID(),
      name,
      email,
      passwordHash: secured.hash,
      salt: secured.salt,
      token: crypto.randomBytes(32).toString("hex")
    };
    db.users.push(newUser);
    writeDb(db);
    return sendJson(res, 201, { user: publicUser(newUser), token: newUser.token });
  }

  if (req.method === "POST" && pathname === "/api/login") {
    const body = await readBody(req);
    const email = String(body.email || "").toLowerCase().trim();
    const password = String(body.password || "");
    const found = db.users.find((item) => item.email === email);

    if (!found || hashPassword(password, found.salt).hash !== found.passwordHash) {
      return sendError(res, 401, "Email ou mot de passe incorrect.");
    }

    found.token = crypto.randomBytes(32).toString("hex");
    writeDb(db);
    return sendJson(res, 200, { user: publicUser(found), token: found.token });
  }

  if (req.method === "GET" && pathname === "/api/me") {
    if (!user) return sendError(res, 401, "Connexion requise.");
    return sendJson(res, 200, { user: publicUser(user) });
  }

  if (req.method === "GET" && pathname === "/api/quizzes") {
    if (!user) return sendError(res, 401, "Connexion requise.");
    const quizzes = db.quizzes
      .filter((quiz) => quiz.ownerId === "demo" || quiz.ownerId === user.id)
      .map(cleanQuiz);
    return sendJson(res, 200, { quizzes });
  }

  if (req.method === "POST" && pathname === "/api/quizzes") {
    if (!user) return sendError(res, 401, "Connexion requise.");
    const body = await readBody(req);
    const questions = Array.isArray(body.questions) ? body.questions : [];
    const quiz = {
      id: crypto.randomUUID(),
      ownerId: user.id,
      title: String(body.title || "Nouveau quiz").trim(),
      questions: questions.map((question) => ({
        text: String(question.text || "").trim(),
        answers: Array.isArray(question.answers) ? question.answers.map((answer) => String(answer).trim()).slice(0, 4) : [],
        correct: Number(question.correct)
      })).filter((question) => (
        question.text &&
        question.answers.length === 4 &&
        question.answers.every(Boolean) &&
        Number.isInteger(question.correct) &&
        question.correct >= 0 &&
        question.correct <= 3
      ))
    };
    db.quizzes.unshift(quiz);
    writeDb(db);
    return sendJson(res, 201, { quiz: cleanQuiz(quiz) });
  }

  const quizMatch = pathname.match(/^\/api\/quizzes\/([^/]+)$/);
  if (quizMatch && req.method === "PUT") {
    if (!user) return sendError(res, 401, "Connexion requise.");
    const quiz = db.quizzes.find((item) => item.id === quizMatch[1] && item.ownerId === user.id);
    if (!quiz) return sendError(res, 404, "Quiz introuvable.");
    const body = await readBody(req);
    quiz.title = String(body.title || "Quiz sans titre").trim();
    writeDb(db);
    return sendJson(res, 200, { quiz: cleanQuiz(quiz) });
  }

  const questionMatch = pathname.match(/^\/api\/quizzes\/([^/]+)\/questions$/);
  if (questionMatch && req.method === "POST") {
    if (!user) return sendError(res, 401, "Connexion requise.");
    const quiz = db.quizzes.find((item) => item.id === questionMatch[1] && item.ownerId === user.id);
    if (!quiz) return sendError(res, 404, "Quiz introuvable.");
    const body = await readBody(req);
    const question = {
      text: String(body.text || "").trim(),
      answers: Array.isArray(body.answers) ? body.answers.map((answer) => String(answer).trim()) : [],
      correct: Number(body.correct)
    };
    if (!question.text || question.answers.length !== 4 || question.answers.some((answer) => !answer)) {
      return sendError(res, 400, "La question doit avoir 4 reponses.");
    }
    if (!Number.isInteger(question.correct) || question.correct < 0 || question.correct > 3) {
      return sendError(res, 400, "Bonne reponse invalide.");
    }
    quiz.questions.push(question);
    writeDb(db);
    return sendJson(res, 201, { quiz: cleanQuiz(quiz) });
  }

  if (req.method === "POST" && pathname === "/api/games") {
    if (!user) return sendError(res, 401, "Connexion requise.");
    const body = await readBody(req);
    const quiz = db.quizzes.find((item) => item.id === body.quizId && (item.ownerId === user.id || item.ownerId === "demo"));
    if (!quiz || !quiz.questions.length) return sendError(res, 404, "Quiz introuvable ou vide.");

    let code = "";
    do {
      code = String(Math.floor(100000 + Math.random() * 900000));
    } while (db.games.some((game) => game.code === code));

    const game = {
      code,
      quizId: quiz.id,
      hostId: user.id,
      players: [],
      createdAt: Date.now()
    };
    db.games.push(game);
    writeDb(db);
    return sendJson(res, 201, { game: { code } });
  }

  const joinMatch = pathname.match(/^\/api\/games\/(\d{6})\/join$/);
  if (joinMatch && req.method === "POST") {
    const body = await readBody(req);
    const game = db.games.find((item) => item.code === joinMatch[1]);
    if (!game) return sendError(res, 404, "Code introuvable.");
    const nickname = String(body.nickname || "").trim().slice(0, 24);
    if (!nickname) return sendError(res, 400, "Pseudo obligatoire.");
    const player = {
      id: crypto.randomUUID(),
      nickname,
      score: 0,
      questionIndex: 0
    };
    game.players.push(player);
    writeDb(db);
    return sendJson(res, 201, {
      playerId: player.id,
      game: getGamePayload(db, game, player.id)
    });
  }

  const gameMatch = pathname.match(/^\/api\/games\/(\d{6})$/);
  if (gameMatch && req.method === "GET") {
    const url = new URL(req.url, `http://${req.headers.host}`);
    const game = db.games.find((item) => item.code === gameMatch[1]);
    if (!game) return sendError(res, 404, "Code introuvable.");
    const playerId = url.searchParams.get("playerId") || "";
    if (!game.players.some((player) => player.id === playerId)) {
      return sendError(res, 404, "Joueur introuvable.");
    }
    return sendJson(res, 200, { game: getGamePayload(db, game, playerId) });
  }

  const answerMatch = pathname.match(/^\/api\/games\/(\d{6})\/answer$/);
  if (answerMatch && req.method === "POST") {
    const body = await readBody(req);
    const game = db.games.find((item) => item.code === answerMatch[1]);
    if (!game) return sendError(res, 404, "Code introuvable.");
    const player = game.players.find((item) => item.id === body.playerId);
    if (!player) return sendError(res, 404, "Joueur introuvable.");
    const quiz = db.quizzes.find((item) => item.id === game.quizId);
    const question = quiz.questions[player.questionIndex];
    if (!question) {
      return sendJson(res, 200, { game: getGamePayload(db, game, player.id) });
    }

    const isCorrect = Number(body.answerIndex) === question.correct;
    if (isCorrect) player.score += 1000;
    player.questionIndex += 1;
    writeDb(db);
    return sendJson(res, 200, {
      game: getGamePayload(db, game, player.id, isCorrect ? "Bonne reponse ! +1000 pts" : "Mauvaise reponse.")
    });
  }

  return sendError(res, 404, "Route API introuvable.");
}

function serveStatic(req, res, pathname) {
  if (pathname === "/robots.txt") {
    res.writeHead(200, { "Content-Type": "text/plain; charset=utf-8" });
    res.end(`User-agent: *\nAllow: /\nSitemap: ${SITE_URL}/sitemap.xml\n`);
    return;
  }

  if (pathname === "/sitemap.xml") {
    res.writeHead(200, { "Content-Type": "application/xml; charset=utf-8" });
    res.end(`<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">
  <url>
    <loc>${SITE_URL}/</loc>
    <changefreq>weekly</changefreq>
    <priority>1.0</priority>
  </url>
</urlset>`);
    return;
  }

  const requested = pathname === "/" ? "/index.html" : pathname;
  const filePath = path.normalize(path.join(ROOT, requested));

  if (!filePath.startsWith(ROOT)) {
    res.writeHead(403);
    res.end("Forbidden");
    return;
  }

  fs.readFile(filePath, (error, content) => {
    if (error) {
      res.writeHead(404);
      res.end("Not found");
      return;
    }

    const ext = path.extname(filePath);
    const types = {
      ".html": "text/html; charset=utf-8",
      ".css": "text/css; charset=utf-8",
      ".js": "text/javascript; charset=utf-8",
      ".json": "application/json; charset=utf-8"
    };
    res.writeHead(200, { "Content-Type": types[ext] || "application/octet-stream" });
    res.end(content);
  });
}

const server = http.createServer(async (req, res) => {
  const url = new URL(req.url, `http://${req.headers.host}`);

  try {
    if (url.pathname.startsWith("/api/")) {
      await handleApi(req, res, url.pathname);
      return;
    }
    serveStatic(req, res, url.pathname);
  } catch (error) {
    sendError(res, 500, error.message || "Erreur serveur.");
  }
});

if (require.main === module) {
  server.listen(PORT, () => {
    ensureDb();
    console.log(`Quiz Famille en ligne sur http://localhost:${PORT}`);
  });
}

module.exports = { server, readDb, writeDb };
