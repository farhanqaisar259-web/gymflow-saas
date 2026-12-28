// Semantic Roman Urdu + English Vocabulary & Compositional Meaning Engine

const CONCEPT_LEXICON = {
  GREET: ["assalam", "salam", "hello", "hi", "hey", "morning", "evening", "night", "khushamdeed"],
  SELF: ["main", "mujhe", "mera", "meri", "mere", "hum", "khud", "apna", "me", "my", "myself"],
  YOU: ["tum", "aap", "tumhara", "aapka", "tere", "tu", "you", "your"],
  NEGATION: ["nahi", "na", "mat", "bina", "without", "never", "not", "no", "cant", "nope"],
  INTENSE: ["bohat", "bahut", "zyada", "kaafi", "bilkul", "extremely", "very", "too", "super"],
  GOOD: ["acha", "achha", "behtareen", "mast", "zabardast", "kamaal", "fit", "khush", "happy", "great", "good", "nice", "best", "awesome", "cool", "love", "pyar", "pasand"],
  BAD: ["bura", "kharab", "bekar", "bakwas", "mushkil", "ghalat", "sad", "udas", "udaas", "bad", "worst", "hate", "nafrat", "tension", "pareshan", "stress", "dard", "pain", "larai", "jhagra", "fight"],
  HEALTH_PAIN: ["sar", "sir", "headache", "bukhar", "fever", "zukam", "khansi", "pet", "kamar", "back", "body", "sehat", "health", "bimar", "sick", "doctor", "dawai", "medicine", "chot", "injury"],
  SLEEP_REST: ["neend", "sona", "so", "uthna", "subah", "raat", "thakan", "thak", "tired", "sleep", "rest", "aaram", "susti", "lazy"],
  FOOD_DRINK: ["khana", "khao", "bhook", "bhuk", "roti", "chawal", "biryani", "chai", "coffee", "paani", "doodh", "breakfast", "lunch", "dinner", "nashta", "meetha", "fruit", "protein", "eggs", "chicken"],
  GYM_FITNESS: ["gym", "workout", "exercise", "muscle", "biceps", "chest", "legs", "abs", "cardio", "weight", "fat", "lose", "gain", "bulk", "cut", "dumbbell", "barbell", "squat", "bench", "deadlift", "running", "walk"],
  WORK_CAREER: ["kaam", "office", "job", "naukri", "business", "karobar", "client", "boss", "salary", "paise", "money", "kamai", "study", "parhai", "exam", "paper", "college", "university", "coding", "code", "project"],
  SOCIAL_FAMILY: ["dost", "yaar", "friend", "bhai", "behen", "ammi", "abbu", "ghar", "family", "shadi", "rishta", "log", "duniya", "mohabbat", "pyar"],
  MIND_EMOTION: ["soch", "dimag", "dil", "mood", "gussa", "angry", "dar", "fear", "overthinking", "confidence", "himmat", "hosla", "umeed", "hope", "bored", "bor"],
  TIME_PLAN: ["aaj", "kal", "parso", "abhi", "plan", "future", "zindagi", "life", "waqt", "time", "weekend", "din", "raat"],
  TECH_ENTERTAIN: ["phone", "mobile", "laptop", "internet", "wifi", "game", "movie", "drama", "gaana", "music", "video", "youtube", "instagram", "whatsapp"],
  WEATHER_NATURE: ["barish", "dhoop", "garmi", "sardi", "hawa", "mausam", "weather", "rain", "cold", "hot", "chand", "asman"],
  QUESTION: ["kya", "kyun", "kaise", "kab", "kahan", "kidhar", "kaun", "kitna", "kitne", "what", "why", "how", "when", "where", "who"],
};

const BILINGUAL_DICT = {
  // Roman Urdu <-> English everyday dictionary
  himmat: "courage / determination",
  hosla: "encouragement / morale",
  umeed: "hope",
  sukoon: "peace / relief",
  mehnat: "hard work",
  kamyabi: "success",
  pareshani: "worry / trouble",
  thakan: "fatigue / tiredness",
  neend: "sleep",
  bhook: "hunger",
  pyaas: "thirst",
  sehat: "health",
  taqat: "strength",
  wazan: "weight",
  dard: "pain",
  khushi: "happiness",
  gham: "sorrow",
  gussa: "anger",
  dosti: "friendship",
  waqt: "time",
  zindagi: "life",
  subah: "morning",
  shaam: "evening",
  raat: "night",
  barish: "rain",
  mausam: "weather",
  paise: "money",
  karobar: "business",
  naukri: "job",
  parhai: "study",
  safar: "journey / travel",
  duaa: "prayer",
  shukriya: "thank you",
  maafi: "sorry / forgiveness",
  consistency: "rozana lagatar mehnat (baqaedgi)",
  discipline: "nazm-o-zabt / roz ka rule follow karna",
  motivation: "jazba / kaam karne ki lagan",
  protein: "gosht/ande/daal mein paaya jane wala nutrient jo muscle banata hai",
  hydration: "jism mein paani ki sahi miqdar rakhna",
  recovery: "workout ke baad body ko aaram aur repair dena",
  overthinking: "ek hi baat ko baar baar had se zyada sochna",
};

const WORD_TO_CONCEPTS = new Map();
for (const [concept, words] of Object.entries(CONCEPT_LEXICON)) {
  for (const w of words) {
    if (!WORD_TO_CONCEPTS.has(w)) WORD_TO_CONCEPTS.set(w, []);
    WORD_TO_CONCEPTS.get(w).push(concept);
  }
}

function lookupMeaning(norm) {
  const m = norm.match(/\b(?:meaning of|matlab|kya matlab|english mein|urdu mein)\s+([a-z]{2,24})\b/i)
    || norm.match(/\b([a-z]{2,24})\s+(?:ka matlab|meaning)\b/i);
  if (!m) return null;
  const word = m[1].toLowerCase();
  if (BILINGUAL_DICT[word]) {
    return `**"${word}"** ka matlab hai: **${BILINGUAL_DICT[word]}**.`;
  }
  return null;
}

function analyzeConcepts(norm) {
  const words = norm.split(/\s+/).filter(Boolean);
  const concepts = new Set();
  for (const w of words) {
    const list = WORD_TO_CONCEPTS.get(w);
    if (list) list.forEach((c) => concepts.add(c));
  }
  return concepts;
}

function composeSemanticReply(norm, userName = "") {
  const meaning = lookupMeaning(norm);
  if (meaning) return meaning;

  const c = analyzeConcepts(norm);
  if (!c.size) return null;

  const name = userName ? `${userName} ` : "";
  const hasNeg = c.has("NEGATION");
  const hasBad = c.has("BAD");
  const hasGood = c.has("GOOD");
  const hasQ = c.has("QUESTION");

  // 1. Health / Pain combinations
  if (c.has("HEALTH_PAIN")) {
    if (c.has("GYM_FITNESS")) {
      return `Agar gym ke baad body ya kamar mein dard hai ${name}bhai, to aaj heavy workout mat karo — light stretching, paani aur proper rest lo. Agar sharp pain ho to doctor ko zaroor dikhao.`;
    }
    return `Allah sehat de ${name}yaar! Thoda aaram karo, garam paani/chai piyo aur screen se thodi der door raho. Agar tabiyat zyada kharab lag rahi hai to doctor se check karwana behtar hai.`;
  }

  // 2. Sleep / Rest + Work / Time
  if (c.has("SLEEP_REST")) {
    if (hasNeg) {
      return `Neend nahi aa rahi ${name}bhai? Phone side par rakho, lights dim karo, aur 5 minute gehri saans lo — dimag relax hote hi neend aa jayegi.`;
    }
    return `Thakan ho to aaram zaroor karo ${name}yaar — 7 se 8 ghante ki neend body aur dimag dono ko fresh kar deti hai.`;
  }

  // 3. Work / Career / Money + Bad/Stress vs Good
  if (c.has("WORK_CAREER")) {
    if (hasBad || hasNeg) {
      return `Kaam aur career ka pressure samajh sakta hoon ${name}bhai. Sab kuch ek din mein solve nahi hota — aaj ka sirf ek zaroori kaam khatam karo, baaqi kal par chhodo.`;
    }
    if (hasGood) {
      return `Zabardast ${name}yaar! Isi mehnat aur consistency ke saath lage raho, InshaAllah kaam aur business dono grow karenge.`;
    }
    if (hasQ) {
      return `Kaam ya business mein growth ke liye consistency aur daily skill improve karna sab se zaroori hai ${name}bhai — batao kis cheez par focus kar rahe ho aaj kal?`;
    }
  }

  // 4. Social / Family / Friends + Emotion
  if (c.has("SOCIAL_FAMILY")) {
    if (hasBad || hasNeg) {
      return `Rishton aur doston mein kabhi kabhi misunderstandings ho jati hain ${name}yaar. Thande dimag se baat karne se aksar masle hal ho jate hain — dil par mat lo.`;
    }
    return `Ghar wale aur ache dost zindagi ki sab se badi nemat hain ${name}bhai — unke saath waqt zaroor guzara karo!`;
  }

  // 5. Food / Drink + Fitness or General
  if (c.has("FOOD_DRINK")) {
    if (c.has("GYM_FITNESS")) {
      return `Fitness ke hisab se clean protein (ande, chicken, daal, dahi) aur paani best hain ${name}yaar — kabhi kabhi cheat meal bhi chal jata hai!`;
    }
    return `Bhook lagi ho to kuch fresh aur ghar ka khana khao ${name}bhai — saath ek cup chai ya paani zaroor piyo!`;
  }

  // 6. Mind / Emotion + Bad or Good
  if (c.has("MIND_EMOTION")) {
    if (hasBad || hasNeg) {
      return `Dil chhota mat karo ${name}yaar — har mushkil waqt guzar jata hai. Agar baat share karni ho to khul kar likho, main sun raha hoon.`;
    }
    if (hasGood) {
      return `Wah ${name}bhai, yeh positive mindset hi insan ko aage le kar jata hai!`;
    }
  }

  // 7. Tech / Entertainment / Weather / Plan
  if (c.has("TECH_ENTERTAIN")) {
    return `Thoda entertainment aur tech explore karna bhi acha hai ${name}yaar — bas neend aur workout ka time mat miss karna!`;
  }
  if (c.has("WEATHER_NATURE")) {
    return `Mausam ka maza lo ${name}bhai! Aise waqt mein ek walk ya garam chai dono kamaal lagti hain.`;
  }
  if (c.has("TIME_PLAN") && (hasQ || c.has("SELF"))) {
    return `Aaj ka simple rule rakho ${name}bhai: 1 kaam ka goal, 1 workout/walk, aur raat ko waqt par neend — din khud set ho jayega!`;
  }

  return null;
}

module.exports = { composeSemanticReply, lookupMeaning };
