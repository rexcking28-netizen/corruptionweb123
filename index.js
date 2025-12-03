import express from "express";
import path from "path";
import { fileURLToPath } from "url";
import helmet from "helmet";
import cors from "cors";
import bodyParser from "body-parser";
import compression from "compression";
import fs from "fs";
import shortid from "shortid";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const app = express();
app.use(helmet());
app.use(cors());
app.use(bodyParser.json({ limit: "1mb" }));
app.use(compression());
app.use(express.static(path.join(__dirname, "public")));

const DB_FILE = path.join(__dirname, "db.json");

// Simple JSON database helpers (synchronous for simplicity)
function ensureDB(){
  if (!fs.existsSync(DB_FILE)) {
    fs.writeFileSync(DB_FILE, JSON.stringify({ reports: [], suggestions: [] }, null, 2));
  }
}

function readDB(){
  ensureDB();
  const raw = fs.readFileSync(DB_FILE, { encoding: "utf-8" });
  try {
    return JSON.parse(raw || "{}");
  } catch (e){
    // if corrupted, reset
    const base = { reports: [], suggestions: [] };
    fs.writeFileSync(DB_FILE, JSON.stringify(base, null, 2));
    return base;
  }
}

function writeDB(data){
  fs.writeFileSync(DB_FILE, JSON.stringify(data, null, 2));
}

function nowISO(){ return new Date().toISOString(); }

// Routes
app.get("/api/reports", (req, res) => {
  const db = readDB();
  res.json((db.reports || []).slice().reverse());
});

app.post("/api/reports", (req, res) => {
  const { title, description, location, reporter } = req.body;
  if (!title || !description) return res.status(400).json({ error: "title and description required" });
  const db = readDB();
  const report = {
    id: shortid.generate(),
    title,
    description,
    location: location || "",
    reporter: reporter || "anonymous",
    status: "open",
    createdAt: nowISO()
  };
  db.reports.push(report);
  writeDB(db);
  res.status(201).json(report);
});

app.get("/api/reports/:id", (req, res) => {
  const db = readDB();
  const r = db.reports.find(x => x.id === req.params.id);
  if (!r) return res.status(404).json({ error: "report not found" });
  const suggestions = (db.suggestions || []).filter(s => s.reportId === r.id).sort((a,b)=>b.votes - a.votes);
  res.json({ ...r, suggestions });
});

app.post("/api/reports/:id/suggestions", (req, res) => {
  const { text, author } = req.body;
  if (!text) return res.status(400).json({ error: "text required" });
  const db = readDB();
  const report = db.reports.find(x => x.id === req.params.id);
  if (!report) return res.status(404).json({ error: "report not found" });
  const suggestion = {
    id: shortid.generate(),
    reportId: report.id,
    text,
    author: author || "anonymous",
    votes: 0,
    createdAt: nowISO()
  };
  db.suggestions.push(suggestion);
  writeDB(db);
  res.status(201).json(suggestion);
});

app.post("/api/suggestions/:id/vote", (req, res) => {
  const { delta } = req.body;
  if (typeof delta !== "number") return res.status(400).json({ error: "delta number required" });
  const db = readDB();
  const s = db.suggestions.find(x => x.id === req.params.id);
  if (!s) return res.status(404).json({ error: "suggestion not found" });
  s.votes = (s.votes || 0) + (delta === 1 ? 1 : (delta === -1 ? -1 : 0));
  writeDB(db);
  res.json(s);
});

// Simple AI rule-based suggestions (same logic as before)
app.post("/api/ai-suggest", (req, res) => {
  const { title, description } = req.body;
  if (!description) return res.status(400).json({ error: "description required" });
  const text = ((title || "") + " " + description).toLowerCase();

  const mapping = [
    { keys: ["bribe","money","cash","pay"], solutions: ["File a formal complaint with the Anti-Corruption Bureau; keep records of transactions and receipts.", "Request witness statements and collect digital evidence (photos/screenshots).", "Report anonymously through secure channels and avoid direct confrontation."] },
    { keys: ["nepot","relative","family","favorit"], solutions: ["Request transparent documentation of the recruitment/promotion process; ask for selection criteria in writing.", "Escalate to an independent committee or ombudsman and request audit of the decision."] },
    { keys: ["license","permit","approval"], solutions: ["Check statutory processing times and demand an explanation in writing for delays.", "Use RTI/FOI (Right to Information) requests where applicable to obtain records."] },
    { keys: ["service","public works","contractor","tender"], solutions: ["Request tender documents and contractor selection criteria; demand a public audit of awarded contracts.", "Engage local media or civic groups to highlight discrepancies."] },
    { keys: ["police","official","officer"], solutions: ["Record badge numbers, names and collect witnesses; file an internal complaint and retain copies.", "If unsafe, report to higher authorities or human rights commission, and seek legal counsel."] },
    { keys: ["school","college","exam","marks"], solutions: ["Request re-evaluation and ask for transparent grading rubrics; escalate to academic grievance cell.", "Collect correspondence and submit formal appeals within the academic deadline."] }
  ];

  const fallback = [
    "Document everything: dates, times, names, and take photographic or digital evidence where possible.",
    "Approach an NGO or legal aid clinic for guidance on safe reporting and protection.",
    "Consider reporting anonymously and ask for witness protection if you fear retaliation."
  ];

  let suggestions = [];
  mapping.forEach(m => {
    const matchCount = m.keys.reduce((acc,k) => acc + (text.includes(k) ? 1 : 0), 0);
    if (matchCount > 0) m.solutions.forEach(s => suggestions.push({ text: s, score: matchCount }));
  });

  if (text.length < 80) suggestions.push({ text: "Provide more details (who, when, where) to improve evidence and help authorities act.", score: 0.5 });

  if (suggestions.length === 0) fallback.forEach((f,i) => suggestions.push({ text: f, score: 0.2 - i*0.01 }));

  const seen = new Set();
  suggestions = suggestions.filter(s => { if (seen.has(s.text)) return false; seen.add(s.text); return true; }).sort((a,b)=>b.score - a.score).slice(0,6);
  suggestions = suggestions.map(s => ({ ...s, rationale: "Generated from report keywords and best-practice heuristics." }));

  res.json({ suggestions, generatedAt: nowISO() });
});

// Serve frontend SPA
app.get("*", (req, res) => {
  res.sendFile(path.join(__dirname, "public", "index.html"));
});

const port = process.env.PORT || 4000;
app.listen(port, () => console.log("Server running on http://localhost:" + port));
