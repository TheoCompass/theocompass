const CR = 13;
const LF = 10;
const QUOTE = 34;
export function sniffDelimiter(text, extension) {
  if (extension === 'tsv' || extension === 'tab') return '\t';
  if (extension === 'csv') return ',';
  const source = text.charCodeAt(0) === 0xfeff ? text.slice(1) : text;
  let tabs = 0;
  let commas = 0;
  let quoted = false;
  for (let i = 0; i < source.length && tabs + commas === 0; i += 1) {
    const ch = source[i];
    if (quoted) {
      if (ch === '"') {
        if (source[i + 1] === '"') i += 1;
        else quoted = false;
      }
      continue;
    }
    if (ch === '"') quoted = true;
    else if (ch === '\t') tabs += 1;
    else if (ch === ',') commas += 1;
    else if (ch === '\n' || ch === '\r') break;
  }
  return tabs > commas ? '\t' : ',';
}
export function parseDelimited(text, delimiter) {
  const source = text.charCodeAt(0) === 0xfeff ? text.slice(1) : text;
  const records = [];
  const syntax = [];
  const reported = new Set();
  const length = source.length;
  let cells = [];
  let field = '';
  let fieldIndex = 0;
  let recordLine = 1;
  let line = 1;
  let state = 'start';
  let index = 0;
  const pushField = () => {
    cells.push(field);
    field = '';
    fieldIndex += 1;
  };
  const pushRecord = () => {
    pushField();
    records.push({ fields: cells, line: recordLine });
    cells = [];
    fieldIndex = 0;
  };
  const endLine = (width) => {
    pushRecord();
    index += width;
    line += 1;
    recordLine = line;
    state = 'start';
  };
  const reportSyntax = (message) => {
    const key = `${recordLine}:${fieldIndex}`;
    if (reported.has(key)) return;
    reported.add(key);
    syntax.push({ line: recordLine, field: fieldIndex, message });
  };
  while (index < length) {
    const ch = source[index];
    if (state === 'quoted') {
      if (ch === '"') {
        if (source[index + 1] === '"') {
          field += '"';
          index += 2;
          continue;
        }
        state = 'afterQuote';
        index += 1;
        continue;
      }
      if (ch === '\r') {
        if (source[index + 1] === '\n') {
          field += '\r\n';
          index += 2;
          line += 1;
          continue;
        }
        field += '\r';
        index += 1;
        line += 1;
        continue;
      }
      if (ch === '\n') {
        field += '\n';
        index += 1;
        line += 1;
        continue;
      }
      field += ch;
      index += 1;
      continue;
    }
    if (ch === '\r' || ch === '\n') {
      endLine(ch === '\r' && source[index + 1] === '\n' ? 2 : 1);
      continue;
    }
    if (state === 'afterQuote') {
      if (ch === delimiter) {
        pushField();
        state = 'start';
        index += 1;
        continue;
      }
      reportSyntax(`unexpected character ${JSON.stringify(ch)} after a closing quote`);
      field += ch;
      state = 'start';
      index += 1;
      continue;
    }
    if (ch === delimiter) {
      pushField();
      index += 1;
      continue;
    }
    if (ch === '"') {
      if (field === '') {
        state = 'quoted';
        index += 1;
        continue;
      }
      field += ch;
      index += 1;
      continue;
    }
    field += ch;
    index += 1;
  }
  if (state === 'quoted') {
    reportSyntax('unterminated quoted field (no closing double quote before end of file)');
  }
  if (state === 'quoted' || field !== '' || cells.length > 0) {
    pushRecord();
  }
  const kept = records.filter((record) => !(record.fields.length === 1 && record.fields[0] === ''));
  const header = kept.length > 0 ? kept[0] : null;
  return {
    header,
    records: header === null ? [] : kept.slice(1),
    syntax,
  };
}
