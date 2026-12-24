'use strict';
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const { parse } = require('csv-parse/sync');
function missing(filename, filePath) {
  console.warn(`⚠️ Warning: Could not find ${filename} at ${filePath}`);
  return [];
}
function readFile(dataDir, filename, options) {
  const filePath = path.join(dataDir, filename);
  if (!fs.existsSync(filePath)) return missing(filename, filePath);
  return parse(fs.readFileSync(filePath, 'utf8'), options);
}
function readCSV(filename, dataDir) {
  return readFile(dataDir, filename, {
    columns: true, skip_empty_lines: true, trim: true, delimiter: ',',
  });
}
function readTSV(filename, dataDir) {
  return readFile(dataDir, filename, {
    columns: true, skip_empty_lines: true, trim: true, delimiter: '\t', quote: null,
  });
}
function buildTheoDataFromCSVs(dataDir) {
  console.log("Loading raw CSVs...");
  const rawQuestions = readCSV('TheoCompass (v2.0) - QUESTION_MASTER.csv', dataDir);
  const rawDimensions = readCSV('TheoCompass (v2.0) - Hidden Dimensions.csv', dataDir);
  const rawAnswerScoring = readCSV('TheoCompass (v2.0) - Unified Answer Scoring Matrix.csv', dataDir);
  const rawDoctrines = readTSV('TheoCompass (v2.0) - Denominations & Doctrines_EXPORT.tsv', dataDir);
  const rawSequences = readCSV('TheoCompass (v2.0) - QUIZ_SEQUENCE.csv', dataDir);
  const rawFamilies = readCSV('TheoCompass (v2.0) - FAMILIES.csv', dataDir);
  const questionsMap = {};
  const denominationsMap = {};
  const theoData = {
    hiddenDimensions: {},
    answerKey: {},
    quizSequences: { quick: [], standard: [], deep: [] },
    families: rawFamilies
  };
  rawQuestions.forEach(q => { questionsMap[q.Question_ID] = q; });
  rawDoctrines.forEach(row => {
    const denomId = row.Denomination_ID || row.Name;
    if (!denominationsMap[denomId]) {
      denominationsMap[denomId] = {
        Denomination_ID: denomId,
        Denomination_Name: row.Denomination_Name || row.Name,
        Denomination_Family: row.Denomination_Family,
        Founded_Year: row.Founded_Year,
        Region_Origin: row.Region_Origin,
        Description: row.Description,
        doctrines: {}
      };
    }
  });
  const dimMap = {
    Theol_Cons_Lib: 'Theol_Cons_Lib', Social_Cons_Lib: 'Social_Cons_Lib',
    Counter_Pro_Modernity: 'Counter_Pro_Modern', Supernatural_Natural: 'Super_Nat',
    Cultural_Sep_Eng: 'Cult_Sep_Eng', Clerical_Egal: 'Cleric_Egal',
    Divine_Human_Agency: 'Div_Hum_Agency', Communal_Individual: 'Commun_Indiv',
    Liturgical_Spontaneous: 'Liturg_Spont', Sacramental_Functional: 'Sacram_Funct',
    Literal_Critical: 'Literal_Crit', Intellectual_Experiential: 'Intellect_Exper',
  };
  rawDimensions.forEach(row => {
    const qid = row.Question_ID;
    theoData.hiddenDimensions[qid] = {};
    for (const [csvKey, value] of Object.entries(row)) {
      if (dimMap[csvKey]) {
        theoData.hiddenDimensions[qid][dimMap[csvKey]] = Number(value) || 0;
      }
    }
  });
  rawAnswerScoring.forEach(row => {
    const qid = row.Question_ID;
    const answerText = row.Answer ? row.Answer.trim() : null;
    if (!answerText) return;
    if (!theoData.answerKey[qid]) theoData.answerKey[qid] = {};
    if (!theoData.answerKey[qid][answerText]) theoData.answerKey[qid][answerText] = {};
    for (const [key, value] of Object.entries(row)) {
      if (!['Question_ID', 'Answer_ID', 'Answer_Letter', 'Answer'].includes(key)) {
         const num = Number(value);
         theoData.answerKey[qid][answerText][key] = isNaN(num) ? null : num;
      }
    }
  });
  const certMap = { "Certain": 3, "Pretty Sure": 2, "Leaning": 1, "Not Sure": 0 };
  const tolMap = { "Salvation issue": 0, "Opposed": 1, "Discerning": 2, "Charitable": 3, "Extremely Accepting": 4 };
  rawDoctrines.forEach(row => {
    const denomId = row.Denomination_ID;
    if (!denomId) return;
    rawQuestions.forEach(q => {
      const qid = q.Question_ID;
      const ansString = row[`${qid}_Answer`];
      const cStr = row[`${qid}_Certainty`];
      const tStr = row[`${qid}_Tolerance`];
      if ((ansString === undefined || ansString === null || String(ansString).trim() === '') &&
          String(cStr ?? '').trim() !== '' && String(tStr ?? '').trim() !== '') {
        const c = String(cStr).trim();
        const t = String(tStr).trim();
        const posture = c === 'Not Sure' && t === 'Discerning' ? 'apathetic'
          : c === 'Certain' && t === 'Opposed' ? 'hostile'
          : null;
        if (posture === null) {
          console.warn(`build:precomputed: skipping ${denomId} ${qid}: blank answer carries labels ${JSON.stringify(c)} + ${JSON.stringify(t)} that are not a canonical silence pair`);
          return;
        }
        denominationsMap[denomId].doctrines[qid] = {
          answers: [],
          C: certMap[c],
          T: tolMap[t],
          posture,
          silence: true,
        };
        return;
      }
      if (ansString && ansString.trim() !== '') {
        const answersList = [];
        if (theoData.answerKey[qid]) {
           const possibleAnswers = Object.keys(theoData.answerKey[qid]);
           possibleAnswers.sort((a, b) => b.length - a.length);
           let remainingString = ansString;
           for (const possibleAns of possibleAnswers) {
              if (remainingString.includes(possibleAns)) {
                 answersList.push(possibleAns);
                 remainingString = remainingString.replace(possibleAns, '');
              }
           }
        }
        if (answersList.length > 0) {
            denominationsMap[denomId].doctrines[qid] = {
                answers: answersList,
                C: certMap[cStr] !== undefined ? certMap[cStr] : 1, // Default Leaning
                T: tolMap[tStr] !== undefined ? tolMap[tStr] : 2  // Default Discerning
            };
        }
      }
    });
  });
  rawSequences.forEach(row => {
    const qid = row.Question_ID;
    if (row.Include_Quick === 'TRUE') theoData.quizSequences.quick.push(qid);
    if (row.Include_Standard === 'TRUE') theoData.quizSequences.standard.push(qid);
    if (row.Include_Deep === 'TRUE') theoData.quizSequences.deep.push(qid);
  });
  theoData.questions = Object.values(questionsMap);
  theoData.denominations = Object.values(denominationsMap);
  console.log("Successfully rebuilt theoData from CSVs!");
  return theoData;
}
const DATA_FILES = [ // answers, doctrines, families, hidden_dims, questions, sequence
  'TheoCompass (v2.0) - Unified Answer Scoring Matrix.csv',
  'TheoCompass (v2.0) - Denominations & Doctrines_EXPORT.tsv',
  'TheoCompass (v2.0) - FAMILIES.csv',
  'TheoCompass (v2.0) - Hidden Dimensions.csv',
  'TheoCompass (v2.0) - QUESTION_MASTER.csv',
  'TheoCompass (v2.0) - QUIZ_SEQUENCE.csv',
];
function computeDataVersion(dataDir) {
  const h = crypto.createHash('sha256');
  DATA_FILES.forEach(name => {
    const p = path.join(dataDir, name);
    if (fs.existsSync(p)) h.update(fs.readFileSync(p));
  });
  const d = new Date();
  const ymd = `${d.getUTCFullYear()}.${String(d.getUTCMonth() + 1).padStart(2, '0')}.${String(d.getUTCDate()).padStart(2, '0')}`;
  return `${ymd}-${h.digest('hex').slice(0, 8)}`;
}
module.exports = { buildTheoDataFromCSVs, computeDataVersion };
