const fs = require("node:fs");
const path = require("node:path");
const pool = require("../../db/pool");
const { AppError } = require("../../shared/errors");
const { composeSemanticReply, lookupMeaning } = require("./ai.local.vocab");

const LOCAL_MODELS = Object.freeze(["gymflow-brain-v1"]);
const TRAINING_FILE = path.join(__dirname, "../../../storage/ai-brain-training.json");

function isSupportedModel(model) {
  return !model || LOCAL_MODELS.includes(model);
}

function aborted() {
  return new AppError({ status: 499, code: "AI_ABORTED", message: "Generation stopped." });
}

const SYNONYM_MAP = {
  kia: "kya", kyaa: "kya", ky: "kya",
  kese: "kaise", kesay: "kaise", kaisy: "kaise", kaisa: "kaise", kaisi: "kaise",
  bta: "batao", btao: "batao", btado: "batao", bata: "batao", batado: "batao", btaen: "batao",
  kro: "karo", kren: "karo", karain: "karo", krna: "karna",
  kr: "kar", krr: "kar",
  rha: "raha", rhy: "rahe", rahy: "rahe", rahay: "rahe", rhi: "rahi",
  mjhe: "mujhe", mujhy: "mujhe", mujy: "mujhe", mje: "mujhe",
  tm: "tum", ap: "aap",
  hen: "hai", hain: "hai", hy: "hai", he: "hai",
  h: "hai", ho: "ho",
  nhi: "nahi", nai: "nahi", nh: "nahi", nae: "nahi",
  chaye: "chahiye", chaiye: "chahiye", chahye: "chahiye", chahiyay: "chahiye",
  axha: "acha", achaa: "acha", achha: "acha",
  yr: "yaar", yar: "yaar",
  bhi: "bhai", bro: "bhai", brdr: "bhai",
  muschle: "muscle", muscles: "muscle", muscl: "muscle",
  wazan: "weight", w8: "weight",
  pani: "paani", water: "paani",
  nend: "neend", sleep: "neend",
  khush: "happy", udas: "sad", udaas: "sad",
  thak: "tired", thakan: "tired", thaka: "tired",
  shukria: "shukriya", thx: "thanks", thank: "thanks",
  salam: "assalam", aoa: "assalam", assalamualaikum: "assalam",
  zindagi: "life",
  paisa: "paise", money: "paise",
  bhook: "bhook", bhuk: "bhook", hungry: "bhook",
  gussa: "gussa", angry: "gussa",
  chai: "chai", tea: "chai", coffee: "chai",
  barish: "barish", rain: "barish", mausam: "mausam", weather: "mausam",
};

const STOP_WORDS = new Set([
  "hai", "ho", "ka", "ki", "ke", "ko", "se", "mein", "me", "par", "pe", "to", "toh",
  "aur", "ya", "ek", "ye", "yeh", "wo", "woh", "is", "in", "the", "a", "an", "and",
  "or", "of", "for", "on", "at", "be", "bhai", "yaar", "mera", "meri", "mere",
]);

function normalizeText(raw = "") {
  return String(raw)
    .toLowerCase()
    .replace(/['"`.,!?/\\:;()[\]{}]/g, " ")
    .split(/\s+/)
    .filter(Boolean)
    .map((w) => SYNONYM_MAP[w] || w)
    .join(" ");
}

function tokenize(normText) {
  return normText.split(/\s+/).filter((w) => w.length > 1 && !STOP_WORDS.has(w));
}

function levenshtein(a, b) {
  if (a === b) return 0;
  if (!a.length) return b.length;
  if (!b.length) return a.length;
  const dp = Array.from({ length: a.length + 1 }, () => new Array(b.length + 1).fill(0));
  for (let i = 0; i <= a.length; i += 1) dp[i][0] = i;
  for (let j = 0; j <= b.length; j += 1) dp[0][j] = j;
  for (let i = 1; i <= a.length; i += 1) {
    for (let j = 1; j <= b.length; j += 1) {
      const cost = a[i - 1] === b[j - 1] ? 0 : 1;
      dp[i][j] = Math.min(dp[i - 1][j] + 1, dp[i][j - 1] + 1, dp[i - 1][j - 1] + cost);
    }
  }
  return dp[a.length][b.length];
}

function fuzzyTokenMatch(t1, t2) {
  if (t1 === t2) return 1;
  if (t1.length < 4 || t2.length < 4) return 0;
  const dist = levenshtein(t1, t2);
  const maxLen = Math.max(t1.length, t2.length);
  const sim = 1 - dist / maxLen;
  return sim >= 0.76 ? sim : 0;
}

function scorePhraseSimilarity(inputTokens, phraseNorm) {
  const phraseTokens = tokenize(phraseNorm);
  if (!inputTokens.length || !phraseTokens.length) return 0;
  let matchedWeight = 0;
  for (const pt of phraseTokens) {
    let best = 0;
    for (const it of inputTokens) {
      const s = fuzzyTokenMatch(it, pt);
      if (s > best) best = s;
    }
    matchedWeight += best;
  }
  const recall = matchedWeight / phraseTokens.length;
  const precision = matchedWeight / inputTokens.length;
  if (recall === 0) return 0;
  return (2 * recall * precision) / (recall + precision);
}

function pickRandom(arr) {
  return arr[Math.floor(Math.random() * arr.length)];
}

function loadCustomTraining() {
  try {
    if (!fs.existsSync(TRAINING_FILE)) return [];
    const parsed = JSON.parse(fs.readFileSync(TRAINING_FILE, "utf8"));
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

function saveCustomTraining(entries) {
  fs.mkdirSync(path.dirname(TRAINING_FILE), { recursive: true });
  fs.writeFileSync(TRAINING_FILE, JSON.stringify(entries, null, 2), "utf8");
}

function tryLearnCommand(rawText) {
  const arrowMatch = rawText.match(/^(?:seekho|train|teach|yaad rakho)\s*:\s*(.+?)\s*(?:=>|->|=)\s*(.+)$/i);
  const romanMatch = rawText.match(/^jab\s+(?:main|me|mei)\s+(?:boloon|bolu|kahu|kahoon|likhoon)\s+['"]?(.+?)['"]?\s+(?:to|toh)\s+(?:bolo|bolna|jawab do|reply karo)\s+['"]?(.+?)['"]?$/i);
  const match = arrowMatch || romanMatch;
  if (!match) return null;

  const question = match[1].trim();
  const answer = match[2].trim();
  if (!question || !answer) return null;

  const existing = loadCustomTraining();
  const normQ = normalizeText(question);
  const idx = existing.findIndex((item) => item.normQuestion === normQ);
  const record = {
    question,
    normQuestion: normQ,
    answer,
    updatedAt: new Date().toISOString(),
  };
  if (idx >= 0) existing[idx] = record;
  else existing.push(record);
  saveCustomTraining(existing);

  return `Done yaar! Yaad kar liya — ab jab bhi "${question}" bologe, main yahi jawab doonga.`;
}

function getConversationContext(messages = []) {
  let lastUser = "";
  let prevUser = "";
  let lastAssistant = "";
  for (let i = messages.length - 1; i >= 0; i -= 1) {
    const m = messages[i];
    if (!m) continue;
    if (m.role === "user") {
      if (!lastUser) lastUser = String(m.content || "").trim();
      else if (!prevUser) prevUser = String(m.content || "").trim();
    } else if (m.role === "assistant" && !lastAssistant) {
      lastAssistant = String(m.content || "").trim();
    }
    if (lastUser && prevUser && lastAssistant) break;
  }
  let userName = "";
  for (const m of messages) {
    if (m?.role !== "user") continue;
    const match = String(m.content || "").match(/\b(?:mera naam|my name is|i am|main)\s+([a-zA-Z]{2,20})\b/i);
    if (match && !/^(theek|fit|sad|happy|tired|bor|bore|yahan|idhar|acha|bura|ek)$/i.test(match[1])) {
      userName = match[1].charAt(0).toUpperCase() + match[1].slice(1).toLowerCase();
    }
  }
  return { lastUser, prevUser, lastAssistant, userName };
}

function extractMemoriesFromInstructions(instructions = "") {
  const lines = String(instructions).split(/\r?\n/);
  return lines.filter((line) => line.startsWith("- ") || line.startsWith("* ")).slice(0, 8);
}

function trySafeMath(text) {
  const pct = text.match(/(\d+(?:\.\d+)?)\s*(?:ka|of)\s*(\d+(?:\.\d+)?)\s*%/i);
  if (pct) {
    const base = Number(pct[1]);
    const rate = Number(pct[2]);
    const val = (base * rate) / 100;
    return { expression: `${base} * ${rate}%`, result: Number(val.toFixed(2)) };
  }
  const cleaned = text
    .replace(/^(what is|calculate|calc|solve|kitna hota hai|batao)\s+/i, "")
    .replace(/[?=]/g, "")
    .trim();
  if (!/^[0-9+\-*/().\s]{3,80}$/.test(cleaned) || !/[+\-*/]/.test(cleaned)) {
    return null;
  }
  try {
    const result = Function(`"use strict"; return (${cleaned});`)();
    if (typeof result === "number" && Number.isFinite(result)) {
      return { expression: cleaned, result };
    }
  } catch {
    return null;
  }
  return null;
}

function tryFitnessCalculator(norm) {
  const bmiMatch = norm.match(/\bbmi\b.*?(\d{2,3}(?:\.\d+)?)\s*(?:kg)?.*?(\d{3}(?:\.\d+)?)\s*(?:cm)?/i)
    || norm.match(/weight\s*(\d{2,3}(?:\.\d+)?)\s*(?:kg)?.*?(?:height|lambai)\s*(\d{3}(?:\.\d+)?)/i);
  if (bmiMatch) {
    const weight = Number(bmiMatch[1]);
    const heightM = Number(bmiMatch[2]) / 100;
    if (weight > 25 && weight < 300 && heightM > 1 && heightM < 2.5) {
      const bmi = weight / (heightM * heightM);
      const cat = bmi < 18.5 ? "Underweight" : bmi < 25 ? "Normal / Fit" : bmi < 30 ? "Overweight" : "Obese";
      return `Aapka BMI **${bmi.toFixed(1)}** banta hai (**${cat}**).\n\n- Daily Protein target: **${Math.round(weight * 1.6)}g – ${Math.round(weight * 2)}g**\n- Daily Paani: **${(weight * 0.035).toFixed(1)} Liters**`;
    }
  }
  const protMatch = norm.match(/(\d{2,3})\s*kg.*?\b(protein|paani|water|calories)\b/i);
  if (protMatch) {
    const w = Number(protMatch[1]);
    if (w > 25 && w < 300) {
      return `**${w} kg** body weight ke liye:\n- **Protein:** ${Math.round(w * 1.6)}g – ${Math.round(w * 2)}g daily\n- **Paani:** ${(w * 0.035).toFixed(1)} Liters daily\n- **Maintenance Calories:** ~${Math.round(w * 31)} kcal`;
    }
  }
  return null;
}

const INTENTS = [
  {
    id: "greeting_salam",
    phrases: ["assalam o alaikum", "assalamualaikum", "salam", "salam bhai", "aoa", "walaikum assalam"],
    replies: [
      "Walaikum Assalam bhai! Kaise ho? Sunao aaj kya chal raha hai?",
      "Walaikum Assalam yaar! Sab theek thaak? Batao aaj kya haal chaal hai?",
    ],
  },
  {
    id: "greeting_casual",
    phrases: ["hi", "hello", "hey", "hy", "hello bhai", "hi bro", "good morning", "good evening", "subah bakhair"],
    replies: [
      "Hello yaar! Kaise ho? Batao aaj kya scene hai?",
      "Hey bhai! Main yahin hoon, sunao aaj ka din kaisa ja raha hai?",
    ],
  },
  {
    id: "how_are_you",
    phrases: [
      "kaise ho", "kya haal hai", "haal chaal", "sab theek", "how are you",
      "kya kar rahe ho", "aaj kya kar rahe ho", "free ho", "kya chal raha hai", "sunao",
    ],
    replies: [
      "Main bilkul fit hoon yaar! Bas yahin baitha aapka intezar kar raha tha. Aap sunao, aaj din kaisa guzra?",
      "Alhamdulillah bilkul sahi! Aap batao, aaj kaam-waam kaisa chal raha hai?",
    ],
  },
  {
    id: "mood_bad",
    phrases: [
      "mood nahi sahi", "mood off hai", "mood kharab hai", "mood theek nahi",
      "udas hoon", "sad hoon", "dil udaas hai", "dil nahi lag raha",
      "acha feel nahi ho raha", "tension hai", "stress ho raha hai", "pareshan hoon",
      "demotivated hoon", "bura lag raha hai",
    ],
    replies: [
      "Arey yaar, kya hua? Koi baat pareshan kar rahi hai ya bas aise hi thakan si lag rahi hai? Agar dil halka karna ho to batao, main sun raha hoon.",
      "Sun kar bura laga bhai. Kabhi kabhi bina wajah bhi mood off ho jata hai — ek kaam karo, thoda paani piyo, 10 minute bahar hawa mein walk kar aao ya apna pasandida gaana suno. Agar baat share karni ho to bolo yaar.",
      "Tension mat lo bhai, har din ek jaisa nahi hota. Aaj khud par zyada pressure mat dalo, thoda relax karo — sab theek ho jayega InshaAllah.",
    ],
  },
  {
    id: "mood_good",
    phrases: [
      "mood acha hai", "bahut khush hoon", "maza aa gaya", "aaj din acha tha",
      "happy hoon", "feeling good",
    ],
    replies: [
      "Wah yaar, ye sun kar mujhe bhi khushi hui! Isi positive energy ko enjoy karo aaj!",
      "MashaAllah! Allah kare aapka mood hamesha aisa hi fresh aur happy rahe.",
    ],
  },
  {
    id: "tired_sleepy",
    phrases: [
      "thak gaya hoon", "bahut thakan hai", "neend aa rahi hai", "so jaon kya",
      "tired hoon", "kaam bohat tha aaj", "body toot rahi hai",
    ],
    replies: [
      "Aaj lagta hai kaafi mehnat kar li bhai! Thoda garam paani ya doodh pi kar aaram se so jao — kal fresh uthoge.",
      "Rest bhi utna hi zaroori hai jitna kaam ya gym. Aaj jaldi so jao yaar, body ko recovery do.",
    ],
  },
  {
    id: "chai_coffee",
    phrases: ["chai piyun", "coffee piyun", "chai ya coffee", "chai peete", "tea or coffee", "chai mood"],
    replies: [
      "Agar abhi kaam ya workout baaki hai to **black coffee** focus de degi, aur agar bas relax karna hai to ek kadak **garam chai** best hai yaar!",
      "Chai ka apna hi maza hai bhai! Bas gym diet par ho to cheeni kam rakhna, baaki enjoy karo.",
    ],
  },
  {
    id: "food_cravings",
    phrases: ["bhook lagi hai", "kya khaon", "aaj kya khana", "biryani", "burger", "cheat meal", "dinner idea", "lunch idea"],
    replies: [
      "Agar healthy rakhna hai to **chicken tikka + salad/roti** ya **ande + oats** best hain — aur agar aaj cheat meal ka mood hai to biryani/burger enjoy kar lo, kal gym mein burn kar denge!",
      "Yaar bhook lagi ho to high-protein kuch khao: grilled chicken, daal chawal with dahi, ya peanut butter toast. Waise dil kis cheez ka kar raha hai?",
    ],
  },
  {
    id: "bored_weekend",
    phrases: ["bor ho raha hoon", "bore ho raha", "kya karoon", "time pass", "weekend plan", "free baitha hoon"],
    replies: [
      "Bore ho rahe ho to 3 options hain: GymFlow ka **3D Runner / Chess** game khelo, 20 minute walk par nikal jao, ya kisi purane dost ko call kar lo!",
      "Free time mein ya to koi nayi skill (React/AI) par 30 minute laga lo ya thoda music sun kar chill karo. Waise aaj game khelne ka mood hai?",
    ],
  },
  {
    id: "coding_tech",
    phrases: ["coding", "programming", "developer", "website bana", "project", "react", "nodejs", "bug aa raha", "error aa raha"],
    replies: [
      "Coding mein patience hi sab kuch hai bhai! Ek ek step tod kar debug karo — aapne khud itna bada GymFlow SaaS live kar diya, baaki sab bhi ho jayega!",
      "Agar kisi feature ya bug par atke ho to chill karo, chai piyo aur fresh mind se dekho — har bug ka solution nikal hi aata hai.",
    ],
  },
  {
    id: "business_growth",
    phrases: ["gym business", "paisa kaise", "paise kamane", "clients kaise", "customers kaise", "marketing", "saas sell"],
    replies: [
      "GymFlow jaise SaaS ko sell karne ka best tareeqa yeh hai ke apne area ke **5–10 local gyms** ko free 14-day trial demo dikhao — jab owner dekhega ke attendance, QR check-in, POS aur vouchers ek jagah hain to wo khud subscribe karega!",
      "Business grow karne ke liye pehle **10 loyal customers** banao aur unki feedback par product polish karo. Consistency aur trust sab se badi marketing hai.",
    ],
  },
  {
    id: "overthinking_stress",
    phrases: ["overthinking", "dimag kharab", "samajh nahi aa raha", "kya hoga future", "dar lag raha", "anxiety"],
    replies: [
      "Gehri saans lo bhai. Jo cheezein control mein nahi hain unka bojh abhi mat uthao — sirf aaj ka **ek chhota step** decide karo aur uspe focus karo.",
      "Overthinking tab hoti hai jab hum ek saath 10 cheezein sochte hain. Ek kagaz par likho ke aaj sirf 1 kaam kya karna hai, dimag foran halka ho jayega.",
    ],
  },
  {
    id: "weather_rain",
    phrases: ["barish ho rahi", "mausam acha hai", "garmi bohat hai", "sardi bohat hai"],
    replies: [
      "Wah yaar, aise mausam mein chai/pakore ya ek sukoon bhari walk ka maza hi alag hota hai! Enjoy karo.",
      "Mausam ka asar mood par zaroor padta hai — paani zyada piyo aur apna khayal rakho!",
    ],
  },
  {
    id: "compliment_banter",
    phrases: ["tum smart ho", "ache ho", "love you", "shabash", "good job", "kamaal kar diya", "wah bhai"],
    replies: [
      "Shukriya bhai! Yeh sab aapki mehnat aur vibe ki wajah se hai. Batao aur kya help karoon?",
      "Haha shukriya yaar! Hum dono mil kar aur bhi kamaal karenge.",
    ],
  },
  {
    id: "joke_fun",
    phrases: ["joke sunao", "lateefa", "hasao", "mazak", "funny kuch"],
    replies: [
      "Ek banda gym gaya aur trainer se bola: 'Sir kaunsi machine se jaldi body banegi?' Trainer bola: 'ATM machine se — fees jama karao, roz aao!' 😄",
      "Developer gym mein dumbbell utha kar bola: 'Error 404: Biceps not found — please retry after 3 sets!' 💪",
    ],
  },
  {
    id: "gratitude_dua",
    phrases: ["alhamdulillah", "inshallah", "mashallah", "dua karna", "allah khair kare"],
    replies: [
      "Ameen yaar! Allah aapko sehat, kamyabi aur sukoon ata farmaye.",
      "Alhamdulillah! Mehnat aur dua dono saath hon to har mushkil asaan ho jati hai.",
    ],
  },
  {
    id: "hungry_chai",
    phrases: [
      "bhook lagi hai", "kuch khane ko dil kar raha hai", "chai piyoge", "chai peene chalein",
      "kya khaon aaj", "khana khaya",
    ],
    replies: [
      "Haha mera bas chale to abhi garma-garam chai aur parathe mangwa doon! Waise agar light aur healthy chahiye to eggs, fruit ya grilled sandwich best rahega.",
      "Bhook lagi hai to der kis baat ki! Kuch acha aur healthy khao — bas zyada oily/junk se bachna agar fitness goal chal raha hai to.",
    ],
  },
  {
    id: "angry_frustrated",
    phrases: [
      "gussa aa raha hai", "dimagh kharab ho gaya", "irritate ho raha hoon", "frustrated hoon",
    ],
    replies: [
      "Yaar jab gussa aaye to 10 second ruk kar gehra saans lo aur us jagah se thoda hat jao. Gusse mein koi faisla mat lena, thodi der mein dimagh khud thanda ho jata hai.",
    ],
  },
  {
    id: "gym_skip",
    phrases: [
      "aaj gym jaane ka dil nahi", "workout karne ka mood nahi", "gym miss kar doon",
    ],
    replies: [
      "Dekho yaar, agar sirf susti hai to 10 minute ke liye gym chale jao — wahan ja kar mood khud ban jata hai. Aur agar sach mein body thaki hui hai to ek rest day le lo, koi gunah nahi!",
    ],
  },
  {
    id: "bored_joke",
    phrases: [
      "bore ho raha hoon", "boring lag raha hai", "koi joke sunao", "hansa do",
      "koi mazak sunao", "time pass", "kuch sunao",
    ],
    replies: [
      "Arey bore kyun ho rahe ho! Ek suno: Ek banda gym ke pehle din trainer se bola 'Bhai 1 mahine mein body ban jayegi?' Trainer bola 'Haan, agar camera ka filter acha ho!' 😄",
      "Boriyat door karne ka best tareeqa: ya to 15 push-ups lagao ya mujhse koi sawal pooch lo — ya phir chalo gym ke stats check karte hain!",
    ],
  },
  {
    id: "weather_talk",
    phrases: [
      "barish ho rahi hai", "mausam acha hai", "garmi bohat hai", "sardi lag rahi hai",
    ],
    replies: [
      "Wah, mausam ka maza lo yaar! Aise mausam mein garma-garam chai ya coffee ke sath thoda relax karna best rehta hai.",
    ],
  },
  {
    id: "identity",
    phrases: [
      "tum kaun ho", "aap kaun ho", "tumhara naam kya hai", "who are you",
      "kisne banaya tumhe", "kya kar sakte ho",
    ],
    replies: [
      "Main **GymFlow AI** hoon yaar — aapka apna local dost aur gym assistant! Daily baatein, fitness/confidence tips aur aapke gym ke live stats sab dekh leta hoon — aur jo mujhe nahi pata hota, wo seedha bol deta hoon ke nahi pata!",
    ],
  },
  {
    id: "praise_love",
    phrases: [
      "zabardast", "kamaal kar diya", "bahut ache", "good job", "nice", "awesome",
      "bhai ho tum", "love you", "you are smart", "maza aa gaya", "perfect", "sahi hai",
    ],
    replies: [
      "Shukriya bhai! Bas aapki support hai. Batao ab aur kya baat karein?",
      "Haha shukriya yaar! Dil khush kar diya.",
    ],
  },
  {
    id: "thanks",
    phrases: ["thanks", "thank you", "shukriya", "jazakallah", "meherbani"],
    replies: [
      "Koi baat nahi bhai, hamesha hazir hoon!",
      "Arey ismein shukriya kaisa yaar!",
    ],
  },
  {
    id: "bye",
    phrases: ["bye", "allah hafiz", "khuda hafiz", "goodbye", "good night", "shab bakhair", "chalta hoon"],
    replies: [
      "Allah Hafiz bhai! Apna khayal rakhna, milte hain phir!",
      "Khuda Hafiz yaar! Take care!",
    ],
  },
  {
    id: "confidence",
    phrases: [
      "confidence kaise build karo", "confidence kaise badhaye", "dar lagta hai baat karne mein",
      "hesitation kaise door karein", "self confidence", "confident kaise bane",
    ],
    replies: [
      "Confidence practice aur chhoti jeet se aata hai bhai:\n1. Roz ek chhota target poora karo — self-trust yahin se banta hai.\n2. Apni fitness aur posture par dhyan do.\n3. Logon se aankh mila kar aur thoda dheere-saaf baat karo.\n4. Apna comparison doosron se nahi, apne kal ke version se karo.",
    ],
  },
  {
    id: "muscle_gain",
    phrases: [
      "muscle kaise build karo", "body kaise banaye", "muscle gain", "biceps kaise badhaye",
      "chest workout", "gym beginner guide", "weight gain", "bulking",
    ],
    replies: [
      "Muscle banane ka asli formula simple hai bhai:\n1. **Progressive Overload:** Har hafte thoda weight ya 1–2 reps badhao.\n2. **Compound Lifts:** Bench press, squats, deadlift, pull-ups aur rows miss mat karo.\n3. **Protein:** Rozana ~1.6g–2g protein per kg body weight lo (eggs, chicken, daal, milk).\n4. **Neend:** 7–8 ghante ki neend zaroori hai.",
    ],
  },
  {
    id: "fat_loss",
    phrases: [
      "wazan kaise kam karein", "weight loss", "fat loss", "pait kaise kam karein",
      "belly fat", "charbi kaise kam ho", "patla hona hai",
    ],
    replies: [
      "Fat loss ke liye 4 cheezein pakki kar lo:\n1. Meetha aur cold drinks band karo.\n2. Calorie deficit rakho lekin protein zyada rakho.\n3. Roz 8,000+ steps aur weight training karo.\n4. Consistency rakho — 8–12 hafte mein zabardast farq dikhega!",
    ],
  },
  {
    id: "diet_meal",
    phrases: [
      "khana kya khaon", "diet plan", "nashta kya karoon", "lunch dinner ideas",
      "healthy food", "protein kisme hota hai",
    ],
    replies: [
      "Healthy daily diet ye rakh sakte ho:\n- **Nashta:** 3–4 eggs + brown bread/oats + 1 kela.\n- **Dopehar:** Chicken/daal + roti/chawal + salad + dahi.\n- **Raat:** Grilled chicken/fish/paneer ya halka saalan.",
    ],
  },
  {
    id: "motivation_focus",
    phrases: [
      "susti kaise door karein", "laziness", "motivation chahiye", "discipline kaise laye",
      "focus nahi ho raha", "kaam karne ka dil nahi karta",
    ],
    replies: [
      "Susti todne ka best tareeqa hai **5-Minute Rule** — khud se kaho sirf 5 minute start karna hai. Start karte hi momentum khud ban jata hai!",
    ],
  },
];

async function queryGymStats(organizationId, norm) {
  if (!organizationId) return null;

  const wantsMembers = /\b(member|members|customer|customers|kitne member|active member|naya member|memberships)\b/.test(norm);
  const wantsAttendance = /\b(attendance|check.?in|checked.?in|hazri|aaj kitne aaye|kitne log aaye|andar hai)\b/.test(norm);
  const wantsPlans = /\b(plan|plans|package|packages|membership plan|price|fees|fee|rate)\b/.test(norm);
  const wantsSubscriptions = /\b(subscription|subscriptions|renew|renewal|expired|expiring)\b/.test(norm);
  const wantsRevenue = /\b(revenue|income|earning|payment|payments|paid|outstanding|udhaar|dues|balance|admission|admissions|kamai)\b/.test(norm);
  const wantsStaff = /\b(staff|employee|employees|trainer|trainers|department|departments|hr)\b/.test(norm);
  const wantsSummary = /\b(summary|overview|report|dashboard|stats|status|hisab|gym ka haal)\b/.test(norm);

  if (!wantsMembers && !wantsAttendance && !wantsPlans && !wantsSubscriptions && !wantsRevenue && !wantsStaff && !wantsSummary) {
    return null;
  }

  const sections = [];

  if (wantsMembers || wantsSummary) {
    const { rows } = await pool.query(
      `SELECT COUNT(*) AS total,
        SUM(CASE WHEN status = 'active' THEN 1 ELSE 0 END) AS active_count,
        SUM(CASE WHEN status = 'inactive' THEN 1 ELSE 0 END) AS inactive_count
       FROM gym_members WHERE organization_id = ? AND status <> 'archived'`,
      [organizationId]
    );
    const m = rows[0] || {};
    sections.push(`**Members:** Total ${Number(m.total || 0)} (Active: ${Number(m.active_count || 0)}, Inactive: ${Number(m.inactive_count || 0)})`);
  }

  if (wantsAttendance || wantsSummary) {
    const { rows } = await pool.query(
      `SELECT COUNT(*) AS today_checkins,
        SUM(CASE WHEN checked_out_at IS NULL THEN 1 ELSE 0 END) AS currently_in
       FROM attendance_check_ins WHERE organization_id = ? AND business_date = UTC_DATE()`,
      [organizationId]
    );
    const a = rows[0] || {};
    sections.push(`**Today's Attendance:** ${Number(a.today_checkins || 0)} check-ins (Currently inside: ${Number(a.currently_in || 0)})`);
  }

  if (wantsPlans) {
    const { rows } = await pool.query(
      `SELECT name, price_amount, currency_code, duration_days
       FROM membership_plans WHERE organization_id = ? AND status = 'active'
       ORDER BY price_amount ASC LIMIT 8`,
      [organizationId]
    );
    if (rows.length) {
      sections.push(`**Active Plans:**\n${rows.map((p) => `- ${p.name}: ${p.currency_code} ${p.price_amount} (${p.duration_days} days)`).join("\n")}`);
    } else {
      sections.push("**Active Plans:** Abhi koi active plan nahi hai.");
    }
  }

  if (wantsSubscriptions || wantsSummary) {
    const { rows } = await pool.query(
      `SELECT
        SUM(CASE WHEN cancelled_at IS NULL AND start_on <= UTC_DATE() AND end_on >= UTC_DATE() THEN 1 ELSE 0 END) AS active_subs,
        SUM(CASE WHEN cancelled_at IS NULL AND end_on < UTC_DATE() THEN 1 ELSE 0 END) AS expired_subs
       FROM member_subscriptions WHERE organization_id = ?`,
      [organizationId]
    );
    const s = rows[0] || {};
    sections.push(`**Subscriptions:** Active: ${Number(s.active_subs || 0)}, Expired: ${Number(s.expired_subs || 0)}`);
  }

  if (wantsRevenue || wantsSummary) {
    const { rows } = await pool.query(
      `SELECT COUNT(*) AS total_admissions,
        COALESCE(SUM(net_amount), 0) AS total_billed,
        COALESCE(SUM(paid_amount), 0) AS total_paid
       FROM admissions WHERE organization_id = ? AND status = 'active'`,
      [organizationId]
    );
    const r = rows[0] || {};
    const outstanding = Number(r.total_billed || 0) - Number(r.total_paid || 0);
    sections.push(`**Admissions & Billing:** ${Number(r.total_admissions || 0)} active | Billed: ${Number(r.total_billed || 0).toLocaleString()} | Paid: ${Number(r.total_paid || 0).toLocaleString()} | Outstanding: ${outstanding.toLocaleString()}`);
  }

  if (wantsStaff || wantsSummary) {
    const { rows } = await pool.query(
      `SELECT
        (SELECT COUNT(*) FROM employee_profiles WHERE organization_id = ? AND status = 'active') AS employees,
        (SELECT COUNT(*) FROM hr_departments WHERE organization_id = ? AND status = 'active') AS departments`,
      [organizationId, organizationId]
    );
    const st = rows[0] || {};
    sections.push(`**Staff & HR:** ${Number(st.employees || 0)} active employees across ${Number(st.departments || 0)} departments`);
  }

  return sections.length ? `Yeh raha aapke **GymFlow** ka live data:\n\n${sections.join("\n\n")}` : null;
}

function matchTrainedIntent(raw, norm, ctx, instructions) {
  // 0. Name introduction
  if (/\b(mera naam|my name is)\b/i.test(raw) && ctx.userName) {
    return `Khushi hui mil kar **${ctx.userName}** bhai! Main aapka naam yaad rakhunga. Batao aaj kya baat karni hai?`;
  }

  // 1. Date / Time
  if (/\b(date|tarikh|tareekh|kaun sa din|day is it|time|waqt|baje)\b/.test(norm) || /\b(aaj kya din|aaj kya tarikh|aaj kya date|today date)\b/.test(norm)) {
    const now = new Date();
    const dateStr = now.toLocaleDateString("en-PK", { weekday: "long", year: "numeric", month: "long", day: "numeric" });
    const timeStr = now.toLocaleTimeString("en-PK", { hour: "2-digit", minute: "2-digit", hour12: true });
    return `Aaj **${dateStr}** hai aur abhi time **${timeStr}** ho raha hai.`;
  }

  // 2. Fitness & Nutrition Calculator (BMI / Protein / Water)
  const fitCalc = tryFitnessCalculator(norm);
  if (fitCalc) return fitCalc;

  // 3. Safe Math & Percentages
  const math = trySafeMath(raw);
  if (math) return `Iska hisab banta hai: \`${math.expression}\` = **${math.result}**`;

  // 3. Memory recall
  if (/\b(memory|memories|yaad|remember|mere baare|about me)\b/.test(norm)) {
    const memories = extractMemoriesFromInstructions(instructions);
    return memories.length
      ? `Mujhe aapke baare mein ye baatein yaad hain:\n\n${memories.join("\n")}`
      : "Abhi koi personal memory saved nahi hai.";
  }

  // 3.5 Dictionary meaning lookup before fuzzy intents
  const dictReply = lookupMeaning(norm);
  if (dictReply) return dictReply;

  // 4. Quick feeling / emotion detector for natural human empathy
  if (/\b(mood)\b/.test(norm) && /\b(nahi|kharab|off|bura|sad|down|set nahi)\b/.test(norm)) {
    const moodIntent = INTENTS.find((i) => i.id === "mood_bad");
    return pickRandom(moodIntent.replies);
  }

  const inputTokens = tokenize(norm);

  // 5. Custom user-trained Q&A
  const customEntries = loadCustomTraining();
  let bestCustom = { score: 0, answer: null };
  for (const item of customEntries) {
    if (norm === item.normQuestion) return item.answer;
    const score = scorePhraseSimilarity(inputTokens, item.normQuestion);
    if (score > bestCustom.score) bestCustom = { score, answer: item.answer };
  }
  if (bestCustom.score >= 0.45 && bestCustom.answer) {
    return bestCustom.answer;
  }

  // 6. Built-in fuzzy NLP intent scoring
  let bestIntent = { score: 0, intent: null };
  for (const intent of INTENTS) {
    for (const phrase of intent.phrases) {
      const normPhrase = normalizeText(phrase);
      if (norm === normPhrase) return pickRandom(intent.replies);
      const score = scorePhraseSimilarity(inputTokens, normPhrase);
      if (score > bestIntent.score) {
        bestIntent = { score, intent };
      }
    }
  }
  if (bestIntent.score >= 0.58 && bestIntent.intent) {
    return pickRandom(bestIntent.intent.replies);
  }

  // 6.5 Compositional Roman Urdu + English Vocabulary Brain
  const semantic = composeSemanticReply(norm, ctx.userName);
  if (semantic) return semantic;

  // 7. Conversational follow-ups
  if (/^(aur|aur batao|detail|explain|example|kyun|kaise|acha phir|phir|haan|ji|bilkul|sahi|ok|okay)\b/.test(norm) && ctx.lastAssistant) {
    const prefix = ctx.userName ? `${ctx.userName} bhai, ` : "";
    return pickRandom([
      `${prefix}bilkul! Aage sunao — aapka kya khayal hai is baare mein?`,
      `${prefix}ji main sun raha hoon, kisi specific topic (gym, business, diet ya daily life) par baat karni ho to batao!`,
    ]);
  }

  return null;
}

function isFactualLookup(norm) {
  return /\b(kya hai|kaun|kab|kahan|kidhar|kitne|kitna|price|capital|president|weather|history|meaning|matlab|define|formula)\b/.test(norm);
}

async function buildBrainReply({ messages, instructions, organizationId }) {
  const ctx = getConversationContext(messages);
  const raw = ctx.lastUser;
  const norm = normalizeText(raw);

  const learned = tryLearnCommand(raw);
  if (learned) return learned;

  const gymReply = await queryGymStats(organizationId, norm);
  const intentReply = matchTrainedIntent(raw, norm, ctx, instructions);

  if (gymReply && intentReply) return `${intentReply}\n\n---\n\n${gymReply}`;
  if (gymReply) return gymReply;
  if (intentReply) return intentReply;

  const nameTag = ctx.userName ? `${ctx.userName} ` : "";
  if (isFactualLookup(norm)) {
    return pickRandom([
      `Nahi ${nameTag}yaar, iski exact detail mujhe nahi pata — kuch aur baat karo!`,
      `Sach bataoon to ${nameTag}bhai iska pakka jawab mujhe nahi pata. Chalo koi aur baat karte hain!`,
    ]);
  }

  return pickRandom([
    `Sahi baat hai ${nameTag}yaar! Waise aaj ka din kaisa guzar raha hai — kaam, gym ya bas chill?`,
    `Samajh gaya ${nameTag}bhai! Aur sunao, is ke ilawa aaj kya scene chal raha hai?`,
    `Interesting baat kahi aapne ${nameTag}yaar! Agar fitness, business ya daily routine par baat karni ho to batao.`,
  ]);
}

function createLocalProvider() {
  return {
    isSupportedModel,
    async generateReply({ messages, instructions, model, organizationId }) {
      const content = await buildBrainReply({ messages, instructions, organizationId });
      return {
        content,
        providerResponseId: null,
        model: model || LOCAL_MODELS[0],
        usage: { inputTokens: null, outputTokens: null, totalTokens: null },
        citations: [],
        webSearchUsed: false,
      };
    },
    async *streamReply({ messages, instructions, model, signal, organizationId }) {
      if (signal?.aborted) throw aborted();
      const content = await buildBrainReply({ messages, instructions, organizationId });
      const chunks = content.match(/\S+\s*/g) || [content];
      for (const delta of chunks) {
        if (signal?.aborted) throw aborted();
        yield { type: "delta", delta };
      }
      yield {
        type: "completed",
        providerResponseId: null,
        model: model || LOCAL_MODELS[0],
        usage: { inputTokens: null, outputTokens: null, totalTokens: null },
        citations: [],
        webSearchUsed: false,
      };
    },
    async createAgentResponse({ messages, instructions, model, organizationId }) {
      const content = await buildBrainReply({ messages, instructions, organizationId });
      return {
        content,
        calls: [],
        output: [],
        providerResponseId: null,
        model: model || LOCAL_MODELS[0],
        usage: { inputTokens: null, outputTokens: null, totalTokens: null },
        citations: [],
        webSearchUsed: false,
      };
    },
  };
}

module.exports = { createLocalProvider, LOCAL_MODELS, isSupportedModel };
